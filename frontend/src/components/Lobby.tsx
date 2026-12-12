import { useEffect, useState } from 'react';
import { useAuth } from '../auth';
import { describeError, request } from '../api';
import { messageSchema, pageSchema, paragraphSchema, participantSchema, raceSchema } from '../types';
import type { Paragraph, Race } from '../types';
import { Notice } from './Notice';
import { FavoriteButton } from './FavoriteButton';
import { ParticipationStreak } from './ParticipationStreak';
import { filterPassages } from '../passageSearch';
import { passageDifficulty } from '../passageDifficulty';

export function Lobby({ onEnter }: { onEnter: (id: number) => void }) {
  const { token, user } = useAuth();
  const [paragraphs, setParagraphs] = useState<Paragraph[]>([]);
  const [races, setRaces] = useState<Race[]>([]);
  const [roomSearch, setRoomSearch] = useState('');
  const [roomPage, setRoomPage] = useState(1);
  const [roomCount, setRoomCount] = useState(0);
  const [moreRooms, setMoreRooms] = useState(false);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [roomError, setRoomError] = useState('');
  const [selection, setSelection] = useState('');
  const [difficulty, setDifficulty] = useState('all');
  const [search, setSearch] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [savingFavorite, setSavingFavorite] = useState(false);
  const [joinId, setJoinId] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [deletingRoomId, setDeletingRoomId] = useState<number | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setRefreshing(true); setError('');
    async function loadPassages() {
      const all: Paragraph[] = [];
      let page = 1;
      while (true) {
        const result = await request(`paragraphs/?page=${page}`, pageSchema(paragraphSchema), token, {
          signal: controller.signal,
        });
        all.push(...result.results);
        if (!result.next) return all;
        page++;
      }
    }
    loadPassages().then(passages => {
      setParagraphs(passages);
      setSelection(previous => passages.some(passage => String(passage.id) === previous)
        ? previous : String(passages[0]?.id || ''));
    }).catch(problem => { if (!controller.signal.aborted) setError(describeError(problem)); })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      });
    return () => controller.abort();
  }, [token, refresh]);
  useEffect(() => {
    const controller = new AbortController();
    setLoadingRooms(true);
    setRoomError('');
    const timer = window.setTimeout(() => {
      request(`races/?search=${encodeURIComponent(roomSearch.trim())}&page=${roomPage}`,
        pageSchema(raceSchema), token, { signal: controller.signal })
        .then(rooms => {
          setRaces(rooms.results);
          setRoomCount(rooms.count);
          setMoreRooms(rooms.next !== null);
        })
        .catch(problem => { if (!controller.signal.aborted) setRoomError(describeError(problem)); })
        .finally(() => { if (!controller.signal.aborted) setLoadingRooms(false); });
    }, roomSearch ? 250 : 0);
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [token, refresh, roomSearch, roomPage]);
  async function act(action: () => Promise<number>) {
    setBusy(true); setError('');
    try { onEnter(await action()); }
    catch (problem) { setError(describeError(problem)); }
    finally { setBusy(false); }
  }
  async function deleteRoom(race: Race) {
    setBusy(true);
    setDeletingRoomId(race.id);
    setError('');
    try {
      await request(`races/${race.id}/`, messageSchema, token, { method: 'DELETE' });
      setRaces(previous => previous.filter(room => room.id !== race.id));
      setRoomPage(1);
      setRefresh(previous => previous + 1);
    } catch (problem) {
      setError(describeError(problem));
    } finally {
      setBusy(false);
      setDeletingRoomId(null);
    }
  }
  function enter(race: Race) {
    if (race.participants.some(entry => entry.player.id === user?.id)) onEnter(race.id);
    else void act(async () => { await request(`races/${race.id}/join/`, participantSchema, token, { method: 'POST' }); return race.id; });
  }
  async function toggleFavorite(passage: Paragraph) {
    setSavingFavorite(true);
    setError('');
    try {
      const updated = await request(`paragraphs/${passage.id}/favorite/`, paragraphSchema, token, {
        method: passage.is_favorite ? 'DELETE' : 'POST',
      });
      setParagraphs(previous => previous.map(item => item.id === updated.id ? updated : item));
    } catch (problem) {
      setError(describeError(problem));
    } finally {
      setSavingFavorite(false);
    }
  }
  const choices = filterPassages(paragraphs, search).filter(
    passage => (!favoritesOnly || passage.is_favorite)
      && (difficulty === 'all' || passageDifficulty(passage.text) === difficulty),
  );
  const passage = choices.find(item => item.id === Number(selection)) || choices[0];
  const selectedId = passage ? String(passage.id) : '';
  function chooseRandomPassage() {
    const candidates = choices.length > 1 ? choices.filter(item => item.id !== passage?.id) : choices;
    const randomIndex = Math.floor(Math.random() * candidates.length);
    const random = candidates[randomIndex];
    if (random) {
      setSelection(String(random.id));
    }
  }
  return <div className="arena lobby">
    <div className="page-heading"><div><h1>Ready to play?</h1><p className="muted">Choose your own room or join another player's room.</p></div></div>
    <Notice message={error} />
    <ParticipationStreak />
    <div className="lobby-grid">
      <section className="panel create-panel"><span className="section-number">01 / CREATE</span><h2>Set the pace.</h2><p className="muted">Choose a passage. You’ll be the host and the first racer.</p>
        <form onSubmit={e => { e.preventDefault(); if (!passage) return; void act(async () => (await request('races/', raceSchema, token, { method: 'POST', body: { paragraph: passage.id } })).id); }}>
          <label htmlFor="passage-search">Search passages</label>
          <input
            id="passage-search"
            type="search"
            placeholder="Search by title or passage text"
            value={search}
            disabled={busy}
            onChange={event => setSearch(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter') event.preventDefault();
            }}
            aria-describedby="passage-search-results"
          />
          <label htmlFor="difficulty-select">Difficulty by length</label>
          <div className="passage-random-row">
          <select id="difficulty-select" value={difficulty} disabled={loading || busy} onChange={e => {
            setDifficulty(e.target.value);
          }}>
            <option value="all">All lengths</option><option value="short">Short · up to 300 characters</option><option value="medium">Medium · 301–500 characters</option><option value="long">Long · 501+ characters</option>
          </select>
          <button type="button" className="button subtle" disabled={loading || refreshing || busy || !choices.length} onClick={chooseRandomPassage}>Random passage</button>
          </div>
          <label className="favorites-filter">
            <input type="checkbox" checked={favoritesOnly} disabled={busy || savingFavorite} onChange={event => setFavoritesOnly(event.target.checked)} />
            Favorites only
          </label>
          <label htmlFor="passage-select">Typing passage</label>
          <div className="passage-picker">
          <select id="passage-select" value={selectedId} required disabled={loading || busy || !choices.length} onChange={e => setSelection(e.target.value)}>{choices.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select>
          {passage && <FavoriteButton title={passage.title} favorite={passage.is_favorite} disabled={busy || savingFavorite || refreshing} onClick={() => void toggleFavorite(passage)} />}
          </div>
          <p className="input-help" id="passage-search-results" role="status">
            {loading ? 'Loading passages…' : `${choices.length} matching ${choices.length === 1 ? 'passage' : 'passages'}`}
          </p>
          <div className="passage-preview">{loading ? 'Loading passages…' : passage?.text || (favoritesOnly ? 'No favorites match these filters. Turn off Favorites only to find and star a passage.' : 'No passages match your search and length filter.')}</div>
          <div className="passage-meta"><span>{passage ? Array.from(passage.text).length : 0} characters</span></div>
          <button className="button primary wide" disabled={loading || busy || !passage}>{busy ? 'Please wait…' : 'Create a race →'}</button>
        </form>
      </section>
      <section className="panel join-panel"><span className="section-number">02 / JOIN</span><h2>Got a race ID?</h2><p className="muted">Enter a friend’s room number to join their starting grid.</p>
        <form onSubmit={e => {
          e.preventDefault(); void act(async () => {
            const race = await request(`races/${Number(joinId)}/`, raceSchema, token);
            if (!race.participants.some(entry => entry.player.id === user?.id)) await request(`races/${race.id}/join/`, participantSchema, token, { method: 'POST' });
            return race.id;
          });
        }}><label htmlFor="join-id">Race ID</label><input id="join-id" type="number" min="1" step="1" placeholder="e.g. 12" required value={joinId} onChange={e => setJoinId(e.target.value)} /><button className="button primary wide" disabled={busy}>Join room →</button></form>
      </section>
    </div>
    <section className="rooms-section"><div className="section-heading"><div><h2>{roomSearch.trim() ? 'Room search results' : 'Last 10 rooms'}</h2></div><button className="button subtle" disabled={loadingRooms || refreshing || busy} onClick={() => setRefresh(value => value + 1)}>{loadingRooms || refreshing ? '↻ Refreshing…' : '↻ Refresh'}</button></div>
      <label htmlFor="room-search">Search rooms</label>
      <input id="room-search" type="search" placeholder="Search by room name or ID" value={roomSearch}
        onChange={event => { setRoomSearch(event.target.value); setRoomPage(1); }} />
      <Notice message={roomError} />
      {loadingRooms && <p className="muted" role="status">Loading rooms…</p>}
      {!loadingRooms && !roomError && roomSearch.trim() && <p className="input-help" role="status">{roomCount} matching {roomCount === 1 ? 'room' : 'rooms'}</p>}
      {!loadingRooms && !roomError && !races.length ? <div className="empty">{roomSearch.trim() ? 'No rooms match your search.' : 'The track is quiet. Create the first race.'}</div> : <div className="rooms-list" aria-busy={loadingRooms}>{races.map(race => {
        const joined = race.participants.some(entry => entry.player.id === user?.id);
        return (
          <div className="room-row" key={race.id}>
            <span className="room-id">#{race.id}</span>
            <div className="room-info">
              <strong>{race.name || `${race.host.username}’s race`}</strong>
              <span>{race.participants.length} {race.participants.length === 1 ? 'racer' : 'racers'}</span>
            </div>
            <span className={`status-tag ${race.status}`}>{race.status}</span>
            <div className="room-row-actions">
              <button
                type="button"
                className="button subtle"
                disabled={busy || (!joined && race.status !== 'waiting')}
                onClick={() => enter(race)}
              >
                {joined ? 'Open room →' : race.status === 'waiting' ? 'Join →' : 'Closed'}
              </button>
              {race.host.id === user?.id && (
                <button
                  type="button"
                  className="button subtle room-delete-button"
                  disabled={busy}
                  aria-label={`Delete room ${race.name || `#${race.id}`}`}
                  onClick={() => void deleteRoom(race)}
                >
                  {deletingRoomId === race.id ? 'Deleting…' : 'Delete room'}
                </button>
              )}
            </div>
          </div>
        );
      })}</div>}
      {roomSearch.trim() && !roomError && (moreRooms || roomPage > 1) && <div className="progress-actions">
        <button type="button" className="button subtle" disabled={loadingRooms || roomPage === 1} onClick={() => setRoomPage(page => page - 1)}>Previous</button>
        <span>Page {roomPage}</span>
        <button type="button" className="button subtle" disabled={loadingRooms || !moreRooms} onClick={() => setRoomPage(page => page + 1)}>Next</button>
      </div>}
    </section>
  </div>;
}
