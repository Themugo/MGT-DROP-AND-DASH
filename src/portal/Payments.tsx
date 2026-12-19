// Invoices & Payments: balances are calculated by the server from recorded payments.
// A payment is shown as received only once the backend records it as succeeded.
import { useState } from 'react';
import type { Invoice, Payment, Refund, SectionProps } from './lib';
import { dateOnly, dateTime, money, parseId, post, titleCase } from './lib';
import { DocLink, Empty, ErrorBox, Feedback, Loading, PageHead, StatusBadge, useAction, useResource } from './ui';

const PROVIDER: Record<string, string> = { mock: 'Test payment (no real money)', mpesa: 'M-Pesa', paystack: 'Card or mobile money', manual: 'Recorded by MGT', cash: 'Cash', bank_transfer: 'Bank transfer' };
const providerLabel = (p: string) => PROVIDER[p] || titleCase(p);

export function PaymentsSection(props: SectionProps) {
  const { key } = parseId(props.id);
  const [kind, id] = key.split('.');
  if (kind === 'invoice' && id) return <InvoiceDetail {...props} invoiceId={id} />;
  if (kind === 'payment' && id) return <PaymentDetail paymentId={id} />;
  return <FinanceOverview />;
}

function FinanceOverview() {
  const inv = useResource<{ invoices: Invoice[] }>('/api/customer/invoices');
  const pay = useResource<{ payments: Payment[]; refunds: Refund[] }>('/api/customer/payments');
  const [tab, setTab] = useState<'invoices' | 'payments' | 'refunds'>('invoices');
  const invoices = inv.data?.invoices || [];
  const outstanding = invoices.filter(i => Number(i.outstanding_balance) > 0);
  const totals = Object.entries(outstanding.reduce<Record<string, number>>((m, i) => ({ ...m, [i.currency]: (m[i.currency] || 0) + Number(i.outstanding_balance) }), {}));
  return <div className="cp-section">
    <PageHead kicker="Billing" title="Invoices & Payments" intro="Your invoices, the payments we have received and any refunds." />
    <div className="cp-stats cp-stats-3">
      <div className="cp-stat"><span>Outstanding balance</span><b>{totals.length ? totals.map(([c, v]) => money(c, v)).join(' · ') : 'Nothing due'}</b><small>{outstanding.length} unpaid {outstanding.length === 1 ? 'invoice' : 'invoices'}</small></div>
      <div className="cp-stat"><span>Overdue</span><b>{outstanding.filter(i => i.overdue).length}</b><small>Past their due date</small></div>
      <div className="cp-stat"><span>Payments received</span><b>{(pay.data?.payments || []).filter(p => p.status === 'succeeded').length}</b><small>Confirmed by MGT</small></div>
    </div>
    <div className="cp-tabs" role="tablist" aria-label="Billing records">
      {(['invoices', 'payments', 'refunds'] as const).map(t => <button key={t} type="button" role="tab" id={`cp-fin-${t}`} aria-selected={tab === t} aria-controls={`cp-fin-panel-${t}`} className={tab === t ? 'is-on' : ''} onClick={() => setTab(t)}>{titleCase(t)}</button>)}
    </div>
    <div role="tabpanel" id={`cp-fin-panel-${tab}`} aria-labelledby={`cp-fin-${tab}`}>
      {tab === 'invoices' && (inv.loading && !inv.data ? <Loading /> : inv.error ? <ErrorBox message={inv.error} onRetry={inv.reload} /> : !invoices.length ? <Empty title="No invoices yet">Invoices appear here once MGT issues them for a service.</Empty>
        : <div className="cp-table-wrap"><table className="cp-table"><caption className="cp-sr">Invoices</caption>
          <thead><tr><th scope="col">Invoice</th><th scope="col">Service</th><th scope="col">Issued</th><th scope="col">Due</th><th scope="col">Total</th><th scope="col">Balance</th><th scope="col">Status</th><th scope="col"><span className="cp-sr">Actions</span></th></tr></thead>
          <tbody>{invoices.map(i => <tr key={i.id}>
            <td data-label="Invoice"><b>{i.invoice_number}</b><small>{i.booking_number}</small></td><td data-label="Service">{i.service_name || '—'}</td>
            <td data-label="Issued">{dateOnly(i.issued_at)}</td><td data-label="Due">{dateOnly(i.due_at)}{i.overdue && <small className="cp-danger-text">Overdue</small>}</td>
            <td data-label="Total">{money(i.currency, i.total)}</td><td data-label="Balance"><b>{money(i.currency, i.outstanding_balance)}</b></td>
            <td data-label="Status"><StatusBadge status={i.status} /></td>
            <td className="cp-cell-actions"><a className="mgt-btn mgt-btn-outline cp-btn-sm" href={`#/payments/invoice.${i.id}`}>View<span className="cp-sr"> {i.invoice_number}</span></a></td></tr>)}</tbody></table></div>)}
      {tab === 'payments' && (pay.loading && !pay.data ? <Loading /> : pay.error ? <ErrorBox message={pay.error} onRetry={pay.reload} /> : !pay.data?.payments.length ? <Empty title="No payments yet">Your payment history will appear here once you have a recorded transaction.</Empty>
        : <ul className="cp-list">{pay.data.payments.map(p => <li key={p.id}><div className="cp-list-main"><b>{money(p.currency, p.amount)}</b><small>{providerLabel(p.provider)} · {p.invoice_number || p.order_number} · {dateTime(p.received_at || p.created_at)}</small></div>
          <StatusBadge status={p.status} /><a className="cp-link" href={`#/payments/payment.${p.id}`}>Details</a></li>)}</ul>)}
      {tab === 'refunds' && (pay.loading && !pay.data ? <Loading /> : !pay.data?.refunds.length ? <Empty title="No refunds">Refunds approved by our finance team appear here.</Empty>
        : <ul className="cp-list">{pay.data.refunds.map(r => <li key={r.id}><div className="cp-list-main"><b>{money(r.currency || 'KES', r.amount)}</b><small>{r.invoice_number || 'Payment refund'} · {dateTime(r.created_at)}{r.reason ? ` · ${r.reason}` : ''}</small></div><StatusBadge status={r.status} /></li>)}</ul>)}
    </div>
  </div>;
}

