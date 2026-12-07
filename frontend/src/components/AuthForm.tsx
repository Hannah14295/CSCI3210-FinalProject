import { useState } from 'react';
import type { FormEvent } from 'react';
import { useAuth } from '../auth';
import { describeError } from '../api';
import { Notice } from './Notice';
import { ChangePasswordForm } from './ChangePasswordForm';
import { PasswordInput } from './PasswordInput';

export function AuthForm() {
  const { authenticate } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try { await authenticate(mode, username, password); setPassword(''); }
    catch (problem) { setError(describeError(problem)); }
    finally { setBusy(false); }
  }
  if (changingPassword) {
    return <ChangePasswordForm
      onCancel={() => setChangingPassword(false)}
      onChanged={success => {
        setChangingPassword(false);
        setMode('login');
        setUsername('');
        setPassword('');
        setError('');
        setMessage(success);
      }}
    />;
  }
  return <div className="auth-layout">
    <section className="panel auth-panel" aria-labelledby="auth-title">
      <h2 id="auth-title">{mode === 'login' ? 'Welcome!' : 'Join the starting line.'}</h2>
      <p className="muted">{mode === 'login' ? 'Log in to create a room or join a race.' : 'Create a player account to start racing.'}</p>
      {message && <p role="status">{message}</p>}
      <form onSubmit={submit}>
        <label htmlFor="username">Username</label>
        <input id="username" name="username" autoComplete="username" maxLength={150} required value={username} onChange={e => setUsername(e.target.value)} />
        <label htmlFor="password">Password</label>
        <PasswordInput key={mode} id="password" name="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} maxLength={128} required value={password} onChange={e => setPassword(e.target.value)} />
        {mode === 'register' && <p className="input-help">Use at least 8 characters. Avoid common passwords and passwords similar to your username.</p>}
        <Notice message={error} />
        <button className="button primary wide" disabled={busy}>{busy ? mode === 'login' ? 'Logging in…' : 'Creating account…' : mode === 'login' ? 'Log in →' : 'Create account →'}</button>
      </form>
      <p className="auth-switch">
        {mode === 'login' ? 'New to the track?' : 'Already have an account?'}{' '}
        <button
          type="button"
          className="text-button"
          disabled={busy}
          onClick={() => {
            setMode(mode === 'login' ? 'register' : 'login');
            setUsername('');
            setPassword('');
            setError('');
            setMessage('');
          }}
        >
          {mode === 'login' ? 'Create an account' : 'Log in'}
        </button>
      </p>
      {mode === 'login' && (
        <p className="auth-switch">
          <button type="button" disabled={busy} onClick={() => {
            setUsername('');
            setPassword('');
            setError('');
            setMessage('');
            setChangingPassword(true);
          }}>
            Change password
          </button>
        </p>
      )}
    </section>
  </div>;
}
