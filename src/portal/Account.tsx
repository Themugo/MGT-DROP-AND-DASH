// My Account: profile, business and billing details, notification preferences, password,
// signed-in devices and account closure. Email and phone changes need verified delivery, which
// MGT does not have yet, so they are routed to support rather than changed silently.
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { SectionProps } from './lib';
import { dateTime, post, put } from './lib';
import { Dialog, ErrorBox, Feedback, Loading, PageHead, useAction, useResource } from './ui';

type Customer = { id: string; display_name: string; email: string; phone: string | null; business_name: string | null; customer_type: string; communication_preferences: Record<string, boolean>;
  billing_details: Record<string, string> | null; created_at: string; sign_in_email: string; email_verified: boolean; password_changed_at: string | null; last_login_at: string | null };
type Profile = { customer: Customer | null; business_accounts: { multi_user_membership: boolean; note: string } };
type Session = { id: string; created_at: string; last_seen_at: string; expires_at: string; device: string; current: boolean };
const BILLING: { key: string; label: string; type?: string; max: number; hint?: string }[] = [
  { key: 'kra_pin', label: 'KRA PIN', max: 20, hint: 'Format A123456789Z' }, { key: 'contact_person', label: 'Accounts contact', max: 160 },
  { key: 'billing_email', label: 'Billing email', type: 'email', max: 254 }, { key: 'billing_phone', label: 'Billing phone', type: 'tel', max: 40 },
  { key: 'billing_address', label: 'Billing address', max: 300 }, { key: 'purchase_order_reference', label: 'Purchase order reference', max: 80 },
];

export function AccountSection({ onLogout }: SectionProps & { onLogout: () => void }) {
  const profile = useResource<Profile>('/api/customer/profile');
  if (profile.loading && !profile.data) return <Loading />;
  if (profile.error || !profile.data?.customer) return <ErrorBox message={profile.error || 'Your profile could not be loaded.'} onRetry={profile.reload} />;
  const c = profile.data.customer;
  return <div className="cp-section">
    <PageHead kicker={c.customer_type === 'business' ? 'Business account' : 'Personal account'} title="My Account" intro={`Customer since ${dateTime(c.created_at).split(',')[0]}.`} />
    <ProfileForm customer={c} onSaved={profile.reload} />
    {c.customer_type === 'business' && <BusinessForm customer={c} note={profile.data.business_accounts.note} onSaved={profile.reload} />}
    <Preferences customer={c} onSaved={profile.reload} />
    <Security customer={c} onLogout={onLogout} />
    <Closure />
  </div>;
}

function ProfileForm({ customer, onSaved }: { customer: Customer; onSaved: () => void }) {
  const action = useAction();
  const [name, setName] = useState(customer.display_name);
  useEffect(() => setName(customer.display_name), [customer.display_name]);
  const save = (e: FormEvent) => { e.preventDefault(); action.run(async () => { await put('/api/customer/profile', { display_name: name, phone: customer.phone || '' }); onSaved(); }, 'Profile saved.'); };
  return <section className="cp-panel" aria-labelledby="cp-acc-profile"><h3 id="cp-acc-profile">Personal details</h3>
    <Feedback error={action.error} notice={action.notice} onClear={() => action.setNotice('')} />
    <form className="cp-form cp-form-grid" onSubmit={save}>
      <label className="cp-field">Full name<input required maxLength={160} autoComplete="name" value={name} onChange={e => setName(e.target.value)} /></label>
      <label className="cp-field">Sign-in email<input type="email" value={customer.sign_in_email} readOnly aria-describedby="cp-email-help" />
        <small id="cp-email-help">{customer.email_verified ? 'Verified. ' : 'Not yet verified. '}To change it, contact support.</small></label>
      <label className="cp-field">Phone<input type="tel" value={customer.phone || ''} readOnly aria-describedby="cp-phone-help" placeholder="Not provided" />
        <small id="cp-phone-help">Phone changes need verification. <a className="cp-link" href="#/support/new?category=account_access">Ask support</a>.</small></label>
      <div className="cp-dialog-actions cp-wide"><button className="mgt-btn mgt-btn-primary" disabled={action.busy || name.trim() === customer.display_name}>Save</button></div>
    </form></section>;
}

