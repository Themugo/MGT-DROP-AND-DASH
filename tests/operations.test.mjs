import test from 'node:test';
import assert from 'node:assert/strict';
import { getFulfilmentTransitions, isFulfilmentTransitionAllowed } from '../server/lib/operations.mjs';

test('fulfilment lifecycle permits valid dispatch progression',()=>{
  assert.equal(isFulfilmentTransitionAllowed('requested','scheduled'),true);
  assert.equal(isFulfilmentTransitionAllowed('scheduled','assigned'),false);
  assert.equal(isFulfilmentTransitionAllowed('scheduled','rescheduled'),true);
  assert.equal(isFulfilmentTransitionAllowed('assigned','en_route'),true);
  assert.equal(isFulfilmentTransitionAllowed('en_route','arrived'),true);
  assert.equal(isFulfilmentTransitionAllowed('arrived','handed_over'),true);
  assert.equal(isFulfilmentTransitionAllowed('handed_over','completed'),true);
});

test('fulfilment lifecycle rejects skipped and backwards transitions',()=>{
  assert.equal(isFulfilmentTransitionAllowed('requested','completed'),false);
  assert.equal(isFulfilmentTransitionAllowed('completed','en_route'),false);
  assert.equal(isFulfilmentTransitionAllowed('cancelled','scheduled'),false);
  assert.equal(isFulfilmentTransitionAllowed('en_route','assigned'),false);
  assert.equal(isFulfilmentTransitionAllowed('requested','assigned'),false);
  assert.equal(isFulfilmentTransitionAllowed('rescheduled','assigned'),false);
});

test('failed fulfilment can only recover through rescheduling or cancellation',()=>{
  assert.deepEqual(getFulfilmentTransitions('failed'),['rescheduled','cancelled']);
  assert.equal(isFulfilmentTransitionAllowed('failed','completed'),false);
});

test('completed and cancelled fulfilment are terminal states',()=>{
  assert.deepEqual(getFulfilmentTransitions('completed'),[]);
  assert.deepEqual(getFulfilmentTransitions('cancelled'),[]);
});

test('laundry workflow requires ordered processing and quality gates',async()=>{
  const { isJobTransitionAllowed } = await import('../server/lib/operations.mjs');
  assert.equal(isJobTransitionAllowed('laundry','intake','inspection'),true);
  assert.equal(isJobTransitionAllowed('laundry','finishing','quality_check'),true);
  assert.equal(isJobTransitionAllowed('laundry','quality_check','packaging'),true);
  assert.equal(isJobTransitionAllowed('laundry','packaging','released'),false);
  assert.equal(isJobTransitionAllowed('laundry','awaiting_approval','inspection'),false);
  assert.equal(isJobTransitionAllowed('laundry','drying','quality_check'),true);
  assert.equal(isJobTransitionAllowed('laundry','released','closed'),true);
});

test('cleaning workflow preserves assessment, scheduling and quality sequence',async()=>{
  const { isJobTransitionAllowed } = await import('../server/lib/operations.mjs');
  assert.equal(isJobTransitionAllowed('cleaning','assessment','quoted'),true);
  assert.equal(isJobTransitionAllowed('cleaning','scheduled','assigned'),true);
  assert.equal(isJobTransitionAllowed('cleaning','in_progress','quality_check'),true);
  assert.equal(isJobTransitionAllowed('cleaning','quality_check','completed'),true);
  assert.equal(isJobTransitionAllowed('cleaning','assessment','completed'),false);
  assert.equal(isJobTransitionAllowed('cleaning','in_progress','rework'),false);
  assert.equal(isJobTransitionAllowed('cleaning','completed','rework'),false);
});
