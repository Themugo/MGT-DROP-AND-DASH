const supportTransitions = Object.freeze({
  open: ['assigned', 'in_progress', 'awaiting_customer', 'closed'],
  assigned: ['in_progress', 'awaiting_customer', 'resolved', 'closed'],
  in_progress: ['awaiting_customer', 'resolved', 'closed', 'assigned'],
  awaiting_customer: ['in_progress', 'resolved', 'closed'],
  resolved: ['open', 'closed'],
  closed: [],
});

const trackingLabels = Object.freeze({
  draft: 'Draft request', requested: 'Request received', assessment: 'Assessment in progress',
  quote_issued: 'Quotation issued', awaiting_approval: 'Awaiting your approval', confirmed: 'Booking confirmed',
  in_service: 'Service started', fulfilled: 'Service fulfilled', closed: 'Completed', declined: 'Request declined',
  cancelled: 'Cancelled', no_show: 'Missed appointment', accepted: 'Service accepted', scheduled: 'Scheduled',
  in_progress: 'Work in progress', quality_check: 'Quality check', ready: 'Ready for fulfilment', completed: 'Completed',
  on_hold: 'Temporarily on hold', rework: 'Additional work in progress',
});

const notificationKeys = new Set([
  'booking_id', 'booking_number', 'order_id', 'order_number', 'invoice_id', 'invoice_number', 'quote_id', 'quote_number', 'ticket_id', 'ticket_number', 'payment_id', 'subject', 'status',
  'amount', 'currency', 'starts_at', 'leg_type', 'service_name',
]);

export function isSupportTransitionAllowed(from, to) {
  return from === to || (supportTransitions[from] || []).includes(to);
}

export function customerTrackingLabel(status) {
  return trackingLabels[status] || 'Service update';
}

export function customerNotificationPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return {};
  return Object.fromEntries(Object.entries(payload).filter(([key, value]) => notificationKeys.has(key) && value !== null && ['string', 'number', 'boolean'].includes(typeof value)));
}

// ============================================================================ Phase 6 (2026-12-19)
// Pure, testable customer-portal rules. The API applies them to rows it has already scoped to the
// signed-in customer; PostgreSQL RLS and triggers enforce ownership and status rules underneath.

export const CANONICAL_BOOKING_STATUSES = Object.freeze(['draft', 'requested', 'assessment', 'quote_issued', 'awaiting_approval', 'confirmed', 'in_service', 'fulfilled', 'closed', 'declined', 'cancelled', 'no_show']);
export const ACTIVE_BOOKING_STATUSES = Object.freeze(['draft', 'requested', 'assessment', 'quote_issued', 'awaiting_approval', 'confirmed', 'in_service']);
const CANCELLABLE = ['draft', 'requested', 'assessment', 'quote_issued', 'awaiting_approval', 'confirmed'];
const MODIFIABLE = ['draft', 'requested', 'assessment', 'quote_issued', 'awaiting_approval', 'confirmed'];

/**
 * What the customer may do with a booking right now. Decided only from server-side records.
 * booking: { status, fulfilment_mode, requested_start, capacity_reserved, quote_id }
 * order:   { status } | null      succeededPayments: number of succeeded payments on the order
 */
export function bookingCapabilities({ booking, order = null, succeededPayments = 0, now = new Date() }) {
  const started = booking.status === 'confirmed' && booking.requested_start && new Date(booking.requested_start) <= now;
  const orderLocked = order && order.status !== 'accepted';
  let cancel = { allowed: false, route: 'none', reason: '' };
  if (!CANCELLABLE.includes(booking.status)) cancel.reason = 'This booking is no longer at a stage where it can be cancelled.';
  else if (started) cancel = { allowed: false, route: 'support', reason: 'The appointment time has started or passed. Contact support for help.' };
  else if (orderLocked) cancel = { allowed: false, route: 'support', reason: 'Work on this booking has been scheduled or started. Contact support to discuss cancellation.' };
  else if (succeededPayments > 0) cancel = { allowed: false, route: 'support', reason: 'A payment has been recorded for this booking. Contact support so the finance team can assess any refund.' };
  else cancel = { allowed: true, route: 'portal', reason: '' };

  const fields = [];
  if (MODIFIABLE.includes(booking.status) && !started && !orderLocked) {
    fields.push('customer_notes');
    if (['collection_delivery', 'onsite'].includes(booking.fulfilment_mode) && !booking.quote_id && booking.status !== 'confirmed') fields.push('address_id');
  }
  const reschedule = booking.status === 'confirmed' && booking.capacity_reserved === true && !started && !orderLocked;
  return { cancel, modify: { allowed: fields.length > 0, fields }, reschedule: { allowed: reschedule } };
}

