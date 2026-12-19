// Track Services: only stages that were actually recorded (booking, service order, laundry or
// cleaning job and collection/delivery legs). No simulated progress, ETA or live location.
import { useState } from 'react';
import type { Booking, Leg, Milestone, SectionProps, Tracking } from './lib';
import { dateTime, fulfilmentLabel, parseId, titleCase } from './lib';
import { Empty, ErrorBox, Loading, PageHead, StatusBadge, Timeline, useResource } from './ui';

type TrackResponse = { booking: { id: string; booking_number: string; status: string; service_name: string; service_family: string; fulfilment_mode: string; order_number: string | null; order_status: string | null }; timeline: Milestone[]; fulfilment: Leg[]; tracking: Tracking };

export function TrackingSection(props: SectionProps) {
  const { key } = parseId(props.id);
  return key ? <TrackOne bookingId={key} /> : <TrackList />;
}

function TrackList() {
  const [scope, setScope] = useState<'active' | 'all'>('active');
  const list = useResource<{ bookings: Booking[] }>(`/api/customer/bookings?status=${scope}&page_size=50`);
  return <div className="cp-section">
    <PageHead kicker="Service progress" title="Track Services" intro="Choose a booking to see every stage our team has recorded." />
    <div className="cp-toolbar" role="group" aria-label="Which bookings to show">
      <button type="button" className={`cp-chip ${scope === 'active' ? 'is-on' : ''}`} aria-pressed={scope === 'active'} onClick={() => setScope('active')}>Active</button>
      <button type="button" className={`cp-chip ${scope === 'all' ? 'is-on' : ''}`} aria-pressed={scope === 'all'} onClick={() => setScope('all')}>All</button>
    </div>
    {list.loading && !list.data ? <Loading /> : list.error ? <ErrorBox message={list.error} onRetry={list.reload} />
      : !list.data?.bookings.length ? <Empty title={scope === 'active' ? 'Nothing in progress' : 'No bookings yet'}>{scope === 'active' ? 'Active bookings appear here while we work on them.' : 'Book a service to start tracking it.'}</Empty>
      : <ul className="cp-cards">{list.data.bookings.map(b => <li key={b.id}><a className="cp-card-link" href={`#/tracking/${b.id}`}>
        <span className="cp-kicker">{b.booking_number}</span><b>{b.service_name}</b>
        <small>{titleCase(b.service_family)} · {fulfilmentLabel(b.fulfilment_mode)} · {dateTime(b.requested_start)}</small>
        <StatusBadge kind="booking" status={b.status} /></a></li>)}</ul>}
  </div>;
}

function TrackOne({ bookingId }: { bookingId: string }) {
  const t = useResource<TrackResponse>(`/api/customer/bookings/${bookingId}/tracking`);
  if (t.loading && !t.data) return <Loading label="Loading progress…" />;
  if (t.error || !t.data) return <div className="cp-section"><a className="cp-back" href="#/tracking">← All services</a><ErrorBox message={t.error || 'Booking not found.'} onRetry={t.reload} /></div>;
  const { booking: b, tracking: tr, fulfilment } = t.data;
  return <div className="cp-section">
    <a className="cp-back" href="#/tracking">← All services</a>
    <PageHead kicker={b.booking_number} title={b.service_name} intro={`${titleCase(b.service_family)} · ${fulfilmentLabel(b.fulfilment_mode)}${b.order_number ? ` · Order ${b.order_number}` : ''}`}
      actions={<><StatusBadge kind="booking" status={b.status} /><button type="button" className="mgt-btn mgt-btn-ghost cp-btn-sm" onClick={t.reload} disabled={t.loading}>{t.loading ? 'Refreshing…' : 'Refresh'}</button></>} />
    <div className="cp-track-hero" aria-live="polite">
      <div><span className="cp-kicker">Current stage</span><b>{tr.current.label}</b><small>Updated {dateTime(tr.current.at)}</small></div>
      {tr.next_step && <div><span className="cp-kicker">What happens next</span><b>{tr.next_step}</b></div>}
    </div>
    <div className="cp-two">
      <section className="cp-panel" aria-labelledby="cp-tr-history"><h3 id="cp-tr-history">Progress history</h3><Timeline items={tr.milestones} /></section>
      <div className="cp-stack">
        {tr.scheduled.length > 0 && <section className="cp-panel" aria-labelledby="cp-tr-sched"><h3 id="cp-tr-sched">Scheduled</h3>
          <ul className="cp-list cp-compact">{tr.scheduled.map((s, i) => <li key={i}><div className="cp-list-main"><b>{s.label}</b><small>{dateTime(s.start)}{s.end ? ` – ${dateTime(s.end).split(', ').pop()}` : ''}</small></div></li>)}</ul></section>}
        {fulfilment.length > 0 && <section className="cp-panel" aria-labelledby="cp-tr-legs"><h3 id="cp-tr-legs">{b.service_family === 'cleaning' ? 'Team visits' : 'Collection and delivery'}</h3>
          <ul className="cp-list cp-compact">{fulfilment.map((l, i) => <li key={i}><div className="cp-list-main"><b>{l.label}</b><small>{l.completed_at ? `Completed ${dateTime(l.completed_at)}` : l.scheduled_start ? `Scheduled ${dateTime(l.scheduled_start)}` : 'Not yet scheduled'}</small></div><StatusBadge status={l.status} /></li>)}</ul></section>}
        {tr.intake && <section className="cp-panel" aria-labelledby="cp-tr-intake"><h3 id="cp-tr-intake">Laundry received</h3>
          {tr.intake.recorded ? <dl className="cp-dl"><div><dt>Measured weight</dt><dd>{tr.intake.measured_weight_kg ? `${Number(tr.intake.measured_weight_kg).toLocaleString('en-KE')} kg` : 'Not weighed'}</dd></div><div><dt>Items counted</dt><dd>{tr.intake.item_count || 'Not counted'}</dd></div></dl>
            : <p className="cp-muted">Your items have not been weighed or counted yet.</p>}</section>}
        <section className="cp-panel cp-note-panel"><p>{tr.eta_note}</p>{!tr.live_location && <p className="cp-muted">Live location of our team is not available.</p>}
          <a className="cp-link" href={`#/bookings/${b.id}`}>Booking details</a> · <a className="cp-link" href={`#/support/new?booking=${b.id}`}>Ask about this service</a></section>
      </div>
    </div>
  </div>;
}
