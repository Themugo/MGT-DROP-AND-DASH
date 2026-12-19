// Quotations: amounts are whatever MGT's admin-configured pricing produced for the issued revision.
// The portal never calculates or hard-codes a price.
import { useState } from 'react';
import type { Quote, SectionProps } from './lib';
import { addressLine, dateOnly, dateTime, fulfilmentLabel, money, parseId, post, titleCase } from './lib';
import { Dialog, DocLink, Empty, ErrorBox, Feedback, Loading, PageHead, StatusBadge, useAction, useResource } from './ui';

const QUOTE_LABEL: Record<string, string> = { draft: 'Being prepared', issued: 'Being prepared', awaiting_approval: 'Awaiting your decision', approved: 'Approved', declined: 'Declined', expired: 'Expired', superseded: 'Replaced by a newer quotation', cancelled: 'Cancelled' };
const priced = (status: string) => !['draft', 'issued'].includes(status);

type Props = SectionProps & { onRequestQuote: () => void; onBookApprovedQuote: (q: Quote) => void };
export function QuotesSection(props: Props) {
  const { key } = parseId(props.id);
  return key ? <QuoteDetail {...props} quoteId={key} /> : <QuoteList {...props} />;
}

function QuoteList({ onRequestQuote }: Props) {
  const list = useResource<{ quotes: Quote[] }>('/api/customer/quotes');
  return <div className="cp-section">
    <PageHead kicker="Quotations" title="Quotations" intro="Prices are set by MGT for your specific request. Review each quotation and decide when it is ready."
      actions={<button type="button" className="mgt-btn mgt-btn-primary" onClick={onRequestQuote}>Request a quotation</button>} />
    {list.loading && !list.data ? <Loading /> : list.error ? <ErrorBox message={list.error} onRetry={list.reload} />
      : !list.data?.quotes.length ? <Empty title="No quotations yet" action={<button type="button" className="mgt-btn mgt-btn-primary" onClick={onRequestQuote}>Request a quotation</button>}>Ask for a quotation for larger or custom jobs, such as office or deep cleaning.</Empty>
      : <ul className="cp-cards">{list.data.quotes.map(q => <li key={q.id}><a className="cp-card-link" href={`#/quotes/${q.id}`}>
        <span className="cp-kicker">{q.quote_number}{q.current_revision > 1 ? ` · revision ${q.current_revision}` : ''}</span><b>{q.service_name}</b>
        <small>{fulfilmentLabel(q.requested_fulfilment_mode)}{q.valid_until && priced(q.status) ? ` · valid until ${dateOnly(q.valid_until)}` : ''}</small>
        <span className="cp-amount">{priced(q.status) ? money(q.currency, q.total) : 'Price not yet issued'}</span>
        <span className={`cp-badge cp-tone-${q.status === 'awaiting_approval' ? 'info' : q.status === 'approved' ? 'good' : ['declined', 'expired', 'cancelled'].includes(q.status) ? 'bad' : 'wait'}`}>{QUOTE_LABEL[q.status] || titleCase(q.status)}</span>
      </a></li>)}</ul>}
  </div>;
}

