import { useState } from 'react';
import type { FormEvent } from 'react';
import { useAuth } from '../auth';
import { describeError } from '../api';
import { Notice } from './Notice';

export function AuthForm() {
  const { authenticate } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try { await authenticate(mode, username, password); setPassword(''); }
    catch (problem) { setError(describeError(problem)); }
    finally { setBusy(false); }
  }
  return <div className="auth-layout">
    <section className="panel auth-panel" aria-labelledby="auth-title">
      <h2 id="auth-title">{mode === 'login' ? 'Welcome!' : 'Join the starting line.'}</h2>
      <p className="muted">{mode === 'login' ? 'Log in to create a room or join a race.' : 'Create a player account to start racing.'}</p>
      <form onSubmit={submit}>
        <label htmlFor="username">Username</label>
        <input id="username" name="username" autoComplete="username" maxLength={150} required value={username} onChange={e => setUsername(e.target.value)} />
        <label htmlFor="password">Password</label>
        <div className="password-field">
          <input id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} maxLength={128} required value={password} onChange={e => setPassword(e.target.value)} />
          <button type="button" className="password-toggle" onClick={() => setShowPassword(previous => !previous)} aria-label={showPassword ? 'Hide password' : 'Show password'} title={showPassword ? 'Hide password' : 'Show password'} aria-controls="password" aria-pressed={showPassword}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
              <circle cx="12" cy="12" r="3" />
              {showPassword && <path d="m3 3 18 18" />}
            </svg>
          </button>
        </div>
        {mode === 'register' && <p className="input-help">Use at least 8 characters. Avoid common passwords and passwords similar to your username.</p>}
        <Notice message={error} />
        <button className="button primary wide" disabled={busy}>{busy ? mode === 'login' ? 'Logging in…' : 'Creating account…' : mode === 'login' ? 'Log in →' : 'Create account →'}</button>
      </form>
      <p className="auth-switch">{mode === 'login' ? 'New to the track?' : 'Already have an account?'} <button className="text-button" disabled={busy} onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>{mode === 'login' ? 'Create an account' : 'Log in'}</button></p>
    </section>
  </div>;
}
