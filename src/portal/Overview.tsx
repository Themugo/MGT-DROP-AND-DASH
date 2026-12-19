// Overview: every figure is read from GET /api/customer/overview and /activity. Nothing is estimated here.
import type { Activity, Overview, SectionProps, Upcoming } from './lib';
import { dateTime, fulfilmentLabel, money } from './lib';
import { Empty, ErrorBox, Loading, PageHead, Stat, StatusBadge, useResource } from './ui';

type Props = SectionProps & { counts: Overview | null; onRequestService: () => void; onRequestQuote: () => void };

export function OverviewSection({ go, onRequestService, onRequestQuote }: Props) {
  const ov = useResource<{ overview: Overview; customer: { preferred_name: string; customer_type: string; business_name: string | null }; upcoming: Upcoming[] }>('/api/customer/overview');
  const act = useResource<{ activity: Activity[] }>('/api/customer/activity');
  if (ov.loading && !ov.data) return <Loading label="Loading your account…" />;
  if (ov.error || !ov.data) return <ErrorBox message={ov.error || 'Your account summary could not be loaded.'} onRetry={ov.reload} />;
  const { overview: o, customer, upcoming } = ov.data;
  const balance = o.outstanding_balances.length ? o.outstanding_balances.map(b => money(b.currency, b.amount)).join(' · ') : 'Nothing due';
  return <div className="cp-section">
    <PageHead kicker={customer.customer_type === 'business' ? `Business account${customer.business_name ? ` · ${customer.business_name}` : ''}` : 'Personal account'} title={customer.preferred_name ? `Welcome back, ${customer.preferred_name}` : 'Welcome back'}
      intro="Your bookings, quotations, invoices and support requests, kept up to date by MGT." />
    <nav className="cp-quick" aria-label="Quick actions">
      <button type="button" className="mgt-btn mgt-btn-primary" onClick={onRequestService}>Book a Service</button>
      <a className="mgt-btn mgt-btn-outline" href="#/tracking">Track a Booking</a>
      <a className="mgt-btn mgt-btn-outline" href="#/payments">View Payments</a>
      <a className="mgt-btn mgt-btn-outline" href="#/support/new">Request Support</a>
      <button type="button" className="mgt-btn mgt-btn-ghost" onClick={onRequestQuote}>Request a quotation</button>
    </nav>

    {(o.quotes_awaiting_decision > 0 || o.outstanding_invoices > 0) && <div className="cp-callouts">
      {o.quotes_awaiting_decision > 0 && <button type="button" className="cp-callout" onClick={() => go('quotes')}>
        <b>{o.quotes_awaiting_decision === 1 ? 'A quotation needs your decision' : `${o.quotes_awaiting_decision} quotations need your decision`}</b><span>Review and approve or decline →</span></button>}
      {o.outstanding_invoices > 0 && <button type="button" className="cp-callout" onClick={() => go('payments')}>
        <b>Outstanding balance: {balance}</b><span>{o.outstanding_invoices === 1 ? '1 invoice' : `${o.outstanding_invoices} invoices`} awaiting payment →</span></button>}
    </div>}

    <div className="cp-stats">
      <Stat label="Active bookings" value={o.active_bookings} hint="Requests still open" onClick={() => go('bookings', '?status=active')} />
      <Stat label="Upcoming services" value={o.upcoming_services} hint="Confirmed appointments" onClick={() => go('bookings', '?status=confirmed')} />
      <Stat label="Services in progress" value={o.services_in_progress} hint="Work under way" onClick={() => go('tracking')} />
      <Stat label="Completed services" value={o.completed_services} hint="Service history" onClick={() => go('bookings', '?status=completed')} />
      <Stat label="Pending quotations" value={o.pending_quotes} hint={o.quotes_awaiting_decision ? `${o.quotes_awaiting_decision} awaiting you` : 'Being prepared'} onClick={() => go('quotes')} />
      <Stat label="Outstanding balance" value={balance} hint="Calculated from your invoices" onClick={() => go('payments')} />
      <Stat label="Unread notifications" value={o.unread_notifications} onClick={() => go('notifications')} />
      <Stat label="Open support requests" value={o.open_support_requests} onClick={() => go('support')} />
    </div>

    <div className="cp-two">
      <section className="cp-panel" aria-labelledby="cp-upcoming">
        <div className="cp-panel-head"><h3 id="cp-upcoming">Upcoming services</h3><a className="cp-link" href="#/bookings">All bookings</a></div>
        {upcoming.length === 0 ? <Empty title="No upcoming services">Book a service and your confirmed appointments will appear here.</Empty>
          : <ul className="cp-list">{upcoming.map(u => <li key={u.id}>
            <div className="cp-list-main"><b>{u.service_name}</b><small>{u.booking_number} · {dateTime(u.requested_start)} · {fulfilmentLabel(u.fulfilment_mode)}{u.location ? ` · ${u.location}` : ''}</small></div>
            <StatusBadge kind="booking" status={u.status} />
            <div className="cp-row-actions"><a className="cp-link" href={`#/tracking/${u.id}`}>Track</a><a className="cp-link" href={`#/bookings/${u.id}`}>Details</a></div>
          </li>)}</ul>}
      </section>
      <section className="cp-panel" aria-labelledby="cp-activity">
        <div className="cp-panel-head"><h3 id="cp-activity">Recent activity</h3><a className="cp-link" href="#/notifications">Notifications</a></div>
        {act.loading && !act.data ? <Loading /> : act.error ? <ErrorBox message={act.error} onRetry={act.reload} />
          : !act.data?.activity.length ? <Empty title="No activity yet">Updates on your bookings, invoices and support requests appear here.</Empty>
          : <ul className="cp-list cp-activity">{act.data.activity.slice(0, 8).map((a, i) => <li key={`${a.ref_id}-${a.at}-${i}`}>
            <div className="cp-list-main"><b>{a.title}</b><small>{a.reference} · {dateTime(a.at)}</small></div>
            <a className="cp-link" href={`#/${a.section}${['bookings', 'tracking'].includes(a.section) || a.section === 'quotes' || a.section === 'support' ? `/${a.ref_id}` : a.kind === 'invoice' ? `/invoice.${a.ref_id}` : a.kind === 'payment' ? `/payment.${a.ref_id}` : ''}`}>View</a>
          </li>)}</ul>}
      </section>
    </div>
  </div>;
}
