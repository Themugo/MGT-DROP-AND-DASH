import test from 'node:test';
import assert from 'node:assert/strict';
import { publicServiceSlug, publicContentValue } from '../server/lib/public-site.mjs';

test('service slugs are derived from canonical names', () => {
  assert.equal(publicServiceSlug('Wash & Fold'), 'wash-and-fold');
  assert.equal(publicServiceSlug('Move-in / Move-out Cleaning'), 'move-in-move-out-cleaning');
  assert.equal(publicServiceSlug('Upholstery, Carpet & Mattress Cleaning'), 'upholstery-carpet-and-mattress-cleaning');
});
test('public content keeps only known keys', () => {
  const v = publicContentValue({ summary: ' Short ', inclusions: ['A', ' '], extra: '<script>', faqs: [{ question: 'Q?', answer: 'A.' }] });
  assert.deepEqual(v, { summary: 'Short', inclusions: ['A'], faqs: [{ question: 'Q?', answer: 'A.' }] });
});
test('strict validation rejects oversized and malformed content', () => {
  assert.throws(() => publicContentValue({ summary: 'x'.repeat(301) }));
  assert.throws(() => publicContentValue({ inclusions: 'not a list' }));
  assert.throws(() => publicContentValue({ faqs: [{ question: 'only a question' }] }));
  assert.throws(() => publicContentValue([]));
});
test('image URLs must be a site path or https', () => {
  assert.equal(publicContentValue({ image_url: '/images/wash.jpg' }).image_url, '/images/wash.jpg');
  assert.equal(publicContentValue({ image_url: 'https://cdn.example.org/a.jpg' }).image_url, 'https://cdn.example.org/a.jpg');
  for (const bad of ['//evil.example/a.jpg', 'http://x.example/a.jpg', 'javascript:alert(1)', '/a"onerror=x'])
    assert.throws(() => publicContentValue({ image_url: bad }), bad);
});
test('lenient reads drop invalid stored values instead of failing', () => {
  assert.deepEqual(publicContentValue({ summary: 42, image_url: 'javascript:x', overview: 'ok' }, { strict: false }), { overview: 'ok' });
  assert.deepEqual(publicContentValue(null, { strict: false }), {});
});
