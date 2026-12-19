// My Bookings: list with canonical status filters, booking detail, and the changes the server allows.
// Buttons are shown from the server's `actions` capabilities; the API re-checks every change.
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { Address, Booking, BookingDetail, SectionProps } from './lib';
import { BOOKING_STATUS, addressLine, dateTime, fulfilmentLabel, money, parseId, patch, post, titleCase } from './lib';
import { Dialog, DocLink, Empty, ErrorBox, Feedback, Loading, PageHead, Pager, StatusBadge, Timeline, useAction, useResource } from './ui';

const FILTERS: { value: string; label: string }[] = [
  { value: 'all', label: 'All bookings' }, { value: 'active', label: 'Active' }, { value: 'completed', label: 'Completed' }, { value: 'cancelled', label: 'Cancelled, declined or missed' },
  ...Object.entries(BOOKING_STATUS).map(([value, v]) => ({ value, label: v.label })),
];
const PAGE_SIZE = 10;

export function BookingsSection(props: SectionProps & { onRequestService: () => void }) {
  const { key, params } = parseId(props.id);
  if (key) return <BookingDetailView {...props} bookingId={key} />;
  return <BookingList {...props} initialStatus={params.get('status') || 'all'} />;
}

type ListResponse = { bookings: Booking[]; total: number; page: number; page_size: number; status_counts: Record<string, number> };
function BookingList({ initialStatus, onRequestService }: SectionProps & { initialStatus: string; onRequestService: () => void }) {
  const [status, setStatus] = useState(FILTERS.some(f => f.value === initialStatus) ? initialStatus : 'all');
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [status]);
  const list = useResource<ListResponse>(`/api/customer/bookings?status=${encodeURIComponent(status)}&page=${page}&page_size=${PAGE_SIZE}`);
  const counts = list.data?.status_counts || {};
  return <div className="cp-section">
    <PageHead kicker="Service history" title="My Bookings" intro="Every booking you have made, with its current status." actions={<button type="button" className="mgt-btn mgt-btn-primary" onClick={onRequestService}>Book a service</button>} />
    <div className="cp-toolbar">
      <label className="cp-field cp-field-inline">Show<select value={status} onChange={e => setStatus(e.target.value)}>
        {FILTERS.map(f => <option key={f.value} value={f.value}>{f.label}{BOOKING_STATUS[f.value] ? ` (${counts[f.value] || 0})` : ''}</option>)}</select></label>
      {list.data && <span className="cp-muted" aria-live="polite">{list.data.total} {list.data.total === 1 ? 'booking' : 'bookings'}</span>}
    </div>
    {list.loading && !list.data ? <Loading label="Loading bookings…" /> : list.error ? <ErrorBox message={list.error} onRetry={list.reload} />
      : !list.data?.bookings.length ? <Empty title={status === 'all' ? 'No bookings yet' : 'No bookings match this filter'} action={status === 'all' ? <button type="button" className="mgt-btn mgt-btn-primary" onClick={onRequestService}>Book your first service</button> : undefined}>
        {status === 'all' ? "You haven't made a booking yet. Explore our services and schedule your first service." : 'Try another status.'}</Empty>
      : <>
        <div className="cp-table-wrap"><table className="cp-table">
          <caption className="cp-sr">Your bookings</caption>
          <thead><tr><th scope="col">Booking</th><th scope="col">Service</th><th scope="col">Appointment</th><th scope="col">Location</th><th scope="col">Amount</th><th scope="col">Status</th><th scope="col"><span className="cp-sr">Actions</span></th></tr></thead>
          <tbody>{list.data.bookings.map(b => <tr key={b.id}>
            <td data-label="Booking"><b>{b.booking_number}</b><small>Booked {dateTime(b.created_at)}</small></td>
            <td data-label="Service">{b.service_name}<small>{titleCase(b.service_family)}{b.service_category && b.service_category.toLowerCase() !== b.service_family ? ` · ${b.service_category}` : ''}</small></td>
            <td data-label="Appointment">{dateTime(b.requested_start)}<small>{fulfilmentLabel(b.fulfilment_mode)}</small></td>
            <td data-label="Location">{b.address_label || b.branch_name || 'To be confirmed'}</td>
            <td data-label="Amount">{b.approved_total ? money(b.currency, b.approved_total) : b.estimated_total ? <>{money(b.currency, b.estimated_total)}<small>Estimate</small></> : 'Quotation pending'}</td>
            <td data-label="Status"><StatusBadge kind="booking" status={b.status} />{b.order_status && <small>Service: {titleCase(b.order_status)}</small>}</td>
            <td className="cp-cell-actions"><a className="mgt-btn mgt-btn-outline cp-btn-sm" href={`#/bookings/${b.id}`}>View<span className="cp-sr"> {b.booking_number}</span></a>
              <a className="cp-link" href={`#/tracking/${b.id}`}>Track<span className="cp-sr"> {b.booking_number}</span></a></td>
          </tr>)}</tbody></table></div>
        <Pager page={page} pageSize={PAGE_SIZE} total={list.data.total} onPage={setPage} />
      </>}
  </div>;
}

