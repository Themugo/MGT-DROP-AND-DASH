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
