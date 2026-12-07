import { useState } from 'react';
import type { FormEvent } from 'react';
import { describeError, request } from '../api';
import { authSchema, passwordChangeSchema } from '../types';
import { Notice } from './Notice';
import { PasswordInput } from './PasswordInput';

interface ChangePasswordFormProps {
  onCancel: () => void;
  onChanged: (message: string) => void;
}

export function ChangePasswordForm({
  onCancel,
  onChanged,
}: ChangePasswordFormProps) {
  const [username, setUsername] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    if (newPassword !== confirmPassword) {
      setError('The new passwords do not match.');
      return;
    }

    setBusy(true);

    try {
      // Verify the current credentials without signing into the game.
      // The password endpoint revokes this token after a successful change.
      const credentials = await request('auth/login/', authSchema, null, {
        method: 'POST',
        body: { username, password: currentPassword },
      });
      const result = await request(
        'auth/change-password/',
        passwordChangeSchema,
        credentials.token,
        {
          method: 'POST',
          body: {
            current_password: currentPassword,
            new_password: newPassword,
            confirm_password: confirmPassword,
          },
        },
      );

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onChanged(result.detail);
    } catch (problem) {
      setError(describeError(problem));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-layout">
      <section
        className="panel auth-panel"
        aria-labelledby="change-password-title"
      >
        <h2 id="change-password-title">Change password</h2>
        <p>Enter your username and current password to choose a new password.</p>

        <form onSubmit={submit} aria-busy={busy}>
          <label htmlFor="change-password-username">Username</label>
          <input
            id="change-password-username"
            name="username"
            autoComplete="username"
            maxLength={150}
            required
            disabled={busy}
            value={username}
            onChange={event => setUsername(event.target.value)}
          />
          <label htmlFor="current-password">Current password</label>
          <PasswordInput
            id="current-password"
            label="current password"
            name="current_password"
            autoComplete="current-password"
            maxLength={128}
            required
            disabled={busy}
            value={currentPassword}
            onChange={event => setCurrentPassword(event.target.value)}
          />

          <label htmlFor="new-password">New password</label>
          <PasswordInput
            id="new-password"
            label="new password"
            name="new_password"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
            disabled={busy}
            value={newPassword}
            onChange={event => setNewPassword(event.target.value)}
          />

          <label htmlFor="confirm-password">
            Confirm new password
          </label>
          <PasswordInput
            id="confirm-password"
            label="confirmed password"
            name="confirm_password"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
            disabled={busy}
            value={confirmPassword}
            onChange={event => setConfirmPassword(event.target.value)}
          />

          <Notice message={error} />

          <button
            type="submit"
            className="button primary wide"
            disabled={busy}
          >
            {busy ? 'Changing password…' : 'Change password'}
          </button>
        </form>

        <p className="auth-switch">
          <button type="button" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
        </p>
      </section>
    </div>
  );
}
