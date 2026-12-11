import { memo, useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth';
import { describeError, request } from '../api';
import { raceSchema } from '../types';
import { useRace } from '../hooks/useRace';
import { Notice } from './Notice';
import { RaceProgress } from './RaceProgress';
import { previewTyping } from '../typing';
import { raceResults } from '../raceResults';
import { RaceResultsDialog } from './RaceResultsDialog';
import { RaceMusic } from './RaceMusic';
import { FinishConfetti } from './FinishConfetti';
import { countdownAt } from '../countdown';
import { raceInviteUrl } from '../raceInvite';

const Passage = memo(function Passage({
  target,
  text,
  cursor,
}: {
  target: string;
  text: string;
  cursor: number | null;
}) {
  const characters = Array.from(target);
  const typed = Array.from(text);
  const cursorPosition = cursor ?? typed.length;

  return (
    <div
      className="typing-passage"
      aria-label={`Passage: ${target}`}
    >
      {characters.map((character, index) => {
        let className = '';

        if (index < typed.length) {
          className = character === typed[index]
            ? 'char-correct'
            : 'char-wrong';
        }

        if (index === cursorPosition) {
          className += ' char-cursor';
        }

        return (
          <span key={index} aria-hidden="true" className={className}>
            {character}
          </span>
        );
      })}

      {cursorPosition === characters.length && (
        <span className="char-cursor" aria-hidden="true">
          {'\u200b'}
        </span>
      )}
    </div>
  );
});

interface RaceRoomProps {
  raceId: number;
  onBack: () => void;
  onEnter: (id: number) => void;
  onDeleted: (message: string) => void;
}

export function RaceRoom({ raceId, onBack, onEnter, onDeleted }: RaceRoomProps) {
  const { token, user } = useAuth();
  if (!token || !user) return null;
  return <ConnectedRace raceId={raceId} token={token} playerId={user.id} onBack={onBack} onEnter={onEnter} onDeleted={onDeleted} />;
}

function ConnectedRace({ raceId, token, playerId, onBack, onEnter, onDeleted }: RaceRoomProps & { token: string; playerId: number }) {
  const { race, text, typedAt, typingStartedAt, clockOffset, updateText, applyRace, connection, error, reconnect, deletedMessage } = useRace(raceId, token, playerId);
  useEffect(() => {
    if (deletedMessage) onDeleted(deletedMessage);
  }, [deletedMessage, onDeleted]);
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [roomName, setRoomName] = useState('');
  const [editingRoomName, setEditingRoomName] = useState(false);
  const [savedRoomName, setSavedRoomName] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const [caret, setCaret] = useState<number | null>(null);
  const own = race?.participants.find(entry => entry.player.id === playerId);
  const finished = Boolean(own?.finished_at);
  const results = race ? raceResults(race) : null;
  const remaining = race?.participants.filter(entry => !entry.finished_at).length || 0;
  const countdown = race?.status === 'running' && !finished ? countdownAt(race.started_at, now + clockOffset) : null;
  const countingDown = countdown !== null && countdown > 0;
  const livePreview = connection === 'connected' && race?.status === 'running' && Boolean(race.started_at) && !finished && !countingDown;
  const complete = Boolean(race?.paragraph_text) && Array.from(text).length === Array.from(race?.paragraph_text || '').length;
  const metrics = livePreview && race
    ? previewTyping(race.paragraph_text, text,
      typingStartedAt === null ? 0 : ((complete ? typedAt : Math.max(now, typedAt)) - typingStartedAt) / 1000)
    : own?.metrics;
  const displayedParticipants = livePreview && race && metrics
    ? race.participants.map(entry => entry.player.id === playerId ? { ...entry, metrics } : entry)
    : race?.participants || [];
  const canType = livePreview && !complete;
  const everyoneReady = Boolean(race?.participants.length) && Boolean(race?.participants.every(entry => entry.is_ready));
  async function toggleReady() {
    setBusy(true); setActionError('');
    try { applyRace(await request(`races/${raceId}/ready/`, raceSchema, token, { method: 'POST', body: { ready: !own?.is_ready } })); }
    catch (problem) { setActionError(describeError(problem)); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    if (race?.next_race_id) onEnter(race.next_race_id);
  }, [race?.next_race_id, onEnter]);
  useEffect(() => {
    if (race?.status !== 'running' || finished) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, [race?.status, race?.started_at, finished]);
  useEffect(() => { if (canType) input.current?.focus(); }, [canType]);
  useEffect(() => { setRoomName(race?.name ?? ''); }, [race?.name]);
  useEffect(() => {
    if (savedRoomName === null) return;
    const timer = window.setTimeout(() => setSavedRoomName(null), 3000);
    return () => window.clearTimeout(timer);
  }, [savedRoomName]);
  async function renameRoom() {
    const name = roomName.trim();
    if (!name) {
      setActionError('Enter a room name.');
      return;
    }
    setBusy(true);
    setActionError('');
    try {
      const updatedRace = await request(`races/${raceId}/rename/`, raceSchema, token, {
        method: 'POST',
        body: { name },
      });
      applyRace(updatedRace);
      setSavedRoomName(updatedRace.name);
      setEditingRoomName(false);
    } catch (problem) {
      setActionError(describeError(problem));
    } finally {
      setBusy(false);
    }
  }
  async function start() {
    setBusy(true); setActionError('');
    try { applyRace(await request(`races/${raceId}/start/`, raceSchema, token, { method: 'POST' })); }
    catch (problem) { setActionError(describeError(problem)); }
    finally { setBusy(false); }
  }
  async function shareLink() {
    const link = raceInviteUrl(window.location.href, raceId);
    try { await navigator.clipboard.writeText(link); setLinkCopied(true); }
    catch { setActionError(`Share this link: ${link}`); }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(String(raceId)); setCopied(true); }
    catch { setActionError(`Share this race ID: ${raceId}`); }
  }
  async function raceAgain() {
    const next = await request(`races/${raceId}/rematch/`, raceSchema, token, { method: 'POST' });
    onEnter(next.id);
  }
  return <div className="arena race-room">
    <div className="room-heading"><button className="text-button back" onClick={onBack}>← Race lobby</button><span className={`connection ${connection}`} role="status"><i />{connection === 'connected' ? 'Live connection' : connection}</span></div>
    <div className="page-heading">
      <div className="room-title">
        <span className="eyebrow">ROOM #{raceId}</span>
        <h1>{race ? race.name || `${race.host.username}’s race` : 'Race room'}</h1>
        <p className="muted">
          {race ? `Hosted by ${race.host.username} · ${race.participants.length} ${race.participants.length === 1 ? 'racer' : 'racers'}` : 'Connecting to your race…'}
        </p>
      </div>
      <div className="room-share-actions">
          {race && race.host.id === playerId && !editingRoomName && (
            <button
              type="button"
              className={`button ${savedRoomName === race.name ? 'room-name-saved' : 'primary'}`}
              disabled={busy}
              onClick={() => {
                setRoomName(race.name || `${race.host.username}’s race`);
                setSavedRoomName(null);
                setActionError('');
                setEditingRoomName(true);
              }}
            >
              {savedRoomName === race.name ? 'Room name saved' : 'Change room name'}
            </button>
          )}
        <button className="button subtle" onClick={copy}>{copied ? 'ID copied ✓' : `Copy race ID #${raceId}`}</button>
        <button className="button subtle" onClick={shareLink}>{linkCopied ? 'Link copied ✓' : 'Share link'}</button>
      </div>
    </div>
    <Notice message={error || actionError} />
    {race && (editingRoomName || savedRoomName === race.name) && (
      <div className="room-name-section">
        {race.host.id === playerId && editingRoomName && (
          <form
            className="room-rename-form"
            aria-busy={busy}
            onSubmit={event => {
              event.preventDefault();
              void renameRoom();
            }}
          >
            <label htmlFor="room-name">New room name</label>
            <div className="room-rename-controls">
              <input
                id="room-name"
                type="text"
                maxLength={80}
                required
                autoFocus
                value={roomName}
                disabled={busy}
                onChange={event => setRoomName(event.target.value)}
              />
              <button
                type="submit"
                className="button primary"
                disabled={busy || !roomName.trim() || roomName.trim() === race.name}
              >
                {busy ? 'Saving…' : 'Save room name'}
              </button>
              <button
                type="button"
                className="button subtle"
                disabled={busy}
                onClick={() => {
                  setRoomName(race.name);
                  setActionError('');
                  setEditingRoomName(false);
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
        {savedRoomName === race.name && (
          <span className="room-name-confirmation" role="status">Room name saved</span>
        )}
      </div>
    )}
    <RaceMusic playing={canType} />
    {(connection === 'disconnected' || connection === 'reconnecting') && <button className="button dark" onClick={reconnect}>Reconnect to race</button>}
    {race && <>
      <RaceProgress participants={displayedParticipants} playerId={playerId} />
      {countdown !== null && <div className={`race-countdown${countingDown ? '' : ' go'}`} role="status" aria-live="polite" aria-atomic="true">
        <strong>{countingDown ? countdown : 'Go!'}</strong>
        {countingDown && <span>Get ready…</span>}
      </div>}
      <div className="stats-grid" aria-label="Your race statistics">
        <div><span>{livePreview ? 'WPM · LIVE ESTIMATE' : 'WORDS PER MINUTE'}</span><strong>{(metrics?.wpm || 0).toFixed(1)}<small> WPM</small></strong></div>
        <div><span>ACCURACY</span><strong>{(metrics?.accuracy ?? 100).toFixed(0)}<small>%</small></strong></div>
        <div><span>PROGRESS</span><strong>{(metrics?.progress || 0).toFixed(0)}<small>%</small></strong></div>
        <div><span>RACE STATUS</span><strong className="status-value">{race.status === 'finished' ? 'Finished' : finished ? 'Waiting for racers' : countingDown ? 'Starting…' : livePreview && complete ? 'Saving result…' : race.status}</strong></div>
      </div>
      {race.status === 'waiting' && <div className="waiting-banner">
        <div><strong>{everyoneReady ? 'Everyone is ready!' : 'Ready to race?'}</strong>
          <ul className="ready-list">{race.participants.map(entry => <li key={entry.id}>{entry.player.username}: <span className={entry.is_ready ? 'ready-status ready' : 'ready-status'}>{entry.is_ready ? 'Ready' : 'Not ready'}</span></li>)}</ul>
        </div>
        <div className="ready-actions">
          <button className="button subtle" aria-pressed={own?.is_ready || false} disabled={busy || connection !== 'connected' || !own} onClick={() => void toggleReady()}>{own?.is_ready ? 'Not ready' : "I'm ready"}</button>
          {race.host.id === playerId && <button className="button primary" disabled={busy || connection !== 'connected' || !everyoneReady} onClick={() => void start()}>{busy ? 'Please wait…' : 'Start race'}</button>}
        </div>
      </div>}
      {finished && race.status === 'running' && <div className="waiting-banner" role="status"><div><strong>Your result is saved.</strong><p>Waiting for {remaining} {remaining === 1 ? 'racer' : 'racers'} to finish.</p></div></div>}
      {results && <RaceResultsDialog results={results} raceId={raceId} playerId={playerId} onBack={onBack} isHost={race.host.id === playerId} onRaceAgain={raceAgain} />}
      {race.status === 'running' && !race.started_at && <Notice message="This race was manually marked Running without a start time. Create a fresh room through the lobby." />}
      <section className="panel typing-panel">
        <div className="section-heading">
          <span className="eyebrow">THE PASSAGE</span>
          <span className="muted">
            {Array.from(text).length}
            {' / '}
            {Array.from(race.paragraph_text).length} characters
          </span>
        </div>

        <div className="typing-surface">
          <Passage
            target={race.paragraph_text}
            text={text}
            cursor={caret}
          />

          <textarea
            ref={input}
            id="race-input"
            aria-label="Type the displayed passage"
            aria-description="Type forward only. Backspace and earlier edits are disabled."
            value={text}
            disabled={!canType}
            maxLength={race.paragraph_text.length}
            onKeyDown={event => {
              const blockedKeys = [
                'Backspace',
                'Delete',
                'ArrowLeft',
                'ArrowRight',
                'ArrowUp',
                'ArrowDown',
                'Home',
                'End',
              ];

              if (blockedKeys.includes(event.key)) {
                event.preventDefault();
              }
            }}
            onChange={event => {
              const nextText = event.target.value;

              // Previously entered characters must stay exactly as they were.
              if (nextText.startsWith(text)) {
                updateText(nextText, Array.from(nextText).length === Array.from(race.paragraph_text).length);
                setCaret(Array.from(nextText).length);
              }
            }}
            onSelect={event => {
              const field = event.currentTarget;
              const end = field.value.length;

              field.setSelectionRange(end, end);
              setCaret(Array.from(field.value).length);
            }}
            spellCheck={false}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
          />
        </div>
      </section>
    </>}
    <FinishConfetti finished={own ? finished : null} />
  </div>;
}