type Slot = { id: string; starts_at: string; ends_at: string; remaining: number };
type Cancellation = { booking_number: string; eligible: boolean; route: string; reason: string; implications: { cancellation_fee: null; fee_note: string; payments_recorded: { currency: string; amount: string }[]; refund_note: string; capacity_released: boolean; record_kept: string } };

function BookingDetailView({ bookingId, go, onChanged }: SectionProps & { bookingId: string }) {
  const detail = useResource<BookingDetail>(`/api/customer/bookings/${bookingId}`);
  const action = useAction();
  const [dialog, setDialog] = useState<'' | 'cancel' | 'modify' | 'reschedule' | 'review'>('');
  const done = (msg: string) => { setDialog(''); action.setNotice(msg); detail.reload(); onChanged(); };
  if (detail.loading && !detail.data) return <Loading label="Loading booking…" />;
  if (detail.error || !detail.data) return <div className="cp-section"><a className="cp-back" href="#/bookings">← All bookings</a><ErrorBox message={detail.error || 'Booking not found.'} onRetry={detail.reload} /></div>;
  const { booking: b, tracking, actions, review, documents, fulfilment } = detail.data;
  const invoices: { id: string; invoice_number: string; total: string; currency: string; status: string }[] = b.invoices || [];
  const where = b.service_address ? addressLine(b.service_address) : b.branch_name ? b.branch_name : 'To be confirmed';
  return <div className="cp-section">
    <a className="cp-back" href="#/bookings">← All bookings</a>
    <PageHead kicker={b.booking_number} title={b.service_name} intro={`${titleCase(b.service_family)} · ${fulfilmentLabel(b.fulfilment_mode)}`}
      actions={<StatusBadge kind="booking" status={b.status} />} />
    <Feedback error={action.error} notice={action.notice} onClear={() => action.setNotice('')} />

    <div className="cp-two">
      <section className="cp-panel" aria-labelledby="cp-bk-summary"><h3 id="cp-bk-summary">Booking details</h3>
        <dl className="cp-dl">
          <div><dt>Appointment</dt><dd>{dateTime(b.requested_start)}{b.requested_end ? ` – ${dateTime(b.requested_end).split(', ').pop()}` : ''}</dd></div>
          <div><dt>{b.fulfilment_mode === 'branch_dropoff' ? 'Branch' : 'Service address'}</dt><dd>{b.address_label ? <b>{b.address_label}: </b> : null}{where}</dd></div>
          {b.access_instructions && <div><dt>Access notes</dt><dd>{b.access_instructions}</dd></div>}
          <div><dt>Your instructions</dt><dd>{b.customer_notes || 'None provided'}</dd></div>
          <div><dt>Service order</dt><dd>{b.order_number ? `${b.order_number} · ${titleCase(b.order_status)}` : 'Created once MGT accepts the booking'}</dd></div>
          <div><dt>Price</dt><dd>{b.final_total ? money(b.currency, b.final_total) : b.approved_total ? `${money(b.currency, b.approved_total)} (approved)` : b.quote_total && b.quote_status !== 'draft' ? `${money(b.currency, b.quote_total)} (quotation)` : b.estimated_total ? `${money(b.currency, b.estimated_total)} (estimate)` : 'To be confirmed by quotation'}</dd></div>
          {b.quote_number && <div><dt>Quotation</dt><dd><a className="cp-link" href={`#/quotes/${b.quote_id}`}>{b.quote_number}</a> · {titleCase(b.quote_status)}</dd></div>}
        </dl>
        <div className="cp-actions">
          {actions.modify.allowed && <button type="button" className="mgt-btn mgt-btn-outline" onClick={() => setDialog('modify')}>Change details</button>}
          {actions.reschedule.allowed && <button type="button" className="mgt-btn mgt-btn-outline" onClick={() => setDialog('reschedule')}>Reschedule</button>}
          {actions.cancel.allowed ? <button type="button" className="mgt-btn cp-btn-danger" onClick={() => setDialog('cancel')}>Cancel booking</button>
            : actions.cancel.reason && !['cancelled', 'declined', 'closed', 'fulfilled', 'no_show'].includes(b.status) && <p className="cp-muted cp-note">{actions.cancel.reason}{actions.cancel.route === 'support' && <> <a className="cp-link" href={`#/support/new?booking=${b.id}&category=cancellation`}>Ask support</a></>}</p>}
        </div>
      </section>

      <section className="cp-panel" aria-labelledby="cp-bk-progress">
        <div className="cp-panel-head"><h3 id="cp-bk-progress">Progress</h3><a className="cp-link" href={`#/tracking/${b.id}`}>Full tracking</a></div>
        <p className="cp-current"><span className="cp-kicker">Current stage</span><b>{tracking.current.label}</b><small>{dateTime(tracking.current.at)}</small></p>
        {tracking.next_step && <p className="cp-muted">Next: {tracking.next_step}</p>}
        {fulfilment.length > 0 && <ul className="cp-list cp-compact">{fulfilment.map((l, i) => <li key={i}><div className="cp-list-main"><b>{l.label}</b><small>{l.completed_at ? `Completed ${dateTime(l.completed_at)}` : l.scheduled_start ? `Scheduled ${dateTime(l.scheduled_start)}` : 'Not yet scheduled'}</small></div><StatusBadge status={l.status} /></li>)}</ul>}
        <Timeline items={tracking.milestones.slice(-4)} />
      </section>
    </div>

    <section className="cp-panel" aria-labelledby="cp-bk-docs"><h3 id="cp-bk-docs">Documents and invoices</h3>
      <div className="cp-actions">
        <DocLink href={documents.booking_confirmation}>Booking confirmation</DocLink>
        {documents.quote && <DocLink href={documents.quote}>Quotation</DocLink>}
        {invoices.filter(i => i.status !== 'draft').map(i => <DocLink key={i.id} href={`/api/customer/documents/invoice/${i.id}`}>Invoice {i.invoice_number}</DocLink>)}
      </div>
      {invoices.filter(i => i.status !== 'draft').length > 0 && <ul className="cp-list cp-compact">{invoices.filter(i => i.status !== 'draft').map(i => <li key={i.id}>
        <div className="cp-list-main"><b>{i.invoice_number}</b><small>{money(i.currency, i.total)}</small></div><StatusBadge status={i.status} /><a className="cp-link" href={`#/payments/invoice.${i.id}`}>Open</a></li>)}</ul>}
    </section>

    <section className="cp-panel" aria-labelledby="cp-bk-help"><h3 id="cp-bk-help">Help with this booking</h3>
      {b.order_status === 'completed' && (review ? <p>You rated this service {review.rating} out of 5. Thank you for your feedback.</p>
        : <p>How did we do? <button type="button" className="cp-link" onClick={() => setDialog('review')}>Rate this service</button></p>)}
      <div className="cp-actions">
        <button type="button" className="mgt-btn mgt-btn-outline" onClick={() => go('support', `new?booking=${b.id}`)}>Ask a question</button>
        {b.order_number && <button type="button" className="mgt-btn mgt-btn-outline" onClick={() => go('support', `complaint?booking=${b.id}`)}>Report a problem</button>}
        {['ready', 'completed'].includes(b.order_status) && <button type="button" className="mgt-btn mgt-btn-outline" onClick={() => go('support', `complaint?booking=${b.id}&kind=rework_request`)}>Request rework</button>}
      </div>
    </section>

    {dialog === 'cancel' && <CancelDialog bookingId={b.id} onClose={() => setDialog('')} onDone={() => done('Your booking has been cancelled. It stays in your history.')} />}
    {dialog === 'modify' && <ModifyDialog booking={b} fields={actions.modify.fields} onClose={() => setDialog('')} onDone={() => done('Booking details updated.')} />}
    {dialog === 'reschedule' && <RescheduleDialog booking={b} onClose={() => setDialog('')} onDone={() => done('Your booking has been moved to the new time.')} />}
    {dialog === 'review' && <ReviewDialog bookingId={b.id} onClose={() => setDialog('')} onDone={() => done('Thank you. Your rating has been recorded.')} />}
  </div>;
}

