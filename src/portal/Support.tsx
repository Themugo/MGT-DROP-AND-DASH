// Support Centre: support requests, complaints and rework requests, all stored as linked records
// the support team works from. Internal staff notes and priorities are never returned to customers.
import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Booking, Complaint, SectionProps, Ticket } from './lib';
import { COMPLAINT_CATEGORIES, SUPPORT_CATEGORIES, dateTime, parseId, post, titleCase } from './lib';
import { Empty, ErrorBox, Feedback, Loading, PageHead, StatusBadge, useAction, useResource } from './ui';

const categoryLabel = (c: string) => SUPPORT_CATEGORIES.find(x => x.value === c)?.label || ({ complaint: 'Complaint', rework: 'Rework request', account_closure: 'Account closure' } as Record<string, string>)[c] || titleCase(c);

export function SupportSection(props: SectionProps) {
  const { key, params } = parseId(props.id);
  if (key === 'new') return <NewRequest {...props} params={params} />;
  if (key === 'complaint') return <NewComplaint {...props} params={params} />;
  if (key) return <TicketView {...props} ticketId={key} />;
  return <SupportHome />;
}

function SupportHome() {
  const tickets = useResource<{ tickets: Ticket[] }>('/api/customer/support');
  const complaints = useResource<{ complaints: Complaint[] }>('/api/customer/complaints');
  const [tab, setTab] = useState<'requests' | 'complaints'>('requests');
  return <div className="cp-section">
    <PageHead kicker="Customer care" title="Support Centre" intro="Ask a question, report a problem or request rework. Every reply is kept with the request."
      actions={<><a className="mgt-btn mgt-btn-primary" href="#/support/new">New support request</a><a className="mgt-btn mgt-btn-outline" href="#/support/complaint">Report a problem</a></>} />
    <div className="cp-tabs" role="tablist" aria-label="Support records">
      <button type="button" role="tab" id="cp-sup-requests" aria-selected={tab === 'requests'} aria-controls="cp-sup-panel" className={tab === 'requests' ? 'is-on' : ''} onClick={() => setTab('requests')}>Requests</button>
      <button type="button" role="tab" id="cp-sup-complaints" aria-selected={tab === 'complaints'} aria-controls="cp-sup-panel" className={tab === 'complaints' ? 'is-on' : ''} onClick={() => setTab('complaints')}>Complaints and rework</button>
    </div>
    <div role="tabpanel" id="cp-sup-panel" aria-labelledby={`cp-sup-${tab}`}>
      {tab === 'requests' && (tickets.loading && !tickets.data ? <Loading /> : tickets.error ? <ErrorBox message={tickets.error} onRetry={tickets.reload} />
        : !tickets.data?.tickets.length ? <Empty title="No support requests" action={<a className="mgt-btn mgt-btn-primary" href="#/support/new">New support request</a>}>You don't have any support requests yet.</Empty>
        : <ul className="cp-list">{tickets.data.tickets.map(t => <li key={t.id}>
          <div className="cp-list-main"><b>{t.subject}</b><small>{t.ticket_number} · {categoryLabel(t.category)}{t.booking_number ? ` · ${t.booking_number}` : ''} · updated {dateTime(t.updated_at)}</small>
            {t.last_author === 'staff' && !['resolved', 'closed'].includes(t.status) && <small className="cp-highlight">MGT has replied</small>}</div>
          <StatusBadge status={t.status} /><a className="cp-link" href={`#/support/${t.id}`}>Open<span className="cp-sr"> {t.ticket_number}</span></a></li>)}</ul>)}
      {tab === 'complaints' && (complaints.loading && !complaints.data ? <Loading /> : complaints.error ? <ErrorBox message={complaints.error} onRetry={complaints.reload} />
        : !complaints.data?.complaints.length ? <Empty title="No complaints or rework requests">Report damage, missing items or work that was not done properly from the booking.</Empty>
        : <ul className="cp-list">{complaints.data.complaints.map(c => <li key={c.id}>
          <div className="cp-list-main"><b>{c.request_kind === 'rework_request' ? 'Rework request' : 'Complaint'}: {titleCase(c.category)}</b><small>{c.booking_number} · {dateTime(c.created_at)}{c.rework_status ? ` · rework ${titleCase(c.rework_status).toLowerCase()}` : ''}</small>
            {c.resolution && <small>Outcome: {c.resolution}</small>}</div>
          <StatusBadge status={c.status} />{c.ticket_id && <a className="cp-link" href={`#/support/${c.ticket_id}`}>Conversation</a>}</li>)}</ul>)}
    </div>
  </div>;
}

function useBookings() { return useResource<{ bookings: Booking[] }>('/api/customer/bookings?status=all&page_size=100'); }