type InvoiceResponse = { invoice: Invoice & Record<string, any>; payments: Payment[]; refunds: Refund[] };
function InvoiceDetail({ invoiceId, onChanged }: SectionProps & { invoiceId: string }) {
  const d = useResource<InvoiceResponse>(`/api/customer/invoices/${invoiceId}`);
  const cap = useResource<{ mode: string; payment_initiation_enabled: boolean }>('/api/customer/payment-capabilities');
  const action = useAction();
  if (d.loading && !d.data) return <Loading />;
  if (d.error || !d.data) return <div className="cp-section"><a className="cp-back" href="#/payments">← Invoices & Payments</a><ErrorBox message={d.error || 'Invoice not found.'} onRetry={d.reload} /></div>;
  const { invoice: i, payments, refunds } = d.data;
  const due = Number(i.outstanding_balance) > 0 && ['issued', 'part_paid'].includes(i.status);
  const pending = payments.find(p => ['pending', 'authorized'].includes(p.status));
  const pay = () => action.run(async () => {
    await post('/api/customer/payments', { invoice_id: i.id, idempotency_key: `portal-${i.id}-${crypto.randomUUID()}` });
    d.reload(); onChanged();
  }, 'Test payment started. It will show as received only after MGT confirms it.');
  return <div className="cp-section">
    <a className="cp-back" href="#/payments">← Invoices & Payments</a>
    <PageHead kicker="Invoice" title={i.invoice_number} intro={`${i.service_name || 'Service'} · booking ${i.booking_number}`} actions={<StatusBadge status={i.status} />} />
    <Feedback error={action.error} notice={action.notice} onClear={() => action.setNotice('')} />
    <div className="cp-two">
      <section className="cp-panel" aria-labelledby="cp-inv-sum"><h3 id="cp-inv-sum">Summary</h3>
        <dl className="cp-dl cp-totals">
          <div><dt>Subtotal</dt><dd>{money(i.currency, i.subtotal)}</dd></div><div><dt>Fees</dt><dd>{money(i.currency, i.fees)}</dd></div><div><dt>Tax</dt><dd>{money(i.currency, i.tax)}</dd></div>
          <div className="cp-total"><dt>Total</dt><dd>{money(i.currency, i.total)}</dd></div><div><dt>Paid</dt><dd>{money(i.currency, i.amount_paid)}</dd></div>
          <div className="cp-total"><dt>Balance due</dt><dd>{money(i.currency, i.outstanding_balance)}</dd></div>
          <div><dt>Issued</dt><dd>{dateOnly(i.issued_at)}</dd></div><div><dt>Due</dt><dd>{dateOnly(i.due_at)}{i.overdue ? ' (overdue)' : ''}</dd></div>
        </dl>
        <div className="cp-actions"><DocLink href={`/api/customer/documents/invoice/${i.id}`}>Invoice document</DocLink>
          <a className="mgt-btn mgt-btn-ghost cp-btn-sm" href={`#/support/new?invoice=${i.id}&category=payment_invoice`}>Question about this invoice</a></div>
      </section>
      <section className="cp-panel" aria-labelledby="cp-inv-pay"><h3 id="cp-inv-pay">Pay this invoice</h3>
        {!due ? <p>{i.status === 'paid' ? 'This invoice is fully paid. Thank you.' : 'There is nothing to pay on this invoice.'}</p>
          : pending ? <p role="status">A payment of {money(pending.currency, pending.amount)} is waiting for confirmation. It will show as received once MGT confirms it.</p>
          : cap.data?.mode === 'mock_test' ? <><p className="cp-warn">Test environment: this starts a simulated payment. No real money moves, and it is confirmed only by a signed test callback.</p>
            <button type="button" className="mgt-btn mgt-btn-primary" disabled={action.busy} onClick={pay}>{action.busy ? 'Starting…' : `Start test payment of ${money(i.currency, i.outstanding_balance)}`}</button></>
          : <p>Online payment is not available yet. Please pay using the details on your invoice or contact MGT; your balance updates once the payment is recorded.</p>}
      </section>
    </div>
    <section className="cp-panel" aria-labelledby="cp-inv-hist"><h3 id="cp-inv-hist">Payments and refunds</h3>
      {!payments.length && !refunds.length ? <p className="cp-muted">No payments recorded for this invoice yet.</p> : <ul className="cp-list cp-compact">
        {payments.map(p => <li key={p.id}><div className="cp-list-main"><b>{money(p.currency, p.amount)}</b><small>{providerLabel(p.provider)} · {dateTime(p.received_at || p.created_at)}</small></div><StatusBadge status={p.status} />
          {['succeeded', 'refunded'].includes(p.status) ? <DocLink href={`/api/customer/documents/receipt/${p.id}`}>Receipt</DocLink> : <a className="cp-link" href={`#/payments/payment.${p.id}`}>Details</a>}</li>)}
        {refunds.map(r => <li key={r.id}><div className="cp-list-main"><b>Refund {money(i.currency, r.amount)}</b><small>{dateTime(r.created_at)}{r.reason ? ` · ${r.reason}` : ''}</small></div><StatusBadge status={r.status} /></li>)}
      </ul>}
    </section>
  </div>;
}

