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
