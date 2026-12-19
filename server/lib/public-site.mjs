/** Phase 5 public website helpers shared by the API and the unit tests. No database access here. */

// Public URL slug for a service, derived from its canonical name ("Wash & Fold" -> "wash-and-fold").
export const publicServiceSlug = name => String(name || '').toLowerCase().replace(/&/g, ' and ').normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
// Administrator-managed public copy. Writes are validated strictly; reads only project known keys so
// nothing unexpected stored in the column can reach the public website.
const PUBLIC_IMAGE_RE = /^(\/(?!\/)[a-z0-9/_.-]{1,200}|https:\/\/[a-z0-9.-]+\/[^\s"'<>]{0,400})$/i;
export function publicContentValue(raw, { strict = true, makeError = message => Object.assign(new Error(message), { status: 400 }) } = {}) {
  const fail = message => { if (strict) throw makeError(message); };
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : (fail('Public content must be an object.'), {});
  const text = (key, max) => {
    const v = source[key];
    if (v === undefined || v === null || v === '') return undefined;
    if (typeof v !== 'string') return fail(`${key} must be text.`);
    const t = v.trim(); if (t.length > max) return fail(`${key} must be at most ${max} characters.`);
    return t || undefined;
  };
  const list = (key, maxItems, maxLen) => {
    const v = source[key];
    if (v === undefined || v === null) return undefined;
    if (!Array.isArray(v) || v.length > maxItems) return fail(`${key} must be a list of at most ${maxItems} entries.`);
    const out = [];
    for (const item of v) {
      if (typeof item !== 'string' || item.trim().length > maxLen) { fail(`${key} entries must be text of at most ${maxLen} characters.`); continue; }
      if (item.trim()) out.push(item.trim());
    }
    return out.length ? out : undefined;
  };
  const out = { summary: text('summary', 300), overview: text('overview', 3000), inclusions: list('inclusions', 20, 200), preparation: list('preparation', 20, 300), image_alt: text('image_alt', 200) };
  const image = text('image_url', 420);
  if (image !== undefined) { if (PUBLIC_IMAGE_RE.test(image)) out.image_url = image; else fail('image_url must be a site path (/images/...) or an https URL.'); }
  if (source.faqs !== undefined && source.faqs !== null) {
    if (!Array.isArray(source.faqs) || source.faqs.length > 12) fail('faqs must be a list of at most 12 entries.');
    else {
      const faqs = [];
      for (const f of source.faqs) {
        const q = typeof f?.question === 'string' ? f.question.trim() : '', a = typeof f?.answer === 'string' ? f.answer.trim() : '';
        if (!q || !a || q.length > 200 || a.length > 1200) { fail('Each FAQ needs a question (max 200) and an answer (max 1200).'); continue; }
        faqs.push({ question: q, answer: a });
      }
      if (faqs.length) out.faqs = faqs;
    }
  }
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}
