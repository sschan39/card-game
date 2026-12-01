import { useState } from 'react';
import { Notice } from '../components/AdminControls';

export default function SignIn({ login }: { login: (username: string, password: string) => Promise<void> }) {
  const [username, setUsername] = useState(''), [password, setPassword] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); if (busy) return; setBusy(true); setError(null);
    try { await login(username, password); } catch (error) { setError(error instanceof Error ? error.message : 'Sign-in failed.'); } finally { setPassword(''); setBusy(false); }
  };
  return <main className="login-screen"><section className="login-card"><div className="brand-mark" aria-hidden="true">C</div><p className="eyebrow">Card Game · Administration</p><h1>Welcome back</h1><p>Sign in to inspect matches and manage access.</p>
    <form onSubmit={event => void submit(event)}><label>Username<input autoComplete="username" required value={username} maxLength={32} onChange={event => setUsername(event.target.value)} /></label>
      <label>Password<input type="password" autoComplete="current-password" required value={password} maxLength={256} onChange={event => setPassword(event.target.value)} /></label>
      {error && <Notice message={error} error />}<button className="primary" disabled={busy} type="submit">{busy ? 'Signing in…' : 'Sign in'}</button></form>
    <p className="login-note">Administrator access only. Use your administrator credentials.</p></section></main>;
}
