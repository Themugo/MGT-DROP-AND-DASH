// Phase 5: administrator control over a service's public website copy and public price visibility.
// Publication itself (visible / bookable / paused) stays with the existing rollout controls.
import { useState } from 'react';
import type { FormEvent } from 'react';
import { apiRequest } from './lib/http';

type Content = { summary?: string; overview?: string; inclusions?: string[]; preparation?: string[]; faqs?: { question: string; answer: string }[]; image_url?: string; image_alt?: string };
type Props = { service: { id: string; name: string; public_content?: Content | null; public_price_visible?: boolean }; reason: string; disabled?: boolean; onSaved: () => Promise<void> | void };

const lines = (v: string) => v.split('\n').map(x => x.trim()).filter(Boolean);
const faqText = (f?: Content['faqs']) => (f || []).map(x => `Q: ${x.question}\nA: ${x.answer}`).join('\n\n');
function parseFaqs(text: string) {
  return text.split(/\n\s*\n/).map(block => {
    const q = block.match(/^\s*Q:\s*([\s\S]*?)\n\s*A:/i)?.[1]?.trim() || '';
    const a = block.match(/\n\s*A:\s*([\s\S]*)$/i)?.[1]?.trim() || '';
    return { question: q, answer: a };
  }).filter(f => f.question || f.answer);
}

export default function ServicePublicContentEditor({ service, reason, disabled, onSaved }: Props) {
  const c = service.public_content || {};
  const [form, setForm] = useState({ summary: c.summary || '', overview: c.overview || '', inclusions: (c.inclusions || []).join('\n'), preparation: (c.preparation || []).join('\n'), faqs: faqText(c.faqs), image_url: c.image_url || '', image_alt: c.image_alt || '' });
  const [showPrices, setShowPrices] = useState(service.public_price_visible === true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const save = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setMessage(null);
    try {
      const content = { summary: form.summary, overview: form.overview, inclusions: lines(form.inclusions), preparation: lines(form.preparation), faqs: parseFaqs(form.faqs), image_url: form.image_url.trim(), image_alt: form.image_alt };
      await apiRequest(`/api/admin/services/${service.id}/public-content`, { method: 'PATCH', body: JSON.stringify({ content, public_price_visible: showPrices, reason }) });
      setMessage({ ok: true, text: 'Public website content saved.' }); await onSaved();
    } catch (err) { setMessage({ ok: false, text: err instanceof Error ? err.message : 'Could not save.' }); }
    finally { setBusy(false); }
  };
  return <details className="mgt-public-content-editor">
    <summary>Public website content</summary>
    <form className="mgt-form" onSubmit={save}>
      <p>Shown on the service’s public page. Leave a field empty to hide that section. Enter only approved, accurate information.</p>
      <label>Short summary (max 300)<input maxLength={300} value={form.summary} onChange={e => setForm({ ...form, summary: e.target.value })} /></label>
      <label>Detailed description (max 3000)<textarea rows={4} maxLength={3000} value={form.overview} onChange={e => setForm({ ...form, overview: e.target.value })} /></label>
      <label>What’s included (one per line)<textarea rows={3} value={form.inclusions} onChange={e => setForm({ ...form, inclusions: e.target.value })} /></label>
      <label>Customer preparation (one per line)<textarea rows={3} value={form.preparation} onChange={e => setForm({ ...form, preparation: e.target.value })} /></label>
      <label>Approved FAQs (“Q: …” then “A: …”, blank line between)<textarea rows={4} value={form.faqs} onChange={e => setForm({ ...form, faqs: e.target.value })} /></label>
      <label>Approved image (site path such as /images/wash-fold.jpg, or https URL)<input maxLength={420} value={form.image_url} onChange={e => setForm({ ...form, image_url: e.target.value })} /></label>
      <label>Image description (alt text)<input maxLength={200} value={form.image_alt} onChange={e => setForm({ ...form, image_alt: e.target.value })} /></label>
      <label className="mgt-check-attest"><input type="checkbox" checked={showPrices} onChange={e => setShowPrices(e.target.checked)} /> Show this service’s active approved rates publicly as indicative “from” prices</label>
      {message && <p className={message.ok ? 'mgt-ok-text' : 'mgt-error-text'} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
      <button className="mgt-button" disabled={busy || disabled}>Save public content</button>
    </form>
  </details>;
}
