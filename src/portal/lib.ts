// Phase 6 customer portal: shared types, formatting and status presentation.
// Nothing here decides what a customer may do. Every action is re-checked by the API and by
// PostgreSQL row-level security; the portal only shows what the server returned.
import { apiRequest } from '../lib/http';

export const api = apiRequest;
export const post = <T,>(path: string, body: unknown = {}) => apiRequest<T>(path, { method: 'POST', body: JSON.stringify(body) });
export const put = <T,>(path: string, body: unknown) => apiRequest<T>(path, { method: 'PUT', body: JSON.stringify(body) });
export const patch = <T,>(path: string, body: unknown) => apiRequest<T>(path, { method: 'PATCH', body: JSON.stringify(body) });

export type Section = 'overview' | 'bookings' | 'tracking' | 'quotes' | 'payments' | 'addresses' | 'support' | 'notifications' | 'account';
export type Go = (section: Section, id?: string) => void;
export type Actions = { cancel: { allowed: boolean; route: string; reason: string }; modify: { allowed: boolean; fields: string[] }; reschedule: { allowed: boolean } };
export type Booking = { id: string; booking_number: string; status: string; fulfilment_mode: string; requested_start: string | null; requested_end: string | null; currency: string; estimated_total: string | null; created_at: string; service_name: string; service_family: string; service_category?: string | null; branch_name: string | null; address_label: string | null; order_number?: string | null; order_status?: string | null; approved_total?: string | null; quote_status?: string | null };
export type Milestone = { to_status: string; display_status: string; created_at: string; source: string; kind: string };
export type Tracking = { current: { label: string; at: string }; milestones: Milestone[]; scheduled: { label: string; start: string; end: string | null }[]; intake: { measured_weight_kg: string | null; item_count: number; recorded: boolean } | null; next_step: string | null; eta: null; eta_note: string; live_location: boolean };
export type Leg = { leg_type: string; status: string; label: string; scheduled_start: string | null; scheduled_end: string | null; completed_at: string | null };
export type BookingDetail = { booking: Record<string, any>; timeline: Milestone[]; fulfilment: Leg[]; tracking: Tracking; actions: Actions; review: { rating: number; comments: string } | null; documents: { booking_confirmation: string; quote: string | null } };
export type Quote = { id: string; quote_number: string; status: string; current_revision: number; subtotal: string; fees: string; tax: string; total: string; currency: string; requested_fulfilment_mode: string; service_name: string; service_family: string; valid_until?: string | null; service_id?: string; branch_id?: string | null; address_id?: string | null; request_scope?: Record<string, unknown> };
export type Address = { id: string; label: string; address: Record<string, string>; zone_id: string | null; zone_name?: string | null; access_instructions: string; is_default: boolean; used_by_records?: boolean };
export type Invoice = { id: string; invoice_number: string; currency: string; subtotal: string; fees: string; tax: string; total: string; status: string; issued_at: string; due_at: string | null; order_number: string; booking_id?: string; booking_number: string; service_name?: string; amount_paid: string; outstanding_balance: string; overdue?: boolean };
export type Payment = { id: string; provider: string; provider_reference: string | null; amount: string; currency: string; status: string; received_at: string | null; created_at: string; invoice_id: string | null; invoice_number: string | null; order_number: string };
export type Refund = { id: string; payment_id?: string; amount: string; reason?: string; status: string; created_at: string; currency?: string; invoice_number?: string | null; provider_reference?: string | null };
export type Ticket = { id: string; ticket_number: string; category: string; subject: string; status: string; booking_id: string | null; booking_number?: string | null; request_type: string; complaint_id: string | null; created_at: string; updated_at: string; message_count: number; last_author?: string | null };
export type Complaint = { id: string; request_kind: string; category: string; status: string; description: string; requested_resolution: string; resolution: string; booking_number: string; ticket_id: string | null; rework_status: string | null; created_at: string };
export type Notification = { id: string; template_code: string; payload: Record<string, unknown>; status: string; created_at: string; read_at: string | null };
export type Overview = { active_bookings: number; pending_quotes: number; quotes_awaiting_decision: number; completed_services: number; services_in_progress: number; upcoming_services: number; unread_notifications: number; open_support_requests: number; outstanding_invoices: number; outstanding_balances: { currency: string; amount: string }[] };
export type Upcoming = { id: string; booking_number: string; status: string; fulfilment_mode: string; requested_start: string; requested_end: string | null; service_name: string; service_family: string; location: string | null; actions: Actions };
export type Activity = { kind: string; at: string; status: string; reference: string; ref_id: string; title: string; section: Section };
export type Zone = { id: string; name: string };