// Customer-facing wording for operational stages. Unknown internal codes fall back to a neutral label.
const laundryStageLabels = Object.freeze({
  intake: 'Items received for processing', inspection: 'Intake inspection', awaiting_approval: 'Awaiting your approval',
  sorting: 'Sorting and preparation', washing: 'Washing', treatment: 'Stain or special treatment', drying: 'Drying',
  finishing: 'Ironing and finishing', quality_check: 'Quality control', rework: 'Additional work after quality control',
  packaging: 'Packaging', ready: 'Ready for collection or delivery', released: 'Handed over', closed: 'Completed', on_hold: 'Temporarily on hold',
});
const cleaningStageLabels = Object.freeze({
  assessment: 'Assessment', quoted: 'Quotation prepared', awaiting_approval: 'Awaiting your approval', scheduled: 'Visit scheduled',
  assigned: 'Cleaning team assigned', in_progress: 'Cleaning in progress', quality_check: 'Quality inspection',
  rework: 'Additional cleaning work', completed: 'Service completed', closed: 'Closed', on_hold: 'Temporarily on hold',
});
const legNouns = Object.freeze({ collection: 'Collection', delivery: 'Delivery', branch_dropoff: 'Branch drop-off', branch_pickup: 'Branch pick-up', onsite_arrival: 'Team visit', onsite_departure: 'Team departure' });
const legStatusLabels = Object.freeze({
  requested: n => `${n} requested`, scheduled: n => `${n} scheduled`, assigned: n => `${n}: team member assigned`, rescheduled: n => `${n} rescheduled`,
  cancelled: n => `${n} cancelled`, failed: n => `${n} attempt unsuccessful`, arrived: n => `${n}: arrived`, handed_over: n => `${n}: handed over`, completed: n => `${n} completed`,
});

export function progressLabel({ source, to_status, leg_type }) {
  if (source === 'laundry_job') return laundryStageLabels[to_status] || 'Service update';
  if (source === 'cleaning_job') return cleaningStageLabels[to_status] || 'Service update';
  if (source === 'fulfilment_leg') {
    if (to_status === 'en_route') return leg_type === 'delivery' ? 'Out for delivery' : leg_type === 'collection' ? 'Driver on the way to collect' : leg_type === 'onsite_arrival' ? 'Team dispatched' : `${legNouns[leg_type] || 'Fulfilment'} on the way`;
    if (leg_type === 'delivery' && ['handed_over', 'completed'].includes(to_status)) return to_status === 'completed' ? 'Delivered' : 'Delivered: handed over';
    if (leg_type === 'collection' && to_status === 'handed_over') return 'Items collected';
    if (leg_type === 'onsite_arrival' && to_status === 'arrived') return 'Team arrived';
    const fn = legStatusLabels[to_status];
    return fn ? fn(legNouns[leg_type] || 'Fulfilment') : 'Fulfilment update';
  }
  return customerTrackingLabel(to_status);
}

// Canonical forward path used only to name the "next expected step". It never implies a time.
const laundryPath = ['intake', 'inspection', 'sorting', 'washing', 'drying', 'finishing', 'quality_check', 'packaging', 'ready', 'released', 'closed'];
const cleaningPath = ['assessment', 'scheduled', 'assigned', 'in_progress', 'quality_check', 'completed', 'closed'];
export function nextExpectedStep(family, currentJobStatus) {
  const path = family === 'laundry' ? laundryPath : cleaningPath;
  const labels = family === 'laundry' ? laundryStageLabels : cleaningStageLabels;
  const i = path.indexOf(currentJobStatus);
  if (i < 0 || i === path.length - 1) return null;
  return labels[path[i + 1]];
}

