import test from 'node:test';
import assert from 'node:assert/strict';
import { isSupportTransitionAllowed, customerTrackingLabel, customerNotificationPayload } from '../server/lib/customer-portal.mjs';

test('support ticket lifecycle permits only defined transitions',()=>{
  assert.equal(isSupportTransitionAllowed('open','assigned'),true);
  assert.equal(isSupportTransitionAllowed('open','awaiting_customer'),true);
  assert.equal(isSupportTransitionAllowed('awaiting_customer','in_progress'),true);
  assert.equal(isSupportTransitionAllowed('resolved','open'),true);
  assert.equal(isSupportTransitionAllowed('closed','open'),false);
  assert.equal(isSupportTransitionAllowed('open','resolved'),false);
});

test('customer tracking maps canonical statuses to customer-safe descriptions',()=>{
  assert.equal(customerTrackingLabel('requested'),'Request received');
  assert.equal(customerTrackingLabel('in_service'),'Service started');
  assert.equal(customerTrackingLabel('quality_check'),'Quality check');
  assert.equal(customerTrackingLabel('completed'),'Completed');
  assert.equal(customerTrackingLabel('unknown_internal_state'),'Service update');
});

test('customer notification payload is allow-listed and excludes sensitive metadata',()=>{
  const result=customerNotificationPayload({booking_number:'MGT-B-1',quote_number:'MGT-Q-1',status:'confirmed',amount:'120.00',password:'secret',provider_token:'hidden',internal_note:'private',customer_name:'A Customer'});
  assert.deepEqual(result,{booking_number:'MGT-B-1',quote_number:'MGT-Q-1',status:'confirmed',amount:'120.00'});
  assert.deepEqual(customerNotificationPayload(['not','an','object']),{});
});

// ---------------------------------------------------------------- Phase 6 (2026-12-19)
import { bookingCapabilities, progressLabel, nextExpectedStep, kenyanAddress, billingDetails, escapeHtml, invoiceDocument } from '../server/lib/customer-portal.mjs';

test('cancellation is decided by status, start time, work started and payments', () => {
  const future = new Date(Date.now() + 86400000).toISOString(), past = new Date(Date.now() - 3600000).toISOString();
  assert.equal(bookingCapabilities({ booking: { status: 'requested', fulfilment_mode: 'branch_dropoff' } }).cancel.allowed, true);
  assert.equal(bookingCapabilities({ booking: { status: 'in_service', fulfilment_mode: 'branch_dropoff' } }).cancel.allowed, false);
  assert.equal(bookingCapabilities({ booking: { status: 'confirmed', requested_start: past, fulfilment_mode: 'onsite' } }).cancel.route, 'support');
  assert.equal(bookingCapabilities({ booking: { status: 'confirmed', requested_start: future, fulfilment_mode: 'onsite' }, order: { status: 'scheduled' } }).cancel.allowed, false);
  assert.equal(bookingCapabilities({ booking: { status: 'confirmed', requested_start: future, fulfilment_mode: 'onsite' }, order: { status: 'accepted' }, succeededPayments: 1 }).cancel.route, 'support');
  assert.equal(bookingCapabilities({ booking: { status: 'confirmed', requested_start: future, fulfilment_mode: 'onsite' }, order: { status: 'accepted' } }).cancel.allowed, true);
});

test('modifiable fields never include money and address only before confirmation without a quote', () => {
  const future = new Date(Date.now() + 86400000).toISOString();
  assert.deepEqual(bookingCapabilities({ booking: { status: 'requested', fulfilment_mode: 'onsite' } }).modify.fields, ['customer_notes', 'address_id']);
  assert.deepEqual(bookingCapabilities({ booking: { status: 'requested', fulfilment_mode: 'onsite', quote_id: 'q' } }).modify.fields, ['customer_notes']);
  assert.deepEqual(bookingCapabilities({ booking: { status: 'confirmed', requested_start: future, fulfilment_mode: 'collection_delivery', capacity_reserved: true } }).modify.fields, ['customer_notes']);
  assert.deepEqual(bookingCapabilities({ booking: { status: 'fulfilled', fulfilment_mode: 'onsite' } }).modify.fields, []);
  assert.equal(bookingCapabilities({ booking: { status: 'confirmed', requested_start: future, fulfilment_mode: 'onsite', capacity_reserved: true } }).reschedule.allowed, true);
});

test('progress labels are customer wording and service specific', () => {
  assert.equal(progressLabel({ source: 'laundry_job', to_status: 'finishing' }), 'Ironing and finishing');
  assert.equal(progressLabel({ source: 'cleaning_job', to_status: 'assigned' }), 'Cleaning team assigned');
  assert.equal(progressLabel({ source: 'fulfilment_leg', leg_type: 'delivery', to_status: 'en_route' }), 'Out for delivery');
  assert.equal(progressLabel({ source: 'fulfilment_leg', leg_type: 'delivery', to_status: 'completed' }), 'Delivered');
  assert.equal(progressLabel({ source: 'fulfilment_leg', leg_type: 'onsite_arrival', to_status: 'arrived' }), 'Team arrived');
  assert.equal(progressLabel({ source: 'laundry_job', to_status: 'secret_internal' }), 'Service update');
  assert.equal(nextExpectedStep('laundry', 'washing'), 'Drying');
  assert.equal(nextExpectedStep('laundry', 'closed'), null);
  assert.equal(nextExpectedStep('cleaning', 'assigned'), 'Cleaning in progress');
});

test('Kenyan address validation keeps legacy keys and optional fields', () => {
  const a = kenyanAddress({ line1: 'Riverside Apts', area: 'Kilimani', city: 'Nairobi', county: 'Nairobi', landmark: 'Near Yaya', extra: 'dropped' });
  assert.deepEqual(a, { line1: 'Riverside Apts', area: 'Kilimani', city: 'Nairobi', county: 'Nairobi', landmark: 'Near Yaya' });
  assert.throws(() => kenyanAddress({ line1: 'x', city: 'y' }), /Estate/);
  assert.throws(() => kenyanAddress({ line1: 'x', area: 'y', city: 'z', premises_type: 'boat' }), /Premises/);
});

test('billing details are allow-listed and KRA PIN validated', () => {
  assert.deepEqual(billingDetails({ kra_pin: 'a123456789z', billing_email: 'a@b.co' }), { kra_pin: 'A123456789Z', billing_email: 'a@b.co' });
  assert.throws(() => billingDetails({ kra_pin: '123' }), /KRA PIN/);
  assert.throws(() => billingDetails({ bank_account: '1' }), /Unsupported/);
});

test('documents escape stored text', () => {
  assert.equal(escapeHtml('<b>"x"</b>'), '&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
  const html = invoiceDocument({ invoice: { invoice_number: 'INV-1', status: 'issued', issued_at: new Date().toISOString(), due_at: null, booking_number: '<script>', order_number: 'O', service_name: 'S', currency: 'KES', subtotal: '1', fees: '0', tax: '0', total: '1', outstanding_balance: '1' }, customer: { display_name: 'A' }, payments: [] });
  assert.ok(!html.includes('<script>') && html.includes('&lt;script&gt;'));
});