export const titleCase = (v: string) => String(v || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
export const money = (currency: string, value: string | number | null | undefined) => value == null ? 'To be confirmed' : `${currency} ${Number(value).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const dateTime = (v?: string | null) => v ? new Date(v).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi', dateStyle: 'medium', timeStyle: 'short' }) : 'Not scheduled';
export const dateOnly = (v?: string | null) => v ? new Date(v).toLocaleDateString('en-KE', { timeZone: 'Africa/Nairobi', dateStyle: 'medium' }) : '—';
export const fulfilmentLabel = (m: string) => ({ collection_delivery: 'Collection & delivery', branch_dropoff: 'Branch drop-off', onsite: 'At your premises' } as Record<string, string>)[m] || titleCase(m);

type Tone = 'good' | 'bad' | 'wait' | 'info' | 'neutral';
// Customer wording for the canonical booking lifecycle (bookings.status CHECK constraint).
export const BOOKING_STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'neutral' }, requested: { label: 'Awaiting confirmation', tone: 'wait' }, assessment: { label: 'Being assessed', tone: 'wait' },
  quote_issued: { label: 'Quote issued', tone: 'info' }, awaiting_approval: { label: 'Awaiting your approval', tone: 'info' }, confirmed: { label: 'Confirmed', tone: 'good' },
  in_service: { label: 'In progress', tone: 'info' }, fulfilled: { label: 'Service delivered', tone: 'good' }, closed: { label: 'Completed', tone: 'good' },
  declined: { label: 'Declined', tone: 'bad' }, cancelled: { label: 'Cancelled', tone: 'bad' }, no_show: { label: 'Missed appointment', tone: 'bad' },
};
const GENERIC: Record<string, Tone> = {
  paid: 'good', succeeded: 'good', completed: 'good', resolved: 'good', approved: 'good', delivered: 'good',
  issued: 'wait', part_paid: 'wait', pending: 'wait', authorized: 'wait', open: 'wait', awaiting_customer: 'info', in_progress: 'info', assigned: 'info', investigating: 'info', processing: 'wait', requested: 'wait', awaiting_approval: 'info', draft: 'neutral',
  failed: 'bad', void: 'neutral', reversed: 'bad', refunded: 'neutral', rejected: 'bad', declined: 'bad', closed: 'neutral', cancelled: 'bad', reopened: 'wait',
};
const GENERIC_LABEL: Record<string, string> = { part_paid: 'Part paid', awaiting_customer: 'Awaiting your reply', awaiting_approval: 'Awaiting your decision', succeeded: 'Successful', void: 'Voided', issued: 'Unpaid', requested: 'Requested' };
export function statusView(kind: 'booking' | 'generic', status: string): { label: string; tone: Tone } {
  if (kind === 'booking' && BOOKING_STATUS[status]) return BOOKING_STATUS[status];
  return { label: GENERIC_LABEL[status] || titleCase(status), tone: GENERIC[status] || 'neutral' };
}

export const NOTIFICATION_TEXT: Record<string, string> = {
  booking_received: 'We received your booking', booking_confirmed: 'Your booking is confirmed', booking_cancelled: 'Your booking was cancelled', booking_rescheduled: 'Your booking was rescheduled', booking_updated: 'Your booking details were updated',
  quote_requested: 'Quotation request received', quote_ready: 'A quotation is ready for your decision', quote_approved: 'You approved a quotation', quote_declined: 'You declined a quotation', quote_requested_change: 'You asked for quotation changes',
  invoice_issued: 'A new invoice was issued', payment_succeeded: 'Payment received', payment_failed: 'A payment failed', payment_reversed: 'A payment was reversed',
  support_response: 'Support replied to your request', support_status_updated: 'Your support request status changed', complaint_status_changed: 'Your complaint was updated',
  laundry_awaiting_approval: 'Your laundry needs your approval', laundry_washing: 'Your laundry is being processed', laundry_ready: 'Your laundry is ready', laundry_released: 'Your laundry was handed over',
  cleaning_assigned: 'A cleaning team has been assigned', cleaning_in_progress: 'Cleaning has started', cleaning_completed: 'Your cleaning service is complete',
  order_scheduled: 'Your service has been scheduled', order_in_progress: 'Your service is in progress', order_quality_check: 'Your service is in quality control', order_ready: 'Your service is ready', order_completed: 'Your service is complete', order_on_hold: 'Your service is temporarily on hold', order_cancelled: 'Your service was cancelled', order_rework: 'Additional work is under way',
  fulfilment_scheduled: 'Collection or delivery scheduled', fulfilment_en_route: 'Our team is on the way', fulfilment_completed: 'Collection or delivery completed', fulfilment_assigned: 'A team member was assigned to your collection or delivery',
};
export const notificationText = (code: string) => NOTIFICATION_TEXT[code] || titleCase(code.replace(/^(order|fulfilment)_/, ''));

export const SUPPORT_CATEGORIES: { value: string; label: string }[] = [
  { value: 'booking', label: 'Booking assistance' }, { value: 'fulfilment', label: 'Collection and delivery' }, { value: 'laundry_service', label: 'Laundry service issue' },
  { value: 'cleaning_service', label: 'Cleaning service issue' }, { value: 'payment_invoice', label: 'Payment and invoice' }, { value: 'refund', label: 'Refund question' }, { value: 'quotation', label: 'Quotation' },
  { value: 'rescheduling', label: 'Rescheduling' }, { value: 'cancellation', label: 'Cancellation' }, { value: 'account_access', label: 'Account access' }, { value: 'general', label: 'General enquiry' },
];
export const COMPLAINT_CATEGORIES: Record<'complaint' | 'rework_request', { value: string; label: string; family?: 'laundry' | 'cleaning' }[]> = {
  complaint: [{ value: 'service_quality', label: 'Service quality' }, { value: 'damage', label: 'Damaged item or property' }, { value: 'missing_item', label: 'Missing item' }, { value: 'timeliness', label: 'Late or missed appointment' }, { value: 'staff_conduct', label: 'Staff conduct' }, { value: 'billing', label: 'Billing' }, { value: 'other', label: 'Something else' }],
  rework_request: [{ value: 'laundry_quality', label: 'Laundry quality issue', family: 'laundry' }, { value: 'missing_or_damaged_item', label: 'Missing or damaged item', family: 'laundry' }, { value: 'cleaning_quality', label: 'Cleaning quality issue', family: 'cleaning' }, { value: 'incomplete_service', label: 'Incomplete service' }],
};

export function errorText(e: unknown) { return e instanceof Error ? e.message : 'Something went wrong. Please try again.'; }

export type SectionProps = { go: Go; id: string; onChanged: () => void };
/** Splits a section id like "new?booking=<uuid>" into the id and its query values. */
export function parseId(id: string): { key: string; params: URLSearchParams } {
  const [key, query = ''] = id.split('?');
  return { key, params: new URLSearchParams(query) };
}
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const addressLine = (a: Record<string, string> | null | undefined) =>
  a ? [a.building, a.floor_unit, a.line1, a.street, a.area, a.city, a.county].filter(Boolean).join(', ') : '';