function BusinessForm({ customer, note, onSaved }: { customer: Customer; note: string; onSaved: () => void }) {
  const action = useAction();
  const [business, setBusiness] = useState(customer.business_name || '');
  const [billing, setBilling] = useState<Record<string, string>>(customer.billing_details || {});
  const save = (e: FormEvent) => { e.preventDefault(); action.run(async () => {
    await put('/api/customer/profile', { display_name: customer.display_name, phone: customer.phone || '', business_name: business, billing_details: Object.fromEntries(Object.entries(billing).filter(([, v]) => v && v.trim())) });
    onSaved();
  }, 'Business details saved.'); };
  return <section className="cp-panel" aria-labelledby="cp-acc-biz"><h3 id="cp-acc-biz">Business and billing</h3>
    <p className="cp-muted">These details appear on your invoices and quotations.</p>
    <Feedback error={action.error} notice={action.notice} onClear={() => action.setNotice('')} />
    <form className="cp-form cp-form-grid" onSubmit={save}>
      <label className="cp-field cp-wide">Business name<input required maxLength={160} autoComplete="organization" value={business} onChange={e => setBusiness(e.target.value)} /></label>
      {BILLING.map(f => <label key={f.key} className={`cp-field ${f.key === 'billing_address' ? 'cp-wide' : ''}`}>{f.label} <span className="cp-muted">(optional)</span>
        <input type={f.type || 'text'} maxLength={f.max} value={billing[f.key] || ''} onChange={e => setBilling({ ...billing, [f.key]: e.target.value })} />{f.hint && <small>{f.hint}</small>}</label>)}
      <p className="cp-wide cp-muted">{note}</p>
      <div className="cp-dialog-actions cp-wide"><button className="mgt-btn mgt-btn-primary" disabled={action.busy}>Save business details</button></div>
    </form></section>;
}

function Preferences({ customer, onSaved }: { customer: Customer; onSaved: () => void }) {
  const action = useAction();
  const [prefs, setPrefs] = useState({ email: true, sms: false, whatsapp: false, ...customer.communication_preferences, in_app: true });
  const save = (e: FormEvent) => { e.preventDefault(); action.run(async () => { await put('/api/customer/profile', { display_name: customer.display_name, phone: customer.phone || '', communication_preferences: prefs }); onSaved(); }, 'Preferences saved.'); };
  const toggle = (k: 'email' | 'sms' | 'whatsapp', label: string) => <label className="cp-check"><input type="checkbox" checked={!!prefs[k]} onChange={e => setPrefs({ ...prefs, [k]: e.target.checked })} /> {label}</label>;
  return <section className="cp-panel" aria-labelledby="cp-acc-prefs"><h3 id="cp-acc-prefs">Notification preferences</h3>
    <Feedback error={action.error} notice={action.notice} onClear={() => action.setNotice('')} />
    <form className="cp-form" onSubmit={save}>
      <fieldset className="cp-checks"><legend>How should we contact you?</legend>
        <label className="cp-check"><input type="checkbox" checked disabled /> In the portal (always on for service updates)</label>
        {toggle('email', 'Email')}{toggle('sms', 'SMS')}{toggle('whatsapp', 'WhatsApp')}
      </fieldset>
      <p className="cp-muted">We save your choice now. Email, SMS and WhatsApp messages start once MGT switches those services on.</p>
      <div className="cp-dialog-actions"><button className="mgt-btn mgt-btn-primary" disabled={action.busy}>Save preferences</button></div>
    </form></section>;
}