function CancelDialog({ bookingId, onClose, onDone }: { bookingId: string; onClose: () => void; onDone: () => void }) {
  const preview = useResource<Cancellation>(`/api/customer/bookings/${bookingId}/cancellation`);
  const action = useAction();
  const [reason, setReason] = useState('');
  const confirm = () => action.run(async () => { await post(`/api/customer/bookings/${bookingId}/cancel`, { reason: reason.trim() || 'Cancelled by customer in the portal' }); onDone(); });
  const p = preview.data;
  return <Dialog open title="Cancel this booking?" onClose={onClose} footer={<>
    <button type="button" className="mgt-btn mgt-btn-ghost" onClick={onClose}>Keep booking</button>
    {p?.eligible && <button type="button" className="mgt-btn cp-btn-danger" disabled={action.busy} onClick={confirm}>{action.busy ? 'Cancelling…' : 'Cancel booking'}</button>}</>}>
    {preview.loading ? <Loading label="Checking what cancelling means…" /> : preview.error ? <ErrorBox message={preview.error} /> : p && <>
      {!p.eligible ? <p>{p.reason} {p.route === 'support' && <a className="cp-link" href={`#/support/new?booking=${bookingId}&category=cancellation`}>Contact support</a>}</p> : <>
        <ul className="cp-bullets">
          <li>{p.implications.fee_note}</li>
          <li>{p.implications.refund_note}</li>
          {p.implications.payments_recorded.map(x => <li key={x.currency}>Payments recorded: {money(x.currency, x.amount)}</li>)}
          {p.implications.capacity_released && <li>Your reserved appointment time will be released.</li>}
          <li>{p.implications.record_kept}</li>
        </ul>
        <label className="cp-field">Reason <span className="cp-muted">(optional)</span><textarea rows={3} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label>
      </>}</>}
    {action.error && <ErrorBox message={action.error} />}
  </Dialog>;
}

