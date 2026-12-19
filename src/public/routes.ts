// Phase 5 public route map. One parser for the whole public website; App.tsx owns history.
export type PublicRoute =
  | { page: 'home' } | { page: 'services' } | { page: 'laundry' } | { page: 'cleaning' }
  | { page: 'residential' } | { page: 'commercial' } | { page: 'pricing' } | { page: 'how' }
  | { page: 'about' } | { page: 'contact' } | { page: 'privacy' } | { page: 'terms' } | { page: 'signin' }
  | { page: 'service'; family: 'laundry' | 'cleaning'; slug: string }
  | { page: 'legacy-service'; slug: string }
  | { page: 'book'; slug: string; intent: 'booking' | 'quote' }
  | { page: 'account' }
  | { page: 'not-found' };

const STATIC: Record<string, PublicRoute> = {
  '/': { page: 'home' }, '/services': { page: 'services' }, '/laundry': { page: 'laundry' }, '/cleaning': { page: 'cleaning' },
  '/residential': { page: 'residential' }, '/commercial': { page: 'commercial' }, '/pricing': { page: 'pricing' },
  '/how-it-works': { page: 'how' }, '/about': { page: 'about' }, '/contact': { page: 'contact' }, '/privacy': { page: 'privacy' },
  '/terms': { page: 'terms' }, '/sign-in': { page: 'signin' }, '/account': { page: 'account' }, '/book': { page: 'book', slug: '', intent: 'booking' },
};
const SLUG = /^[a-z0-9-]{1,120}$/;

export function parseRoute(pathname: string, search = ''): PublicRoute {
  const path = pathname.replace(/\/+$/, '') || '/';
  const intent = new URLSearchParams(search).get('intent') === 'quote' ? 'quote' : 'booking';
  if (path === '/book') return { page: 'book', slug: '', intent };
  if (STATIC[path]) return STATIC[path];
  const parts = path.split('/').filter(Boolean).map(p => { try { return decodeURIComponent(p).toLowerCase(); } catch { return ''; } });
  if (parts.length === 2 && (parts[0] === 'laundry' || parts[0] === 'cleaning') && SLUG.test(parts[1])) return { page: 'service', family: parts[0], slug: parts[1] };
  if (parts.length === 2 && parts[0] === 'services' && SLUG.test(parts[1])) return { page: 'legacy-service', slug: parts[1] };
  if (parts.length === 2 && parts[0] === 'book' && SLUG.test(parts[1])) return { page: 'book', slug: parts[1], intent };
  return { page: 'not-found' };
}
