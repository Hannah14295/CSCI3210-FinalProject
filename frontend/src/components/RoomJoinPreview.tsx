import { useEffect, useRef, useState } from 'react';
import { ApiError, describeError, request } from '../api';
import { useAuth } from '../auth';
import { participantSchema, raceSchema } from '../types';
import type { Race } from '../types';
import { Notice } from './Notice';

export function RoomJoinPreview({ onEnter, disabled }: {
  onEnter: (id: number) => void; disabled: boolean;
}) {
  const { token, user } = useAuth();
  const [roomId, setRoomId] = useState('');
  const [room, setRoom] = useState<Race | null>(null);
  const [loading, setLoading] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  async function preview() {
    const id = Number(roomId);
    if (!Number.isSafeInteger(id) || id < 1) {
      setError('Enter a valid race ID.');
      return;
    }
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setRoom(null);
    setError('');
    try {
      const result = await request(`races/${id}/`, raceSchema, token, { signal: controller.signal });
      if (!controller.signal.aborted) setRoom(result);
    } catch (problem) {
      if (!controller.signal.aborted) setError(problem instanceof ApiError && problem.status === 404
        ? 'Room not found.' : describeError(problem));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  async function join() {
    const id = Number(roomId);
    if (!Number.isSafeInteger(id) || id < 1) {
      setError('Enter a valid race ID.');
      return;
    }
    setJoining(true);
    setError('');
    try {
      // Recheck the room: the host may have started or deleted it since preview.
      const latest = await request(`races/${id}/`, raceSchema, token);
      setRoom(latest);
      if (!latest.participants.some(entry => entry.player.id === user?.id)) {
        if (latest.status !== 'waiting') {
          setError('This race has already started. Choose a waiting room to join.');
          return;
        }
        await request(`races/${latest.id}/join/`, participantSchema, token, { method: 'POST' });
      }
      onEnter(latest.id);
    } catch (problem) {
      if (problem instanceof ApiError && problem.status === 404) {
        setRoom(null);
        setError('Room not found. It may have been deleted.');
      } else setError(describeError(problem));
    } finally { setJoining(false); }
  }

  const joined = room?.participants.some(entry => entry.player.id === user?.id);
  const closed = room && !joined && room.status !== 'waiting';
  return <form onSubmit={event => { event.preventDefault(); if (!joining && !disabled) void preview(); }}>
    <label htmlFor="join-id">Race ID</label>
    <div className="room-preview-input">
      <input id="join-id" type="number" min="1" step="1" placeholder="e.g. 12" required
        value={roomId} disabled={joining || disabled}
        onChange={event => {
          pending.current?.abort();
          setRoomId(event.target.value);
          setRoom(null);
          setError('');
          setLoading(false);
        }} />
      <button type="submit" className="button subtle" disabled={loading || joining || disabled || !roomId}>
        {loading ? 'Loading…' : 'Preview room'}
      </button>
    </div>
    <Notice message={error} />
    {loading && <p role="status" className="muted">Loading room preview…</p>}
    {room && <section className="room-preview-card" aria-label="Room preview" aria-live="polite">
      <div className="room-preview-heading">
        <h3>{room.name || `${room.host.username}’s race`}</h3>
        <span className={`status-tag ${room.status}`}>{room.status}</span>
      </div>
      <p className="muted">Hosted by {room.host.username} · {room.participants.length} {room.participants.length === 1 ? 'racer' : 'racers'}</p>
      <h4>Racers</h4>
      {room.participants.length ? <ul className="room-preview-racers">
        {room.participants.map(entry => <li key={entry.id}>{entry.player.username}{entry.player.id === user?.id ? ' (you)' : ''}</li>)}
      </ul> : <p className="muted">No racers yet.</p>}
      <h4>Typing passage</h4>
      <p className="room-preview-passage">{room.paragraph_text}</p>
      <p className="input-help">{Array.from(room.paragraph_text).length} characters</p>
      {closed && <p className="input-help">This race is {room.status}. Choose a waiting room to join.</p>}
    </section>}
    {!room && !loading && <p className="input-help">Join with a race ID, or preview the room first.</p>}
    <button type="button" className="button primary wide" disabled={disabled || joining || loading || !roomId || Boolean(closed)}
      onClick={() => void join()}>
      {joining ? 'Joining…' : joined ? 'Open room →' : closed ? 'Race closed' : 'Join room →'}
    </button>
  </form>;
}