function NewRequest({ go, onChanged, params }: SectionProps & { params: URLSearchParams }) {
  const bookings = useBookings();
  const action = useAction();
  const [form, setForm] = useState({ category: params.get('category') || 'general', subject: '', message: '', booking_id: params.get('booking') || '', invoice_id: params.get('invoice') || '' });
  const submit = (e: FormEvent) => { e.preventDefault(); action.run(async () => {
    const r = await post<{ ticket: Ticket }>('/api/customer/support', { ...form, booking_id: form.booking_id || null, invoice_id: form.invoice_id || null });
    onChanged(); go('support', r.ticket.id);
  }); };
  return <div className="cp-section">
    <a className="cp-back" href="#/support">← Support Centre</a>
    <PageHead kicker="Customer care" title="New support request" intro="Tell us what you need. Our team replies here and you will see a notification." />
    <form className="cp-panel cp-form cp-form-grid" onSubmit={submit}>
      <label className="cp-field">Topic<select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{SUPPORT_CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
      <label className="cp-field">Related booking <span className="cp-muted">(optional)</span><select value={form.booking_id} onChange={e => setForm({ ...form, booking_id: e.target.value })}>
        <option value="">None</option>{(bookings.data?.bookings || []).map(b => <option key={b.id} value={b.id}>{b.booking_number} · {b.service_name}</option>)}</select></label>
      {form.invoice_id && <p className="cp-wide cp-muted">This request will be linked to the invoice you were viewing.</p>}
      <label className="cp-field cp-wide">Subject<input required maxLength={180} value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })} /></label>
      <label className="cp-field cp-wide">Message<textarea required rows={6} maxLength={8000} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} /></label>
      <p className="cp-wide cp-muted">To report damage, missing items or poor work, use <a className="cp-link" href={`#/support/complaint${form.booking_id ? `?booking=${form.booking_id}` : ''}`}>Report a problem</a> so it is investigated formally.</p>
      {action.error && <div className="cp-wide"><ErrorBox message={action.error} /></div>}
      <div className="cp-dialog-actions cp-wide"><a className="mgt-btn mgt-btn-ghost" href="#/support">Cancel</a><button className="mgt-btn mgt-btn-primary" disabled={action.busy}>{action.busy ? 'Sending…' : 'Send request'}</button></div>
    </form>
  </div>;
}

