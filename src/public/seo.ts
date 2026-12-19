// Phase 5: per-route document metadata for the client-rendered public website.
// Canonical and Open Graph URLs use VITE_PUBLIC_SITE_URL when the approved domain is configured at
// build time, otherwise the current origin. Structured data is emitted only from backend facts.

const SITE_NAME = 'MGT Drop & Dash Laundry';
const configured = String(import.meta.env.VITE_PUBLIC_SITE_URL || '').trim().replace(/\/+$/, '');
const siteBase = () => (/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(configured) ? configured : window.location.origin);

function upsertMeta(attribute: 'name' | 'property', key: string, value: string) {
  let meta = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!meta) { meta = document.createElement('meta'); meta.setAttribute(attribute, key); document.head.appendChild(meta); }
  meta.setAttribute('content', value.slice(0, 300));
}
function upsertLink(rel: string, href: string) {
  let link = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!link) { link = document.createElement('link'); link.rel = rel; document.head.appendChild(link); }
  link.href = href;
}

export type PageMeta = { title: string; description: string; path: string; noindex?: boolean; jsonLd?: Record<string, unknown> | null };

export function applyPageMeta({ title, description, path, noindex, jsonLd }: PageMeta) {
  const fullTitle = title === SITE_NAME ? `${SITE_NAME} | Laundry & Cleaning Services` : `${title} | ${SITE_NAME}`;
  const url = `${siteBase()}${path}`;
  document.title = fullTitle;
  upsertMeta('name', 'description', description);
  upsertMeta('name', 'robots', noindex ? 'noindex,follow' : 'index,follow');
  upsertMeta('property', 'og:site_name', SITE_NAME);
  upsertMeta('property', 'og:type', 'website');
  upsertMeta('property', 'og:title', fullTitle);
  upsertMeta('property', 'og:description', description);
  upsertMeta('property', 'og:url', url);
  upsertMeta('name', 'twitter:card', 'summary');
  upsertLink('canonical', url);
  let script = document.getElementById('mgt-jsonld');
  if (!jsonLd) { script?.remove(); return; }
  if (!script) { script = document.createElement('script'); script.id = 'mgt-jsonld'; script.setAttribute('type', 'application/ld+json'); document.head.appendChild(script); }
  script.textContent = JSON.stringify({ '@context': 'https://schema.org', ...jsonLd }).replace(/</g, '\\u003c');
}

export const ORGANIZATION = { '@type': 'Organization', name: SITE_NAME };
