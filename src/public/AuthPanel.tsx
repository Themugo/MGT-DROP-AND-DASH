import { useState } from 'react';
import type { FormEvent } from 'react';
import { apiRequest } from '../lib/http';

export type SessionUser = { id: string; email: string; account_type: 'customer' | 'staff'; display_name?: string; roles?: string[]; permissions?: string[]; global_permissions?: string[]; session_idle_minutes?: number };

/** The existing sign-in / registration flow (POST /api/auth/login|register, then /api/auth/me). */
export function AuthPanel({ onSignedIn, initialMode = 'login', title, intro }: { onSignedIn: (user: SessionUser, mode: 'login' | 'register') => void | Promise<void>; initialMode?: 'login' | 'register'; title?: string; intro?: string }) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [form, setForm] = useState({ email: '', password: '', display_name: '', phone: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const body = mode === 'register' ? form : { email: form.email, password: form.password };
      const data = await apiRequest<{ user: SessionUser }>(endpoint, { method: 'POST', body: JSON.stringify(body) });
      // Load the canonical server identity (roles and effective permission codes) for the new session.
      const identity = await apiRequest<{ user: SessionUser | null }>('/api/auth/me');
      setForm(f => ({ ...f, password: '' }));
      await onSignedIn(identity.user || data.user, mode);
    } catch (e) { setError(e instanceof Error ? e.message : 'Sign-in failed.'); }
    finally { setBusy(false); }
  };
  return <div className="mgt-auth-card" id="signin">
    <h2>{title || (mode === 'login' ? 'Sign in to MGT' : 'Create your MGT account')}</h2>
    <p>{intro || (mode === 'login' ? 'Access your bookings, quotes and invoices.' : 'Register to book services and track every request.')}</p>
    {error && <div className="mgt-form-error" role="alert">{error}</div>}
    <form className="mgt-form-grid" onSubmit={submit}>
      {mode === 'register' && <>
        <label>Full name<input required maxLength={160} autoComplete="name" value={form.display_name} onChange={e => setForm({ ...form, display_name: e.target.value })} /></label>
        <label>Phone <span className="mgt-optional">(optional)</span><input type="tel" maxLength={40} autoComplete="tel" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></label>
      </>}
      <label>Email<input type="email" required autoComplete="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></label>
      <label>Password<input type="password" required minLength={12} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} aria-describedby={mode === 'register' ? 'pw-help' : undefined} />
        {mode === 'register' && <small id="pw-help">At least 12 characters.</small>}</label>
      <button className="mgt-btn mgt-btn-primary mgt-btn-block" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
    </form>
    <button type="button" className="mgt-link-button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>
      {mode === 'login' ? 'New to MGT? Create an account' : 'Already registered? Sign in'}</button>
  </div>;
}