function ModifyDialog({ booking, fields, onClose, onDone }: { booking: Record<string, any>; fields: string[]; onClose: () => void; onDone: () => void }) {
  const addresses = useResource<{ addresses: Address[] }>(fields.includes('address_id') ? '/api/customer/addresses' : null);
  const action = useAction();
  const [notes, setNotes] = useState<string>(booking.customer_notes || '');
  const [addressId, setAddressId] = useState<string>(booking.address_id || '');
  const submit = (e: FormEvent) => { e.preventDefault(); action.run(async () => {
    const body: Record<string, string> = {};
    if (fields.includes('customer_notes') && notes !== (booking.customer_notes || '')) body.customer_notes = notes;
    if (fields.includes('address_id') && addressId && addressId !== booking.address_id) body.address_id = addressId;
    if (!Object.keys(body).length) throw new Error('You have not changed anything.');
    await patch(`/api/customer/bookings/${booking.id}`, body); onDone();
  }); };
  return <Dialog open title="Change booking details" onClose={onClose}>
    <form className="cp-form" onSubmit={submit}>
      {fields.includes('customer_notes') && <label className="cp-field">Instructions for our team<textarea rows={4} maxLength={2000} value={notes} onChange={e => setNotes(e.target.value)} /></label>}
      {fields.includes('address_id') && <label className="cp-field">Service address<select value={addressId} onChange={e => setAddressId(e.target.value)}>
        {(addresses.data?.addresses || []).map(a => <option key={a.id} value={a.id}>{a.label}: {addressLine(a.address)}</option>)}</select>
        <small>The new address must be inside our service area for this service.</small></label>}
      {!fields.includes('address_id') && <p className="cp-muted">The address and time can no longer be changed here. To reschedule, use Reschedule when it is offered, or contact support.</p>}
      {action.error && <ErrorBox message={action.error} />}
      <div className="cp-dialog-actions"><button type="button" className="mgt-btn mgt-btn-ghost" onClick={onClose}>Close</button><button className="mgt-btn mgt-btn-primary" disabled={action.busy}>{action.busy ? 'Saving…' : 'Save changes'}</button></div>
    </form>
  </Dialog>;
}

