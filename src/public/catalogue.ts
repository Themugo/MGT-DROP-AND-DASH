// Phase 5 public website: types and presentation helpers for the backend service catalogue.
// Nothing in this file is a source of services or prices. Services, coverage and indicative
// prices all come from GET /api/public/services (the canonical public_service_catalogue view).

export type Family = 'laundry' | 'cleaning';
export type Segment = 'residential' | 'commercial' | 'both';
export type Mode = 'collection_delivery' | 'branch_dropoff' | 'onsite';
export type PublicPrice = {
  pricing_basis: string; unit_label: string; currency: string; customer_segment: Segment;
  from_rate: string; minimum_charge: string | null; varies_by_branch: boolean;
};
export type PublicContent = {
  summary?: string; overview?: string; inclusions?: string[]; preparation?: string[];
  faqs?: { question: string; answer: string }[]; image_url?: string; image_alt?: string;
};
export type PublicService = {
  id: string; code: string; name: string; description: string; slug: string;
  service_family: Family; customer_segment: Segment; category_code: string; category_name: string;
  fulfilment_modes: Mode[]; available_modes: Mode[];
  availability: Partial<Record<Mode, { available: boolean; branches: number; zones: { id: string; name: string }[] }>>;
  pricing_basis: string[]; quote_bases: string[]; prices_public: boolean; pricing: PublicPrice[];
  quote_request_enabled: boolean; bookable: boolean; content: PublicContent;
};
export type PublicZone = { id: string; code: string; name: string; description?: string };

export const QUOTE_BASES = ['site_quote', 'hybrid', 'recurring_package'];
export const MODE_LABEL: Record<Mode, string> = {
  collection_delivery: 'Collection & delivery',
  branch_dropoff: 'Branch drop-off',
  onsite: 'On-site service',
};
export const SEGMENT_LABEL: Record<Segment, string> = { residential: 'Homes', commercial: 'Businesses', both: 'Homes & businesses' };
export const FAMILY_LABEL: Record<Family, string> = { laundry: 'Laundry', cleaning: 'Cleaning' };

export const servicePath = (s: Pick<PublicService, 'service_family' | 'slug'>) => `/${s.service_family}/${s.slug}`;
export const bookPath = (s: Pick<PublicService, 'slug'>, intent?: 'quote') => `/book/${s.slug}${intent ? '?intent=quote' : ''}`;
export const servesSegment = (s: PublicService, segment: 'residential' | 'commercial') => s.customer_segment === 'both' || s.customer_segment === segment;

/** Monetary display for an amount returned by the API (string decimal). Never used to calculate. */
export function money(currency: string, amount: string | number) {
  const value = Number(amount);
  if (!Number.isFinite(value)) return `${currency} ${amount}`;
  const cents = Math.round(value * 100) % 100 !== 0;
  return new Intl.NumberFormat('en-KE', { style: 'currency', currency, currencyDisplay: 'code', minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: 2 })
    .format(value).replace(/\u00a0/g, ' ');
}

const BASIS_UNIT: Record<string, string> = {
  per_kg: 'kg', per_item: 'item', per_garment: 'garment', fixed_package: 'package', per_room: 'room',
  per_area: 'square metre', hourly: 'hour', team_hour: 'team hour', hybrid: 'base', recurring_package: 'package period',
};
export function unitText(price: Pick<PublicPrice, 'pricing_basis' | 'unit_label'>) {
  const label = (price.unit_label || '').trim();
  return label && label.length <= 30 ? label : BASIS_UNIT[price.pricing_basis] || price.pricing_basis.replaceAll('_', ' ');
}
export function priceLine(price: PublicPrice) {
  if (price.pricing_basis === 'fixed_package') return `${money(price.currency, price.from_rate)} per ${unitText(price)}`;
  if (price.pricing_basis === 'hybrid') return `Base from ${money(price.currency, price.from_rate)}`;
  return `From ${money(price.currency, price.from_rate)} per ${unitText(price)}`;
}

export type PriceSummary =
  | { kind: 'price'; headline: string; lines: PublicPrice[]; needsAssessment: boolean }
  | { kind: 'quote'; headline: string }
  | { kind: 'on-request'; headline: string };

/** How a service's price is presented publicly. Only backend-returned amounts are shown. */
export function priceSummary(s: PublicService): PriceSummary {
  const measured = s.pricing.filter(p => !QUOTE_BASES.includes(p.pricing_basis) || p.pricing_basis === 'hybrid' || p.pricing_basis === 'recurring_package');
  const quoteOnly = s.pricing_basis.every(b => QUOTE_BASES.includes(b)) && !measured.length;
  if (measured.length) {
    const lowest = [...measured].sort((a, b) => Number(a.from_rate) - Number(b.from_rate))[0];
    return { kind: 'price', headline: priceLine(lowest), lines: measured, needsAssessment: s.quote_bases.length > 0 };
  }
  if (quoteOnly || (!s.bookable && s.quote_request_enabled)) return { kind: 'quote', headline: 'Custom quote' };
  return { kind: 'on-request', headline: 'Price confirmed when you book' };
}

export const audienceText = (s: PublicService) => s.customer_segment === 'both' ? 'Homes & businesses' : s.customer_segment === 'residential' ? 'For homes' : 'For businesses';
export const summaryText = (s: PublicService) => s.content.summary || s.description;
