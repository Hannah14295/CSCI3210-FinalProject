import { useCallback, useEffect, useState } from 'react';
import { useAuth } from './auth';
import { AuthForm } from './components/AuthForm';
import { Lobby } from './components/Lobby';
import { MyPassages } from './components/MyPassages';
import { RaceRoom } from './components/RaceRoom';
import { Leaderboard } from './components/Leaderboard';
import { WpmProgress } from './components/WpmProgress';
import { JoinInvitation } from './components/JoinInvitation';
import { invitedRace } from './raceInvite';
import { ApiError, describeError, request } from './api';
import { dailyChallengeSchema, messageSchema, raceSchema } from './types';
import { Notice } from './components/Notice';

export default function App() {
  const { user, token, checking, signOut } = useAuth();
  const [tab, setTab] = useState<'arena' | 'leaderboard' | 'passages' | 'progress'>('arena');
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const [startingDailyChallenge, setStartingDailyChallenge] = useState(false);
  const [dailyChallengeError, setDailyChallengeError] = useState('');
  const [roomNotice, setRoomNotice] = useState('');
  const [raceId, setRaceId] = useState<number | null>(null);
  const [inviteId, setInviteId] = useState(() => invitedRace(window.location.hash));
  const clearInvite = useCallback(() => {
    setInviteId(null);
    if (invitedRace(window.location.hash)) window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }, []);
  const enterInvite = useCallback((id: number) => { setRaceId(id); clearInvite(); }, [clearInvite]);
  const roomDeleted = useCallback((message: string) => {
    setRaceId(null);
    clearInvite();
    setTab('arena');
    setRoomNotice(message);
  }, [clearInvite]);
  useEffect(() => {
    if (raceId !== null) setRoomNotice('');
  }, [raceId]);
  async function startDailyChallenge() {
    setStartingDailyChallenge(true);
    setDailyChallengeError('');
    try {
      const challenge = await request('daily-challenge/', dailyChallengeSchema, token);
      const race = await request('races/', raceSchema, token, {
        method: 'POST',
        body: { paragraph: challenge.paragraph.id },
      });
      setRaceId(race.id);
    } catch (problem) {
      setDailyChallengeError(describeError(problem));
    } finally {
      setStartingDailyChallenge(false);
    }
  }
  async function logOut() {
    setLoggingOut(true);
    setLogoutError('');
    try {
      if (token) {
        await request('auth/logout/', messageSchema, token, { method: 'POST' });
      }
    } catch (problem) {
      // An expired token is already signed out on the server.
      if (!(problem instanceof ApiError && problem.status === 401)) {
        setLogoutError(describeError(problem));
        return;
      }
    } finally {
      setLoggingOut(false);
    }
    signOut();
    setRaceId(null);
    clearInvite();
    setTab('arena');
  }
  useEffect(() => {
    const changed = () => { setInviteId(invitedRace(window.location.hash)); setTab('arena'); };
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  return (
    <div className="app-shell">
      <header className="site-header">
        {user && tab === 'arena' && !raceId && !inviteId && (
          <button
            type="button"
            className="daily-challenge-button"
            disabled={startingDailyChallenge || loggingOut}
            onClick={() => void startDailyChallenge()}
          >
            {startingDailyChallenge ? 'Please wait…' : 'Complete daily challenge'}
          </button>
        )}
        <button
          className="brand"
          aria-label="TypeRacer home"
          onClick={() => {
            setTab('arena');
            setRaceId(null);
            clearInvite();
          }}
        >
          TypeRacer
        </button>
        <nav aria-label="Main navigation">
          <button
            className={tab === 'arena' ? 'nav-item active' : 'nav-item'}
            onClick={() => setTab('arena')}
          >
            Race arena
          </button>
          {user && (
            <button
              className={tab === 'passages' ? 'nav-item active' : 'nav-item'}
              onClick={() => setTab('passages')}
            >
              My passages
            </button>
          )}
          {user && (
            <button
              className={tab === 'progress' ? 'nav-item active' : 'nav-item'}
              onClick={() => setTab('progress')}
            >
              My progress
            </button>
          )}
          <button
            className={tab === 'leaderboard' ? 'nav-item active' : 'nav-item'}
            onClick={() => setTab('leaderboard')}
          >
            Leaderboard
          </button>
          {user && (
            <button
              className="nav-item"
              disabled={loggingOut}
              onClick={() => void logOut()}
            >
              {loggingOut ? 'Logging out…' : 'Log out'}
            </button>
          )}
        </nav>
      </header>
      <main id="main">
        <Notice message={logoutError} />
        <Notice message={dailyChallengeError} />
        {roomNotice && <p role="status">{roomNotice}</p>}
        {checking ? (
          <div className="empty" role="status">
            Checking your account…
          </div>
        ) : tab === 'leaderboard' ? (
          <Leaderboard />
        ) : !user ? (
          <AuthForm />
        ) : tab === 'passages' ? (
          <MyPassages />
        ) : tab === 'progress' ? (
          <WpmProgress />
        ) : inviteId && token ? (
          <JoinInvitation
            raceId={inviteId}
            token={token}
            playerId={user.id}
            onJoined={enterInvite}
            onCancel={clearInvite}
          />
        ) : raceId ? (
          <RaceRoom
            key={raceId}
            raceId={raceId}
            onBack={() => setRaceId(null)}
            onEnter={setRaceId}
            onDeleted={roomDeleted}
          />
        ) : (
          <Lobby onEnter={setRaceId} />
        )}
      </main>
    </div>
  );
}