function RescheduleDialog({ booking, onClose, onDone }: { booking: Record<string, any>; onClose: () => void; onDone: () => void }) {
  const qs = new URLSearchParams({ service_id: booking.service_id, mode: booking.fulfilment_mode });
  if (booking.branch_id) qs.set('branch_id', booking.branch_id);
  const slots = useResource<{ slots: Slot[] }>(`/api/public/capacity-slots?${qs}`);
  const action = useAction();
  const [choice, setChoice] = useState('');
  const options = (slots.data?.slots || []).filter(s => s.id !== booking.capacity_slot_id);
  const confirm = () => action.run(async () => { if (!choice) throw new Error('Choose a new time.'); await post(`/api/customer/bookings/${booking.id}/reschedule`, { capacity_slot_id: choice }); onDone(); });
  return <Dialog open title="Choose a new time" onClose={onClose} footer={<><button type="button" className="mgt-btn mgt-btn-ghost" onClick={onClose}>Close</button>
    <button type="button" className="mgt-btn mgt-btn-primary" disabled={!choice || action.busy} onClick={confirm}>{action.busy ? 'Moving…' : 'Confirm new time'}</button></>}>
    <p>Current appointment: <b>{dateTime(booking.requested_start)}</b></p>
    {slots.loading ? <Loading label="Finding available times…" /> : slots.error ? <ErrorBox message={slots.error} /> : !options.length ? <p>No other times are open right now. Please contact support and we will help you find one.</p>
      : <fieldset className="cp-slots"><legend>Available times</legend>{options.map(s => <label key={s.id} className={choice === s.id ? 'is-selected' : ''}>
        <input type="radio" name="slot" value={s.id} checked={choice === s.id} onChange={() => setChoice(s.id)} /><span>{dateTime(s.starts_at)}</span><small>{s.remaining} {s.remaining === 1 ? 'place' : 'places'} left</small></label>)}</fieldset>}
    {action.error && <ErrorBox message={action.error} />}
  </Dialog>;
}

function ReviewDialog({ bookingId, onClose, onDone }: { bookingId: string; onClose: () => void; onDone: () => void }) {
  const action = useAction();
  const [rating, setRating] = useState(0);
  const [comments, setComments] = useState('');
  const submit = () => action.run(async () => { if (!rating) throw new Error('Choose a rating.'); await post(`/api/customer/bookings/${bookingId}/review`, { rating, comments }); onDone(); });
  return <Dialog open title="Rate this service" onClose={onClose} footer={<><button type="button" className="mgt-btn mgt-btn-ghost" onClick={onClose}>Close</button>
    <button type="button" className="mgt-btn mgt-btn-primary" disabled={action.busy} onClick={submit}>Submit rating</button></>}>
    <fieldset className="cp-rating"><legend>Your rating</legend>{[1, 2, 3, 4, 5].map(n => <label key={n}><input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} /><span aria-hidden="true">{n <= rating ? '★' : '☆'}</span><span className="cp-sr">{n} out of 5</span></label>)}</fieldset>
    <label className="cp-field">Comments <span className="cp-muted">(optional, seen only by MGT)</span><textarea rows={3} maxLength={2000} value={comments} onChange={e => setComments(e.target.value)} /></label>
    {action.error && <ErrorBox message={action.error} />}
  </Dialog>;
}

