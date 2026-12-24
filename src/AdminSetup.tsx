import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { apiRequest } from './lib/http';

/** One-time first-administrator registration at /admin-setup. */
export default function AdminSetup() {
  const [state, setState] = useState<'checking' | 'open' | 'closed' | 'offline' | 'done'>('checking');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { apiRequest<{ available: boolean }>('/api/setup/admin').then(d => setState(d.available ? 'open' : 'closed')).catch(() => setState('offline')); }, []);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setError('');
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if (f.password !== f.confirm) { setError('The passwords do not match.'); return; }
    setBusy(true);
    try { await apiRequest('/api/setup/admin', { method: 'POST', body: JSON.stringify(f) }); setState('done'); }
    catch (err) { setError(err instanceof Error ? err.message : 'Setup failed.'); }
    finally { setBusy(false); }
  };
  return <main className="mgt-setup">
    <h1>MGT administrator setup</h1>
    {state === 'checking' && <p>Checking…</p>}
    {state === 'offline' && <p role="alert">The MGT server cannot be reached. Start the API and database, then reload.</p>}
    {state === 'closed' && <p>Setup is closed: an administrator already exists, or no setup code is configured. <a href="/sign-in">Sign in</a></p>}
    {state === 'done' && <p role="status">Administrator created. <a href="/sign-in">Sign in</a></p>}
    {state === 'open' && <form onSubmit={submit}>
      <label>Setup code<input name="token" type="password" required autoComplete="off" /></label>
      <label>Full name<input name="name" required maxLength={160} autoComplete="name" /></label>
      <label>Email<input name="email" type="email" required autoComplete="username" /></label>
      <label>Password (12 characters or more)<input name="password" type="password" required minLength={12} autoComplete="new-password" /></label>
      <label>Repeat password<input name="confirm" type="password" required minLength={12} autoComplete="new-password" /></label>
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create administrator'}</button>
    </form>}
  </main>;
}
