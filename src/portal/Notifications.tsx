// Notifications: in-app notifications recorded by the server for real events only.
import { useState } from 'react';
import type { Notification, SectionProps } from './lib';
import { dateTime, notificationText, post } from './lib';
import { Empty, ErrorBox, Feedback, Loading, PageHead, Pager, useAction, useResource } from './ui';

const PAGE_SIZE = 20;
function linkFor(n: Notification): string | null {
  const p = n.payload || {};
  if (p.ticket_id) return `#/support/${p.ticket_id}`;
  if (p.invoice_id) return `#/payments/invoice.${p.invoice_id}`;
  if (p.quote_id) return `#/quotes/${p.quote_id}`;
  if (p.booking_id) return /^(laundry|cleaning|order|fulfilment)_/.test(n.template_code) ? `#/tracking/${p.booking_id}` : `#/bookings/${p.booking_id}`;
  return null;
}
function detail(n: Notification) {
  const p = n.payload || {};
  return [p.booking_number, p.quote_number, p.invoice_number, p.ticket_number].filter(Boolean).map(String).join(' · ');
}

export function NotificationsSection({ onChanged }: SectionProps) {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const list = useResource<{ notifications: Notification[]; unread_count: number }>(`/api/customer/notifications?unread=${unreadOnly}&page=${page}&page_size=${PAGE_SIZE}`);
  const action = useAction();
  const markRead = (n: Notification) => action.run(async () => { await post(`/api/customer/notifications/${n.id}/read`); list.reload(); onChanged(); });
  const readAll = () => action.run(async () => { await post('/api/customer/notifications/read-all'); list.reload(); onChanged(); }, 'All notifications marked as read.');
  const open = (n: Notification) => { if (!n.read_at) post(`/api/customer/notifications/${n.id}/read`).then(onChanged).catch(() => undefined); };
  const unread = list.data?.unread_count || 0;
  const items = list.data?.notifications || [];
  return <div className="cp-section">
    <PageHead kicker="Updates" title="Notifications" intro="Updates about your bookings, quotations, payments and support requests."
      actions={unread > 0 ? <button type="button" className="mgt-btn mgt-btn-outline" disabled={action.busy} onClick={readAll}>Mark all as read</button> : undefined} />
    <Feedback error={action.error} notice={action.notice} onClear={() => action.setNotice('')} />
    <div className="cp-toolbar" role="group" aria-label="Filter notifications">
      <button type="button" className={`cp-chip ${!unreadOnly ? 'is-on' : ''}`} aria-pressed={!unreadOnly} onClick={() => { setUnreadOnly(false); setPage(1); }}>All</button>
      <button type="button" className={`cp-chip ${unreadOnly ? 'is-on' : ''}`} aria-pressed={unreadOnly} onClick={() => { setUnreadOnly(true); setPage(1); }}>Unread ({unread})</button>
    </div>
    {list.loading && !list.data ? <Loading /> : list.error ? <ErrorBox message={list.error} onRetry={list.reload} />
      : !items.length ? <Empty title={unreadOnly ? 'You are all caught up' : 'No notifications yet'}>We will let you know here when something changes.</Empty>
      : <ul className="cp-list cp-notes">{items.map(n => { const href = linkFor(n); return <li key={n.id} className={n.read_at ? '' : 'is-unread'}>
        <span className="cp-unread-dot" aria-hidden="true" />
        <div className="cp-list-main"><b>{notificationText(n.template_code)}{!n.read_at && <span className="cp-sr"> (unread)</span>}</b><small>{[detail(n), dateTime(n.created_at)].filter(Boolean).join(' · ')}</small></div>
        <div className="cp-row-actions">{href && <a className="cp-link" href={href} onClick={() => open(n)}>View</a>}
          {!n.read_at && <button type="button" className="cp-link" disabled={action.busy} onClick={() => markRead(n)}>Mark read</button>}</div></li>; })}</ul>}
    {!unreadOnly && <Pager page={page} pageSize={PAGE_SIZE} total={items.length < PAGE_SIZE ? (page - 1) * PAGE_SIZE + items.length : page * PAGE_SIZE + 1} onPage={setPage} />}
    <p className="cp-muted cp-note">Notifications are shown here in the portal. Email, SMS and WhatsApp delivery is not switched on yet.</p>
  </div>;
}
