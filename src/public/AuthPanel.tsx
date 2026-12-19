import { useState } from 'react';
import type { FormEvent } from 'react';
import { apiRequest } from '../lib/http';

export type SessionUser = { id: string; email: string; account_type: 'customer' | 'staff'; display_name?: string; roles?: string[]; permissions?: string[]; global_permissions?: string[]; session_idle_minutes?: number };

/** The existing sign-in / registration flow (POST /api/auth/login|register, then /api/auth/me). */
type Mode = 'login' | 'register' | 'forgot' | 'reset';

/** Reads a password reset token from /sign-in?reset=... once, then removes it from the address bar and history. */
let capturedResetToken = '';
function takeResetToken(): string {
  const params = new URLSearchParams(window.location.search);
  const token = params.get('reset') || '';
  if (token) { capturedResetToken = token; params.delete('reset'); window.history.replaceState({}, '', `${window.location.pathname}${params.toString() ? `?${params}` : ''}`); }
  return capturedResetToken;
}

/** Sign-in, registration (personal or business) and password reset (POST /api/auth/*). */
export function AuthPanel({ onSignedIn, initialMode = 'login', title, intro }: { onSignedIn: (user: SessionUser, mode: 'login' | 'register') => void | Promise<void>; initialMode?: 'login' | 'register'; title?: string; intro?: string }) {
  const [resetToken] = useState(takeResetToken);
  const [mode, setMode] = useState<Mode>(resetToken ? 'reset' : initialMode);
  const [form, setForm] = useState({ email: '', password: '', confirm: '', display_name: '', phone: '', account_type: 'individual', business_name: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const switchTo = (next: Mode) => { setMode(next); setError(''); setNotice(''); setForm(f => ({ ...f, password: '', confirm: '' })); };
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      if (mode === 'forgot') {
        await apiRequest('/api/auth/password-reset/request', { method: 'POST', body: JSON.stringify({ email: form.email }) });
        setNotice('If an account exists for that email, a reset link has been prepared. Email delivery is not switched on yet, so if nothing arrives please contact MGT support.');
        return;
      }
      if (mode === 'reset') {
        if (form.password !== form.confirm) throw new Error('The passwords do not match.');
        await apiRequest('/api/auth/password-reset/confirm', { method: 'POST', body: JSON.stringify({ token: resetToken, new_password: form.password }) });
        capturedResetToken = ''; switchTo('login'); setNotice('Your password has been reset and other sessions were signed out. Sign in with your new password.');
        return;
      }
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const body = mode === 'register'
        ? { email: form.email, password: form.password, display_name: form.display_name, phone: form.phone, account_type: form.account_type === 'business' ? 'business' : undefined, business_name: form.account_type === 'business' ? form.business_name : undefined }
        : { email: form.email, password: form.password };
      const data = await apiRequest<{ user: SessionUser }>(endpoint, { method: 'POST', body: JSON.stringify(body) });
      // Load the canonical server identity (roles and effective permission codes) for the new session.
      const identity = await apiRequest<{ user: SessionUser | null }>('/api/auth/me');
      setForm(f => ({ ...f, password: '', confirm: '' }));
      await onSignedIn(identity.user || data.user, mode === 'register' ? 'register' : 'login');
    } catch (e) { setError(e instanceof Error ? e.message : 'Sign-in failed.'); }
    finally { setBusy(false); }
  };
  const heading = title && (mode === 'login' || mode === 'register') ? title : { login: 'Sign in to MGT', register: 'Create your MGT account', forgot: 'Reset your password', reset: 'Choose a new password' }[mode];
  const lead = intro && (mode === 'login' || mode === 'register') ? intro : { login: 'Access your bookings, quotes and invoices.', register: 'Register to book services and track every request.', forgot: 'Enter the email you sign in with.', reset: 'Use at least 12 characters. All your other sessions will be signed out.' }[mode];
  return <div className="mgt-auth-card" id="signin">
    <h2>{heading}</h2>
    <p>{lead}</p>
    {error && <div className="mgt-form-error" role="alert">{error}</div>}
    {notice && <div className="mgt-form-notice" role="status">{notice}</div>}
    <form className="mgt-form-grid" onSubmit={submit}>
      {mode === 'register' && <>
        <fieldset className="mgt-account-type"><legend>Account type</legend>
          <label><input type="radio" name="account_type" checked={form.account_type === 'individual'} onChange={() => setForm({ ...form, account_type: 'individual' })} /> Personal</label>
          <label><input type="radio" name="account_type" checked={form.account_type === 'business'} onChange={() => setForm({ ...form, account_type: 'business' })} /> Business</label>
        </fieldset>
        {form.account_type === 'business' && <label>Business name<input required maxLength={160} autoComplete="organization" value={form.business_name} onChange={e => setForm({ ...form, business_name: e.target.value })} /></label>}
        <label>{form.account_type === 'business' ? 'Your full name' : 'Full name'}<input required maxLength={160} autoComplete="name" value={form.display_name} onChange={e => setForm({ ...form, display_name: e.target.value })} /></label>
        <label>Phone <span className="mgt-optional">(optional)</span><input type="tel" maxLength={40} autoComplete="tel" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></label>
      </>}
      {mode !== 'reset' && <label>Email<input type="email" required autoComplete="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></label>}
      {mode !== 'forgot' && <label>{mode === 'reset' ? 'New password' : 'Password'}<input type="password" required minLength={12} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} aria-describedby={mode !== 'login' ? 'pw-help' : undefined} />
        {mode !== 'login' && <small id="pw-help">At least 12 characters.</small>}</label>}
      {mode === 'reset' && <label>Confirm new password<input type="password" required minLength={12} autoComplete="new-password" value={form.confirm} onChange={e => setForm({ ...form, confirm: e.target.value })} /></label>}
      <button className="mgt-btn mgt-btn-primary mgt-btn-block" disabled={busy}>{busy ? 'Please wait…' : { login: 'Sign in', register: 'Create account', forgot: 'Send reset link', reset: 'Set new password' }[mode]}</button>
    </form>
    {mode === 'login' && <button type="button" className="mgt-link-button" onClick={() => switchTo('forgot')}>Forgot your password?</button>}
    <button type="button" className="mgt-link-button" onClick={() => switchTo(mode === 'login' ? 'register' : 'login')}>
      {mode === 'login' ? 'New to MGT? Create an account' : mode === 'register' ? 'Already registered? Sign in' : 'Back to sign in'}</button>
  </div>;
}