function NewComplaint({ go, onChanged, params }: SectionProps & { params: URLSearchParams }) {
  const bookings = useBookings();
  const action = useAction();
  const [kind, setKind] = useState<'complaint' | 'rework_request'>(params.get('kind') === 'rework_request' ? 'rework_request' : 'complaint');
  const [form, setForm] = useState({ booking_id: params.get('booking') || '', category: '', description: '', requested_resolution: '' });
  const eligible = (bookings.data?.bookings || []).filter(b => b.order_number && (kind === 'complaint' || ['ready', 'completed'].includes(String(b.order_status))));
  const booking = eligible.find(b => b.id === form.booking_id);
  const categories = COMPLAINT_CATEGORIES[kind].filter(c => !c.family || !booking || c.family === booking.service_family);
  const submit = (e: FormEvent) => { e.preventDefault(); action.run(async () => {
    const r = await post<{ ticket: { id: string } }>('/api/customer/complaints', { kind, ...form });
    onChanged(); go('support', r.ticket.id);
  }); };
  return <div className="cp-section">
    <a className="cp-back" href="#/support">← Support Centre</a>
    <PageHead kicker="Customer care" title="Report a problem" intro="Complaints and rework requests are investigated by our support team, and you can follow the outcome here." />
    <form className="cp-panel cp-form cp-form-grid" onSubmit={submit}>
      <fieldset className="cp-wide cp-segment"><legend>What would you like to do?</legend>
        <label className={kind === 'complaint' ? 'is-selected' : ''}><input type="radio" name="kind" checked={kind === 'complaint'} onChange={() => { setKind('complaint'); setForm({ ...form, category: '' }); }} /> Make a complaint</label>
        <label className={kind === 'rework_request' ? 'is-selected' : ''}><input type="radio" name="kind" checked={kind === 'rework_request'} onChange={() => { setKind('rework_request'); setForm({ ...form, category: '' }); }} /> Ask us to redo the work</label>
      </fieldset>
      <label className="cp-field">Booking<select required value={form.booking_id} onChange={e => setForm({ ...form, booking_id: e.target.value, category: '' })}>
        <option value="">Choose a booking</option>{eligible.map(b => <option key={b.id} value={b.id}>{b.booking_number} · {b.service_name}</option>)}</select>
        {bookings.data && !eligible.length && <small>{kind === 'rework_request' ? 'Rework can be requested once a service is ready or completed.' : 'You can complain about a service once we have started it.'}</small>}</label>
      <label className="cp-field">What went wrong?<select required value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>
        <option value="">Choose one</option>{categories.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
      <label className="cp-field cp-wide">Describe the problem<textarea required rows={5} maxLength={8000} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="Which items or rooms, what you noticed and when." /></label>
      <label className="cp-field cp-wide">What outcome would you like? <span className="cp-muted">(optional)</span><textarea rows={2} maxLength={2000} value={form.requested_resolution} onChange={e => setForm({ ...form, requested_resolution: e.target.value })} /></label>
      <p className="cp-wide cp-muted">Photo uploads are not available yet. Our team may ask you to share photos when they reply.</p>
      {action.error && <div className="cp-wide"><ErrorBox message={action.error} /></div>}
      <div className="cp-dialog-actions cp-wide"><a className="mgt-btn mgt-btn-ghost" href="#/support">Cancel</a><button className="mgt-btn mgt-btn-primary" disabled={action.busy}>{action.busy ? 'Sending…' : kind === 'complaint' ? 'Submit complaint' : 'Request rework'}</button></div>
    </form>
  </div>;
}

type TicketResponse = { ticket: Ticket & { requested_resolution: string; invoice_number: string | null }; messages: { id: string; author_type: string; body: string; created_at: string }[]; events: { from_status: string | null; to_status: string; actor_type: string; created_at: string }[];
  complaint: (Complaint & { history: { from_status: string | null; to_status: string; note: string; created_at: string }[] }) | null };
function TicketView({ ticketId, onChanged }: SectionProps & { ticketId: string }) {
  const d = useResource<TicketResponse>(`/api/customer/support/${ticketId}`);
  const action = useAction();
  const [reply, setReply] = useState('');
  if (d.loading && !d.data) return <Loading />;
  if (d.error || !d.data) return <div className="cp-section"><a className="cp-back" href="#/support">← Support Centre</a><ErrorBox message={d.error || 'Support request not found.'} onRetry={d.reload} /></div>;
  const { ticket: t, messages, complaint } = d.data;
  const closed = ['resolved', 'closed'].includes(t.status);
  const send = (e: FormEvent) => { e.preventDefault(); action.run(async () => { await post(`/api/customer/support/${t.id}/messages`, { message: reply }); setReply(''); d.reload(); onChanged(); }, 'Reply sent.'); };
  return <div className="cp-section">
    <a className="cp-back" href="#/support">← Support Centre</a>
    <PageHead kicker={t.ticket_number} title={t.subject} intro={`${categoryLabel(t.category)}${t.booking_number ? ` · booking ${t.booking_number}` : ''}${t.invoice_number ? ` · invoice ${t.invoice_number}` : ''} · opened ${dateTime(t.created_at)}`} actions={<StatusBadge status={t.status} />} />
    <Feedback error={action.error} notice={action.notice} onClear={() => action.setNotice('')} />
    {complaint && <section className="cp-panel" aria-labelledby="cp-cmp"><h3 id="cp-cmp">{complaint.request_kind === 'rework_request' ? 'Rework request' : 'Complaint'} status</h3>
      <p><StatusBadge status={complaint.status} /> {complaint.rework_status && <span className="cp-muted">Rework: {titleCase(complaint.rework_status)}</span>}</p>
      {complaint.resolution && <p><b>Outcome:</b> {complaint.resolution}</p>}
      <ol className="cp-timeline">{complaint.history.map((h, i) => <li key={i} className={i === complaint.history.length - 1 ? 'is-current' : ''}><span className="cp-dot" aria-hidden="true" /><div><b>{titleCase(h.to_status)}</b><small>{dateTime(h.created_at)}</small>{h.note && <p>{h.note}</p>}</div></li>)}</ol>
    </section>}
    <section className="cp-panel" aria-labelledby="cp-conv"><h3 id="cp-conv">Conversation</h3>
      <ol className="cp-thread">{messages.map(m => <li key={m.id} className={m.author_type === 'customer' ? 'is-me' : 'is-them'}>
        <span className="cp-kicker">{m.author_type === 'customer' ? 'You' : 'MGT support'} · {dateTime(m.created_at)}</span><p>{m.body}</p></li>)}</ol>
      {closed ? <p className="cp-muted">This request is {t.status}. <a className="cp-link" href={`#/support/new${t.booking_id ? `?booking=${t.booking_id}` : ''}`}>Start a new request</a> if you need more help.</p>
        : <form className="cp-form" onSubmit={send}><label className="cp-field">Your reply<textarea required rows={3} maxLength={8000} value={reply} onChange={e => setReply(e.target.value)} /></label>
          <div className="cp-dialog-actions"><button className="mgt-btn mgt-btn-primary" disabled={action.busy || !reply.trim()}>{action.busy ? 'Sending…' : 'Send reply'}</button></div></form>}
    </section>
  </div>;
}
