// Phase 6 customer portal shell: desktop sidebar, mobile drawer and hash routing (#/section/id).
// The shell only arranges sections. Every record and every permitted action comes from the API,
// which derives the customer from the session and is backed by PostgreSQL row-level security.
import { useCallback, useEffect, useRef, useState } from 'react';
import './portal/portal.css';
import { apiRequest } from './lib/http';
import type { Go, Overview as OverviewData, Quote, Section } from './portal/lib';
import { OverviewSection } from './portal/Overview';
import { BookingsSection } from './portal/Bookings';
import { TrackingSection } from './portal/Tracking';
import { QuotesSection } from './portal/Quotes';
import { PaymentsSection } from './portal/Payments';
import { AddressesSection } from './portal/Addresses';
import { SupportSection } from './portal/Support';
import { NotificationsSection } from './portal/Notifications';
import { AccountSection } from './portal/Account';

type Props = { onLogout: () => void; onRequestService: () => void; onRequestQuote: () => void; onBookApprovedQuote: (quote: Quote) => void; refreshVersion: number };

const NAV: { id: Section; label: string; icon: string }[] = [
  { id: 'overview', label: 'Overview', icon: '⌂' }, { id: 'bookings', label: 'My Bookings', icon: '▦' }, { id: 'tracking', label: 'Track Services', icon: '➜' },
  { id: 'quotes', label: 'Quotations', icon: '▤' }, { id: 'payments', label: 'Invoices & Payments', icon: '◈' }, { id: 'addresses', label: 'Addresses', icon: '⌖' },
  { id: 'support', label: 'Support Centre', icon: '?' }, { id: 'notifications', label: 'Notifications', icon: '◉' }, { id: 'account', label: 'My Account', icon: '◎' },
];
const SECTIONS = new Set<string>(NAV.map(n => n.id));

function readHash(): { section: Section; id: string } {
  const [, section = '', ...rest] = window.location.hash.replace(/^#/, '').split('/');
  return SECTIONS.has(section) ? { section: section as Section, id: decodeURIComponent(rest.join('/')) } : { section: 'overview', id: '' };
}

export default function CustomerPortal({ onLogout, onRequestService, onRequestQuote, onBookApprovedQuote, refreshVersion }: Props) {
  const [route, setRoute] = useState(readHash);
  const [drawer, setDrawer] = useState(false);
  const [counts, setCounts] = useState<OverviewData | null>(null);
  const [name, setName] = useState('');
  const menuButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLDivElement>(null);

  const refreshCounts = useCallback(() => {
    apiRequest<{ overview: OverviewData; customer: { preferred_name: string } }>('/api/customer/overview')
      .then(d => { setCounts(d.overview); setName(d.customer?.preferred_name || ''); }).catch(() => undefined);
  }, []);
  useEffect(() => { refreshCounts(); }, [refreshCounts, refreshVersion]);

  useEffect(() => {
    const onHash = () => { setRoute(readHash()); setDrawer(false); heading.current?.focus(); window.scrollTo({ top: 0 }); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setDrawer(false); menuButton.current?.focus(); } };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('cp-no-scroll');
    return () => { document.removeEventListener('keydown', onKey); document.body.classList.remove('cp-no-scroll'); };
  }, [drawer]);

  const go: Go = useCallback((section, id) => {
    const next = `#/${section}${id ? `/${id}` : ''}`;
    if (window.location.hash === next) { setRoute(readHash()); setDrawer(false); return; }
    window.location.hash = next;
  }, []);

  const badge = (id: Section) => id === 'notifications' ? counts?.unread_notifications : id === 'quotes' ? counts?.quotes_awaiting_decision : id === 'payments' ? counts?.outstanding_invoices : 0;
  const nav = (where: string) => <nav className="cp-nav" aria-label={`Customer portal ${where}`}>
    <ul>{NAV.map(n => { const count = badge(n.id) || 0; return <li key={n.id}>
      <a href={`#/${n.id}`} aria-current={route.section === n.id ? 'page' : undefined} onClick={() => setDrawer(false)}>
        <span className="cp-nav-icon" aria-hidden="true">{n.icon}</span><span>{n.label}</span>
        {count > 0 && <span className="cp-count" aria-label={`${count} ${n.id === 'notifications' ? 'unread' : n.id === 'quotes' ? 'awaiting your decision' : 'outstanding'}`}>{count}</span>}
      </a></li>; })}
      <li><button type="button" className="cp-signout" onClick={onLogout}><span className="cp-nav-icon" aria-hidden="true">⇥</span><span>Sign Out</span></button></li>
    </ul></nav>;

  const common = { go, id: route.id, onChanged: refreshCounts };
  const current = NAV.find(n => n.id === route.section)!;
  return <div className="cp-shell">
    <aside className="cp-sidebar">
      <div className="cp-sidebar-head"><p className="cp-kicker">Customer portal</p><b>{name ? `Hello, ${name}` : 'My MGT account'}</b></div>
      {nav('navigation')}
      <div className="cp-sidebar-cta"><button type="button" className="mgt-btn mgt-btn-primary" onClick={onRequestService}>Book a service</button></div>
    </aside>

    <div className="cp-mobilebar">
      <button type="button" ref={menuButton} className="cp-menu-btn" aria-expanded={drawer} aria-controls="cp-drawer" onClick={() => setDrawer(true)}>
        <span aria-hidden="true">☰</span> Menu</button>
      <b>{current.label}</b>
      {(counts?.unread_notifications || 0) > 0 && <a className="cp-mobile-bell" href="#/notifications" aria-label={`${counts?.unread_notifications} unread notifications`}>◉ {counts?.unread_notifications}</a>}
    </div>
    {drawer && <div className="cp-drawer-backdrop" onClick={() => setDrawer(false)} />}
    <div id="cp-drawer" className={`cp-drawer ${drawer ? 'is-open' : ''}`} role="dialog" aria-modal="true" aria-label="Customer portal menu" hidden={!drawer}>
      <div className="cp-drawer-head"><b>{name ? `Hello, ${name}` : 'My MGT account'}</b>
        <button type="button" className="cp-icon-btn" aria-label="Close menu" onClick={() => { setDrawer(false); menuButton.current?.focus(); }}>×</button></div>
      {nav('menu')}
      <div className="cp-sidebar-cta"><button type="button" className="mgt-btn mgt-btn-primary" onClick={() => { setDrawer(false); onRequestService(); }}>Book a service</button></div>
    </div>

    <div className="cp-main" ref={heading} tabIndex={-1} aria-label={current.label}>
      {route.section === 'overview' && <OverviewSection {...common} counts={counts} onRequestService={onRequestService} onRequestQuote={onRequestQuote} />}
      {route.section === 'bookings' && <BookingsSection {...common} onRequestService={onRequestService} />}
      {route.section === 'tracking' && <TrackingSection {...common} />}
      {route.section === 'quotes' && <QuotesSection {...common} onRequestQuote={onRequestQuote} onBookApprovedQuote={onBookApprovedQuote} />}
      {route.section === 'payments' && <PaymentsSection {...common} />}
      {route.section === 'addresses' && <AddressesSection {...common} />}
      {route.section === 'support' && <SupportSection {...common} />}
      {route.section === 'notifications' && <NotificationsSection {...common} />}
      {route.section === 'account' && <AccountSection {...common} onLogout={onLogout} />}
    </div>
  </div>;
}
