import type { PublicService } from './catalogue';
import { MODE_LABEL, audienceText, bookPath, priceSummary, servicePath, summaryText, FAMILY_LABEL } from './catalogue';
import { ServiceImage } from './Illustrations';
import { servicePhoto } from '../images';
import { Link } from './SiteChrome';

export function PriceTag({ service }: { service: PublicService }) {
  const p = priceSummary(service);
  return <p className={`mgt-price-tag is-${p.kind}`}>
    <span>{p.kind === 'price' ? 'Indicative price' : p.kind === 'quote' ? 'Pricing' : 'Pricing'}</span>
    <b>{p.headline}</b>
  </p>;
}

/** One backend service as a card. Never a product: it leads to details and to booking or a quote. */
export function ServiceCard({ service, headingLevel = 3, compact = false, showAreas = false }: { service: PublicService; headingLevel?: 2 | 3; compact?: boolean; showAreas?: boolean }) {
  const H = headingLevel === 2 ? 'h2' : 'h3';
  const canBook = service.bookable && service.available_modes.length > 0;
  const areas = [...new Set(service.available_modes.flatMap(m => service.availability[m]?.zones.map(z => z.name) || []))];
  const image = service.content.image_url || servicePhoto(service);
  return <article className={`mgt-svc-card ${compact ? 'is-compact' : ''}`}>
    <Link to={servicePath(service)} className="mgt-svc-media" aria-label={`${service.name} details`}>
      {image ? <img src={image} alt={service.content.image_alt || service.name} loading="lazy" /> : <ServiceImage service={service} />}
    </Link>
    <div className="mgt-svc-body">
      {!compact && <div className="mgt-svc-tags"><span className={`mgt-chip is-${service.service_family}`}>{FAMILY_LABEL[service.service_family]}</span><span className="mgt-chip is-muted">{audienceText(service)}</span></div>}
      <H><Link to={servicePath(service)}>{service.name}</Link></H>
      <PriceTag service={service} />
      {!compact && <><p>{summaryText(service)}</p>{service.available_modes.length > 0 && <p className="mgt-svc-modes">{service.available_modes.map(m => MODE_LABEL[m]).join(' · ')}</p>}</>}
      {showAreas && <p className="mgt-svc-modes">{areas.length ? `Areas: ${areas.join(', ')}` : 'Ask MGT about availability'}</p>}
      <div className="mgt-svc-actions">
        {compact ? (canBook ? <Link to={bookPath(service)} className="mgt-btn mgt-btn-primary">Book Now</Link> : service.quote_request_enabled ? <Link to={bookPath(service, 'quote')} className="mgt-btn mgt-btn-primary">Request a Quote</Link> : <Link to={servicePath(service)} className="mgt-btn mgt-btn-ghost">View Details</Link>) : <><Link to={servicePath(service)} className="mgt-btn mgt-btn-ghost">View Details</Link>{canBook ? <Link to={bookPath(service)} className="mgt-btn mgt-btn-primary">Book Service</Link> : service.quote_request_enabled ? <Link to={bookPath(service, 'quote')} className="mgt-btn mgt-btn-primary">Request a Quote</Link> : null}</>}
      </div>
    </div>
  </article>;
}