function PaymentDetail({ paymentId }: { paymentId: string }) {
  const d = useResource<{ payment: Payment & { booking_number: string; reversed_at: string | null; receipt_available: boolean }; refunds: Refund[] }>(`/api/customer/payments/${paymentId}`);
  if (d.loading && !d.data) return <Loading />;
  if (d.error || !d.data) return <div className="cp-section"><a className="cp-back" href="#/payments">← Invoices & Payments</a><ErrorBox message={d.error || 'Payment not found.'} onRetry={d.reload} /></div>;
  const { payment: p, refunds } = d.data;
  return <div className="cp-section">
    <a className="cp-back" href="#/payments">← Invoices & Payments</a>
    <PageHead kicker="Payment" title={money(p.currency, p.amount)} intro={`${providerLabel(p.provider)} · ${p.invoice_number || p.order_number}`} actions={<StatusBadge status={p.status} />} />
    <section className="cp-panel"><dl className="cp-dl">
      <div><dt>Status</dt><dd>{p.status === 'succeeded' ? 'Received and confirmed' : p.status === 'pending' || p.status === 'authorized' ? 'Waiting for confirmation' : titleCase(p.status)}</dd></div>
      <div><dt>Reference</dt><dd>{p.provider_reference || 'Not yet assigned'}</dd></div>
      <div><dt>Started</dt><dd>{dateTime(p.created_at)}</dd></div>{p.received_at && <div><dt>Received</dt><dd>{dateTime(p.received_at)}</dd></div>}
      {p.reversed_at && <div><dt>Reversed</dt><dd>{dateTime(p.reversed_at)}</dd></div>}
      <div><dt>Booking</dt><dd>{p.booking_number}</dd></div>
    </dl>
      <div className="cp-actions">{p.receipt_available && <DocLink href={`/api/customer/documents/receipt/${p.id}`}>Receipt</DocLink>}
        {p.invoice_id && <a className="mgt-btn mgt-btn-ghost cp-btn-sm" href={`#/payments/invoice.${p.invoice_id}`}>Open invoice</a>}</div></section>
    {refunds.length > 0 && <section className="cp-panel"><h3>Refunds</h3><ul className="cp-list cp-compact">{refunds.map(r => <li key={r.id}><div className="cp-list-main"><b>{money(p.currency, r.amount)}</b><small>{dateTime(r.created_at)}</small></div><StatusBadge status={r.status} /></li>)}</ul></section>}
  </div>;
}