/** Kenyan address shape. line1/area/city keep the pre-Phase 6 keys so every existing consumer still works. */
export function kenyanAddress(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Address details are required.');
  const text = (key, label, max, required = false) => {
    const v = value[key];
    if (v == null || v === '') { if (required) throw new Error(`${label} is required.`); return undefined; }
    if (typeof v !== 'string' || v.trim().length > max) throw new Error(`${label} must be text no longer than ${max} characters.`);
    const t = v.trim(); if (required && !t) throw new Error(`${label} is required.`); return t || undefined;
  };
  const premises = value.premises_type == null || value.premises_type === '' ? undefined : String(value.premises_type);
  if (premises !== undefined && !['residential', 'commercial'].includes(premises)) throw new Error('Premises type must be residential or commercial.');
  const out = {
    line1: text('line1', 'Building or street address', 180, true),
    area: text('area', 'Estate or neighbourhood', 120, true),
    city: text('city', 'Town', 100, true),
    county: text('county', 'County', 60), street: text('street', 'Street or road', 120), building: text('building', 'Building', 120),
    floor_unit: text('floor_unit', 'Floor or unit', 60), landmark: text('landmark', 'Landmark', 160),
    phone: text('phone', 'Contact phone', 40), premises_type: premises,
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}

/** Business billing details. Only these keys are stored. */
export function billingDetails(value) {
  if (value == null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error('Billing details must be an object.');
  const allowed = { kra_pin: 20, billing_email: 254, billing_phone: 40, billing_address: 300, contact_person: 160, purchase_order_reference: 80 };
  const out = {};
  for (const [key, v] of Object.entries(value)) {
    if (!(key in allowed)) throw new Error(`Unsupported billing field: ${key}.`);
    if (v == null || v === '') continue;
    if (typeof v !== 'string' || v.trim().length > allowed[key]) throw new Error(`${key.replace(/_/g, ' ')} must be text no longer than ${allowed[key]} characters.`);
    out[key] = v.trim();
  }
  if (out.kra_pin && !/^[A-Z]\d{9}[A-Z]$/i.test(out.kra_pin)) throw new Error('KRA PIN must look like A123456789B.');
  if (out.kra_pin) out.kra_pin = out.kra_pin.toUpperCase();
  if (out.billing_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.billing_email)) throw new Error('Enter a valid billing email address.');
  return out;
}

export const SUPPORT_CATEGORIES = Object.freeze(['booking', 'fulfilment', 'laundry_service', 'cleaning_service', 'payment_invoice', 'refund', 'quotation', 'rescheduling', 'cancellation', 'account_access', 'general']);
export const COMPLAINT_CATEGORIES = Object.freeze({
  complaint: ['service_quality', 'staff_conduct', 'timeliness', 'billing', 'damage', 'missing_item', 'other'],
  rework_request: ['laundry_quality', 'missing_or_damaged_item', 'cleaning_quality', 'incomplete_service'],
});

// ---------------------------------------------------------------- printable documents
export const escapeHtml = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (currency, v) => `${escapeHtml(currency)} ${Number(v || 0).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = v => v ? new Date(v).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi', dateStyle: 'medium', timeStyle: 'short' }) : '—';
const shell = (title, body) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title>
<style>body{font-family:Inter,'Segoe UI',Arial,sans-serif;color:#0f2233;margin:0;background:#f5f8fa}main{max-width:760px;margin:24px auto;background:#fff;padding:36px;border-radius:16px;border:1px solid #dfe7ee}
header{display:flex;justify-content:space-between;gap:16px;border-bottom:3px solid #22b8b1;padding-bottom:16px;margin-bottom:20px}h1{margin:0;color:#0d2b45;font-size:24px}.brand{font-weight:800;color:#0d2b45}.brand span{color:#0a6f6c}
table{width:100%;border-collapse:collapse;margin:16px 0}th,td{text-align:left;padding:8px;border-bottom:1px solid #dfe7ee;font-size:14px}td.n,th.n{text-align:right}.tot td{font-weight:800;border-top:2px solid #0d2b45}
dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 16px;font-size:14px}dt{color:#5f7385}dd{margin:0}.note{font-size:12px;color:#5f7385;margin-top:24px}@media print{body{background:#fff}main{border:0;margin:0}}</style></head>
<body><main><header><div class="brand">MGT <span>Drop &amp; Dash</span></div><div><h1>${escapeHtml(title)}</h1></div></header>${body}<p class="note">Generated from MGT records on ${escapeHtml(day(new Date()))} (Nairobi time). Use your browser's print option to save or print.</p></main></body></html>`;

export function invoiceDocument({ invoice, customer, payments }) {
  const paid = payments.filter(p => p.status === 'succeeded').reduce((s, p) => s + Number(p.amount), 0);
  return shell(`Invoice ${invoice.invoice_number}`, `<dl><dt>Invoice number</dt><dd>${escapeHtml(invoice.invoice_number)}</dd><dt>Status</dt><dd>${escapeHtml(invoice.status.replace(/_/g, ' '))}</dd>
<dt>Issued</dt><dd>${escapeHtml(day(invoice.issued_at))}</dd><dt>Due</dt><dd>${escapeHtml(day(invoice.due_at))}</dd><dt>Billed to</dt><dd>${escapeHtml(customer.business_name || customer.display_name)}</dd>
${customer.billing_details?.kra_pin ? `<dt>KRA PIN</dt><dd>${escapeHtml(customer.billing_details.kra_pin)}</dd>` : ''}<dt>Booking</dt><dd>${escapeHtml(invoice.booking_number)}</dd><dt>Service order</dt><dd>${escapeHtml(invoice.order_number)}</dd><dt>Service</dt><dd>${escapeHtml(invoice.service_name)}</dd></dl>
<table><thead><tr><th>Description</th><th class="n">Amount</th></tr></thead><tbody><tr><td>Subtotal</td><td class="n">${money(invoice.currency, invoice.subtotal)}</td></tr><tr><td>Fees</td><td class="n">${money(invoice.currency, invoice.fees)}</td></tr>
<tr><td>Tax</td><td class="n">${money(invoice.currency, invoice.tax)}</td></tr><tr class="tot"><td>Total</td><td class="n">${money(invoice.currency, invoice.total)}</td></tr>
<tr><td>Paid (confirmed payments)</td><td class="n">${money(invoice.currency, paid)}</td></tr><tr class="tot"><td>Outstanding</td><td class="n">${money(invoice.currency, invoice.outstanding_balance)}</td></tr></tbody></table>`);
}

export function receiptDocument({ payment, customer }) {
  return shell(`Payment receipt`, `<dl><dt>Receipt for payment</dt><dd>${escapeHtml(payment.id.slice(0, 8).toUpperCase())}</dd><dt>Received from</dt><dd>${escapeHtml(customer.business_name || customer.display_name)}</dd>
<dt>Amount</dt><dd><b>${money(payment.currency, payment.amount)}</b></dd><dt>Payment status</dt><dd>${escapeHtml(payment.status)}</dd><dt>Received</dt><dd>${escapeHtml(day(payment.received_at))}</dd>
<dt>Method</dt><dd>${escapeHtml(payment.provider)}</dd><dt>Transaction reference</dt><dd>${escapeHtml(payment.provider_reference || '—')}</dd><dt>Invoice</dt><dd>${escapeHtml(payment.invoice_number || '—')}</dd><dt>Service order</dt><dd>${escapeHtml(payment.order_number)}</dd></dl>`);
}

export function quoteDocument({ quote, customer }) {
  return shell(`Quotation ${quote.quote_number}`, `<dl><dt>Quotation</dt><dd>${escapeHtml(quote.quote_number)} (revision ${escapeHtml(quote.current_revision)})</dd><dt>Status</dt><dd>${escapeHtml(quote.status.replace(/_/g, ' '))}</dd>
<dt>Prepared for</dt><dd>${escapeHtml(customer.business_name || customer.display_name)}</dd><dt>Service</dt><dd>${escapeHtml(quote.service_name)}</dd><dt>Valid until</dt><dd>${escapeHtml(day(quote.valid_until))}</dd></dl>
<table><tbody><tr><td>Subtotal</td><td class="n">${money(quote.currency, quote.subtotal)}</td></tr><tr><td>Fees</td><td class="n">${money(quote.currency, quote.fees)}</td></tr><tr><td>Tax</td><td class="n">${money(quote.currency, quote.tax)}</td></tr>
<tr class="tot"><td>Total</td><td class="n">${money(quote.currency, quote.total)}</td></tr></tbody></table>`);
}

export function bookingConfirmationDocument({ booking, customer }) {
  return shell(`Booking ${booking.booking_number}`, `<dl><dt>Booking reference</dt><dd>${escapeHtml(booking.booking_number)}</dd><dt>Status</dt><dd>${escapeHtml(booking.status.replace(/_/g, ' '))}</dd>
<dt>Customer</dt><dd>${escapeHtml(customer.business_name || customer.display_name)}</dd><dt>Service</dt><dd>${escapeHtml(booking.service_name)}</dd><dt>Fulfilment</dt><dd>${escapeHtml(booking.fulfilment_mode.replace(/_/g, ' '))}</dd>
<dt>Scheduled</dt><dd>${escapeHtml(day(booking.requested_start))}</dd><dt>Location</dt><dd>${escapeHtml(booking.address_label || booking.branch_name || '—')}</dd>
<dt>Estimated total</dt><dd>${booking.estimated_total == null ? 'To be confirmed' : money(booking.currency, booking.estimated_total)}</dd><dt>Booked on</dt><dd>${escapeHtml(day(booking.created_at))}</dd></dl>`);
}