type Detail = { quote: Record<string, any>; revisions: { revision: number; subtotal: string; fees: string; tax: string; total: string; change_reason: string | null; created_at: string }[]; decisions: { revision: number; decision: string; notes: string; decided_at: string }[] };
function QuoteDetail({ quoteId, onChanged, onBookApprovedQuote }: Props & { quoteId: string }) {
  const d = useResource<Detail>(`/api/customer/quotes/${quoteId}`);
  const list = useResource<{ quotes: Quote[] }>('/api/customer/quotes');
  const action = useAction();
  const [decision, setDecision] = useState<'' | 'approved' | 'declined' | 'requested_change'>('');
  const [notes, setNotes] = useState('');
  if (d.loading && !d.data) return <Loading />;
  if (d.error || !d.data) return <div className="cp-section"><a className="cp-back" href="#/quotes">← All quotations</a><ErrorBox message={d.error || 'Quotation not found.'} onRetry={d.reload} /></div>;
  const q = d.data.quote;
  const listed = list.data?.quotes.find(x => x.id === q.id);
  const decide = () => action.run(async () => {
    if (decision === 'requested_change' && !notes.trim()) throw new Error('Tell us what you would like changed.');
    await post(`/api/customer/quotes/${q.id}/decision`, { decision, notes: notes.trim() });
    setDecision(''); setNotes(''); d.reload(); list.reload(); onChanged();
  }, decision === 'approved' ? 'Quotation approved. You can now book this service.' : decision === 'declined' ? 'Quotation declined.' : 'Your change request was sent. MGT will issue a revised quotation.');
  return <div className="cp-section">
    <a className="cp-back" href="#/quotes">← All quotations</a>
    <PageHead kicker={q.quote_number} title={q.service_name} intro={`${fulfilmentLabel(q.requested_fulfilment_mode)} · requested ${dateOnly(q.created_at)}`}
      actions={<span className={`cp-badge cp-tone-${q.status === 'approved' ? 'good' : q.status === 'awaiting_approval' ? 'info' : 'wait'}`}>{QUOTE_LABEL[q.status] || titleCase(q.status)}</span>} />
    <Feedback error={action.error} notice={action.notice} onClear={() => action.setNotice('')} />
    <div className="cp-two">
      <section className="cp-panel" aria-labelledby="cp-q-price"><h3 id="cp-q-price">Price</h3>
        {priced(q.status) ? <dl className="cp-dl cp-totals">
          <div><dt>Subtotal</dt><dd>{money(q.currency, q.subtotal)}</dd></div><div><dt>Fees</dt><dd>{money(q.currency, q.fees)}</dd></div>
          <div><dt>Tax</dt><dd>{money(q.currency, q.tax)}</dd></div><div className="cp-total"><dt>Total</dt><dd>{money(q.currency, q.total)}</dd></div>
          {q.valid_until && <div><dt>Valid until</dt><dd>{dateOnly(q.valid_until)}</dd></div>}</dl>
          : <p>Our team is assessing your request. You will be notified when the quotation is ready for your decision.</p>}
        <div className="cp-actions">
          {q.status === 'awaiting_approval' && <>
            <button type="button" className="mgt-btn mgt-btn-primary" onClick={() => setDecision('approved')}>Approve</button>
            <button type="button" className="mgt-btn mgt-btn-outline" onClick={() => setDecision('requested_change')}>Ask for changes</button>
            <button type="button" className="mgt-btn cp-btn-danger" onClick={() => setDecision('declined')}>Decline</button></>}
          {q.status === 'approved' && listed && <button type="button" className="mgt-btn mgt-btn-primary" onClick={() => onBookApprovedQuote(listed)}>Book this service</button>}
          {q.status !== 'draft' && <DocLink href={`/api/customer/documents/quote/${q.id}`}>Quotation document</DocLink>}
        </div>
      </section>
      <section className="cp-panel" aria-labelledby="cp-q-scope"><h3 id="cp-q-scope">Request</h3>
        <dl className="cp-dl">
          <div><dt>Location</dt><dd>{q.service_address ? `${q.address_label}: ${addressLine(q.service_address)}` : q.branch_name || 'To be confirmed'}</dd></div>
          {Object.entries(q.request_scope || {}).filter(([, v]) => v !== null && v !== '' && typeof v !== 'object').map(([k, v]) => <div key={k}><dt>{titleCase(k)}</dt><dd>{String(v)}</dd></div>)}
        </dl>
      </section>
    </div>
    {(d.data.revisions.length > 0 || d.data.decisions.length > 0) && <section className="cp-panel" aria-labelledby="cp-q-hist"><h3 id="cp-q-hist">History</h3>
      <ul className="cp-list cp-compact">
        {d.data.revisions.map(r => <li key={`r${r.revision}`}><div className="cp-list-main"><b>Revision {r.revision}</b><small>{dateTime(r.created_at)}{r.change_reason ? ` · ${r.change_reason}` : ''}</small></div><span>{money(q.currency, r.total)}</span></li>)}
        {d.data.decisions.map((x, i) => <li key={`d${i}`}><div className="cp-list-main"><b>You {x.decision === 'requested_change' ? 'asked for changes' : x.decision} revision {x.revision}</b><small>{dateTime(x.decided_at)}{x.notes ? ` · ${x.notes}` : ''}</small></div><StatusBadge status={x.decision === 'requested_change' ? 'pending' : x.decision} /></li>)}
      </ul></section>}
    {decision && <Dialog open title={decision === 'approved' ? `Approve ${money(q.currency, q.total)}?` : decision === 'declined' ? 'Decline this quotation?' : 'Ask for changes'} onClose={() => setDecision('')}
      footer={<><button type="button" className="mgt-btn mgt-btn-ghost" onClick={() => setDecision('')}>Back</button>
        <button type="button" className={`mgt-btn ${decision === 'declined' ? 'cp-btn-danger' : 'mgt-btn-primary'}`} disabled={action.busy} onClick={decide}>{decision === 'approved' ? 'Approve quotation' : decision === 'declined' ? 'Decline quotation' : 'Send request'}</button></>}>
      {decision === 'approved' && <p>Approving accepts this price for the work described. You then choose a time and confirm the booking.</p>}
      {decision === 'declined' && <p>Declining closes this quotation. You can request a new one at any time.</p>}
      <label className="cp-field">{decision === 'requested_change' ? 'What would you like changed?' : 'Note'} {decision !== 'requested_change' && <span className="cp-muted">(optional)</span>}<textarea rows={3} maxLength={1000} value={notes} onChange={e => setNotes(e.target.value)} /></label>
      {action.error && <ErrorBox message={action.error} />}
    </Dialog>}
  </div>;
}