function Security({ customer, onLogout }: { customer: Customer; onLogout: () => void }) {
  const action = useAction();
  const sessions = useResource<{ sessions: Session[] }>('/api/customer/sessions');
  const [pw, setPw] = useState({ current_password: '', new_password: '', confirm: '' });
  const change = (e: FormEvent) => { e.preventDefault(); action.run(async () => {
    if (pw.new_password !== pw.confirm) throw new Error('The new passwords do not match.');
    await post('/api/customer/password', { current_password: pw.current_password, new_password: pw.new_password });
    setPw({ current_password: '', new_password: '', confirm: '' }); sessions.reload();
  }, 'Password changed. You have been signed out on your other devices.'); };
  const revoke = (s: Session) => action.run(async () => { const r = await post<{ signed_out: boolean }>(`/api/customer/sessions/${s.id}/revoke`); if (r.signed_out) onLogout(); else sessions.reload(); }, 'Device signed out.');
  const revokeOthers = () => action.run(async () => { await post('/api/customer/sessions/revoke-others'); sessions.reload(); }, 'Signed out on all other devices.');
  const others = (sessions.data?.sessions || []).filter(s => !s.current).length;
  return <section className="cp-panel" aria-labelledby="cp-acc-sec"><h3 id="cp-acc-sec">Sign-in and security</h3>
    <Feedback error={action.error} notice={action.notice} onClear={() => action.setNotice('')} />
    <p className="cp-muted">Password last changed {customer.password_changed_at ? dateTime(customer.password_changed_at) : 'when you registered'}. Last sign-in {dateTime(customer.last_login_at)}.</p>
    <form className="cp-form cp-form-grid" onSubmit={change}>
      <input type="email" autoComplete="username" value={customer.sign_in_email} readOnly hidden />
      <label className="cp-field cp-wide">Current password<input type="password" required autoComplete="current-password" value={pw.current_password} onChange={e => setPw({ ...pw, current_password: e.target.value })} /></label>
      <label className="cp-field">New password<input type="password" required minLength={12} autoComplete="new-password" value={pw.new_password} onChange={e => setPw({ ...pw, new_password: e.target.value })} aria-describedby="cp-pw-help" /><small id="cp-pw-help">At least 12 characters.</small></label>
      <label className="cp-field">Confirm new password<input type="password" required minLength={12} autoComplete="new-password" value={pw.confirm} onChange={e => setPw({ ...pw, confirm: e.target.value })} /></label>
      <div className="cp-dialog-actions cp-wide"><button className="mgt-btn mgt-btn-primary" disabled={action.busy}>Change password</button></div>
    </form>
    <h4>Signed-in devices</h4>
    {sessions.loading && !sessions.data ? <Loading /> : sessions.error ? <ErrorBox message={sessions.error} /> : <ul className="cp-list cp-compact">{(sessions.data?.sessions || []).map(s => <li key={s.id}>
      <div className="cp-list-main"><b>{s.device}{s.current ? ' (this device)' : ''}</b><small>Signed in {dateTime(s.created_at)} · last active {dateTime(s.last_seen_at)}</small></div>
      <button type="button" className="cp-link" disabled={action.busy} onClick={() => revoke(s)}>{s.current ? 'Sign out' : 'Sign out this device'}</button></li>)}</ul>}
    {others > 0 && <button type="button" className="mgt-btn mgt-btn-outline" disabled={action.busy} onClick={revokeOthers}>Sign out all other devices</button>}
  </section>;
}

function Closure() {
  const action = useAction();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [result, setResult] = useState('');
  const submit = () => action.run(async () => { const r = await post<{ retention_note: string }>('/api/customer/account/closure-request', { reason }); setResult(r.retention_note); setOpen(false); }, 'Your closure request was sent to our team.');
  return <section className="cp-panel" aria-labelledby="cp-acc-close"><h3 id="cp-acc-close">Close account</h3>
    <Feedback error={open ? '' : action.error} notice={action.notice} />
    {result ? <p>{result}</p> : <><p className="cp-muted">Closing your account is handled by our team so that open bookings, balances and refunds are settled first.</p>
      <button type="button" className="mgt-btn cp-btn-danger" onClick={() => setOpen(true)}>Request account closure</button></>}
    {open && <Dialog open title="Request account closure?" onClose={() => setOpen(false)} footer={<><button type="button" className="mgt-btn mgt-btn-ghost" onClick={() => setOpen(false)}>Keep my account</button>
      <button type="button" className="mgt-btn cp-btn-danger" disabled={action.busy} onClick={submit}>Send request</button></>}>
      <p>Your account stays active until our team confirms. Records the law requires us to keep, such as invoices and payments, are retained.</p>
      <label className="cp-field">Reason <span className="cp-muted">(optional)</span><textarea rows={3} maxLength={2000} value={reason} onChange={e => setReason(e.target.value)} /></label>
      {action.error && <ErrorBox message={action.error} />}
    </Dialog>}
  </section>;
}
