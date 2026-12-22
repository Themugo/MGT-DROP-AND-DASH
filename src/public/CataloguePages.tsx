import { useMemo, useState } from 'react';
import type { PublicService } from './catalogue';
import { FAMILY_LABEL, MODE_LABEL, QUOTE_BASES, audienceText, bookPath, money, priceLine, priceSummary, servesSegment, servicePath, summaryText, unitText } from './catalogue';
import { Icon, Scene, ServiceImage } from './Illustrations';
import { homeImages } from '../images';
import type { SceneName } from './Illustrations';
import { Link } from './SiteChrome';
import { PriceTag, ServiceCard } from './ServiceCard';
import { EmptyCatalogue } from './HomePage';

export type CatalogueVariant = 'services' | 'laundry' | 'cleaning' | 'residential' | 'commercial';
const VARIANTS: Record<CatalogueVariant, { eyebrow: string; title: string; intro: string; scene: SceneName }> = {
  services: { eyebrow: 'Service catalogue', title: 'Laundry and cleaning services', intro: 'Browse every service MGT currently offers online. Filter by service type or by who it is for, then view the details or book.', scene: 'laundry' },
  laundry: { eyebrow: 'Laundry services', title: 'Laundry care, done properly', intro: 'From everyday wash and fold to dry cleaning, bulky bedding and delicate garments. Choose collection and delivery or branch drop-off where available.', scene: 'folded' },
  cleaning: { eyebrow: 'Cleaning services', title: 'Cleaning for homes and workplaces', intro: 'Standard and deep cleaning for homes, move-in and move-out cleaning, office and commercial premises cleaning, and specialist fabric care.', scene: 'home' },
  residential: { eyebrow: 'For homes', title: 'Laundry and cleaning for your home', intro: 'Services available to households. Choose a service to see what is included, how it is priced and when it is available.', scene: 'move' },
  commercial: { eyebrow: 'For businesses', title: 'Laundry and cleaning for your business', intro: 'Services for offices, workplaces and commercial premises. Where the work needs a site assessment, request a quote and MGT will prepare one for approval.', scene: 'building' },
};
const CLEANING_GROUPS: { code: string; title: string }[] = [
  { code: 'RESIDENTIAL_CLEANING', title: 'Residential cleaning' },
  { code: 'COMMERCIAL_CLEANING', title: 'Office & commercial cleaning' },
  { code: 'SPECIALIST_CLEANING', title: 'Specialist cleaning' },
];

export function CataloguePage({ variant, services, loaded }: { variant: CatalogueVariant; services: PublicService[]; loaded: boolean }) {
  const v = VARIANTS[variant];
  const [family, setFamily] = useState<'all' | 'laundry' | 'cleaning'>('all');
  const [segment, setSegment] = useState<'all' | 'residential' | 'commercial'>('all');
  const [query, setQuery] = useState('');
  const base = useMemo(() => services.filter(s =>
    variant === 'laundry' ? s.service_family === 'laundry'
      : variant === 'cleaning' ? s.service_family === 'cleaning'
        : variant === 'residential' ? servesSegment(s, 'residential')
          : variant === 'commercial' ? servesSegment(s, 'commercial') : true), [services, variant]);
  const showFamily = variant === 'services' || variant === 'residential' || variant === 'commercial';
  const showSegment = variant === 'services' || variant === 'laundry' || variant === 'cleaning';
  const q = query.trim().toLowerCase();
  const results = base.filter(s => (family === 'all' || s.service_family === family)
    && (segment === 'all' || servesSegment(s, segment))
    && (!q || `${s.name} ${s.description} ${s.content.summary || ''} ${s.category_name}`.toLowerCase().includes(q)));
  const filtered = family !== 'all' || segment !== 'all' || q !== '';
  const grouped = variant === 'cleaning' && !filtered;

  return <>
    <section className={`mgt-page-hero${variant === 'laundry' ? ' mgt-laundry-page-hero' : ''}`}>
      <div className="mgt-container mgt-page-hero-grid">
        <div className="mgt-page-hero-copy">
          <p className="mgt-kicker">{v.eyebrow}</p>
          <h1>{v.title}</h1>
          <p className="mgt-lead">{v.intro}</p>
          {variant === 'laundry' && <div className="mgt-hero-ctas">
            <Link to="/contact" className="mgt-btn mgt-btn-primary">Ask about laundry care</Link>
            <Link to="/how-it-works" className="mgt-btn mgt-btn-outline">How it works</Link>
          </div>}
          {variant === 'commercial' && <div className="mgt-hero-ctas"><Link to="/book" className="mgt-btn mgt-btn-primary">Book for Your Business</Link><Link to="/contact" className="mgt-btn mgt-btn-outline">Talk to us about a contract</Link></div>}
          {variant === 'residential' && <div className="mgt-hero-ctas"><Link to="/book" className="mgt-btn mgt-btn-primary">Book for Your Home</Link></div>}
        </div>
        {variant === 'laundry'
          ? <div className="mgt-laundry-hero-photo">
              <img src={homeImages.washing.src} alt={homeImages.washing.alt} width="720" height="540" fetchPriority="high" />
              <span className="mgt-laundry-photo-caption"><Icon.sparkle /> Laundry & garment care</span>
            </div>
          : <div className="mgt-page-hero-art"><Scene name={v.scene} /></div>}
      </div>
    </section>
    <section className="mgt-section mgt-catalogue">
      <div className="mgt-container">
        {(!loaded || base.length > 0) && <form className="mgt-filters" role="search" aria-label="Filter services" onSubmit={e => e.preventDefault()}>
          <label className="mgt-search"><Icon.search /><span className="mgt-sr">Search services</span>
            <input type="search" placeholder="Search published services" value={query} onChange={e => setQuery(e.target.value)} maxLength={80} /></label>
          {showFamily && <fieldset className="mgt-chip-group"><legend className="mgt-sr">Service type</legend>
            {(['all', 'laundry', 'cleaning'] as const).map(f => <label key={f} className={family === f ? 'is-on' : ''}><input type="radio" name="family" checked={family === f} onChange={() => setFamily(f)} />{f === 'all' ? 'All services' : FAMILY_LABEL[f]}</label>)}
          </fieldset>}
          {showSegment && <fieldset className="mgt-chip-group"><legend className="mgt-sr">Customer type</legend>
            {(['all', 'residential', 'commercial'] as const).map(f => <label key={f} className={segment === f ? 'is-on' : ''}><input type="radio" name="segment" checked={segment === f} onChange={() => setSegment(f)} />{f === 'all' ? 'Everyone' : f === 'residential' ? 'Homes' : 'Businesses'}</label>)}
          </fieldset>}
        </form>}
        {loaded && base.length > 0 && <p className="mgt-result-count" role="status" aria-live="polite">{results.length} {results.length === 1 ? 'published service' : 'published services'} available for online booking</p>}
        {!loaded ? <div className="mgt-skeleton-grid" aria-busy="true"><span /><span /><span /></div>
          : !base.length && variant === 'laundry' ? <LaundryAvailability />
            : !base.length ? <EmptyCatalogue />
            : !results.length ? <div className="mgt-empty-state is-compact"><h3>No services match your filters</h3><p>Try a different search or clear the filters.</p>
              <button type="button" className="mgt-btn mgt-btn-ghost" onClick={() => { setQuery(''); setFamily('all'); setSegment('all'); }}>Clear filters</button></div>
              : grouped ? CLEANING_GROUPS.map(g => ({ ...g, items: results.filter(s => s.category_code === g.code) })).filter(g => g.items.length).map(g =>
                <div key={g.code} className="mgt-catalogue-group"><h2>{g.title}</h2><div className="mgt-svc-grid">{g.items.map(s => <ServiceCard key={s.id} service={s} />)}</div></div>)
                : <div className="mgt-svc-grid">{results.map(s => <ServiceCard key={s.id} service={s} />)}</div>}
      </div>
    </section>
    <section className="mgt-final-cta is-soft"><div className="mgt-container mgt-final-cta-inner">
      <div><h2>Not sure which service you need?</h2><p>Tell us about the job and MGT will recommend the right service or prepare a quote.</p></div>
      <Link to="/contact" className="mgt-btn mgt-btn-primary">Get in touch</Link></div></section>
  </>;
}

function LaundryAvailability() {
  return <section className="mgt-laundry-availability" aria-label="Laundry service availability">
    <div className="mgt-laundry-status">
      <span className="mgt-laundry-status-icon"><Icon.calendar /></span>
      <div>
        <p className="mgt-kicker">Online booking availability</p>
        <h2>Laundry services are not yet open for online booking</h2>
        <p>MGT publishes laundry services here once the service details, approved pricing and operating areas are confirmed. We do not display unapproved services or estimated prices.</p>
        <div className="mgt-laundry-status-actions">
          <Link to="/contact" className="mgt-btn mgt-btn-primary">Make a laundry enquiry</Link>
          <Link to="/how-it-works" className="mgt-btn mgt-btn-outline">See how it works</Link>
        </div>
      </div>
    </div>
    <aside className="mgt-laundry-enquiry-note">
      <span className="mgt-kicker">Have a specific laundry need?</span>
      <h3>Tell us what you need cleaned.</h3>
      <p>Share a few details with MGT and the team can advise on the appropriate next step.</p>
      <Link to="/contact" className="mgt-text-link">Contact MGT <Icon.arrow /></Link>
    </aside>
  </section>;
}

// ------------------------------------------------------------------ service detail
const BASIS_OPTION: Record<string, string> = {
  per_kg: 'Priced by weight (per kg)', per_item: 'Priced per item', per_garment: 'Priced per garment', fixed_package: 'Fixed package',
  per_room: 'Priced per room', per_area: 'Priced by area', hourly: 'Priced by the hour', team_hour: 'Priced per team hour',
  site_quote: 'Site assessment and custom quote', hybrid: 'Base price plus assessed extras', recurring_package: 'Recurring service package',
};
const MODE_HELP: Record<string, string> = {
  collection_delivery: 'MGT collects from your address and returns the finished order, within covered service areas.',
  branch_dropoff: 'Drop off and collect at a participating MGT branch.',
  onsite: 'The MGT team comes to your home or premises.',
};

export function ServiceDetailPage({ service, services }: { service: PublicService; services: PublicService[] }) {
  const price = priceSummary(service);
  const related = services.filter(s => s.id !== service.id && (s.category_code === service.category_code || s.service_family === service.service_family))
    .sort((a, b) => Number(b.category_code === service.category_code) - Number(a.category_code === service.category_code)).slice(0, 3);
  const canBook = service.bookable && service.available_modes.length > 0;
  const quoteBases = service.pricing_basis.filter(b => QUOTE_BASES.includes(b));
  const c = service.content;
  const familyPath = `/${service.service_family}`;
  const zoneNames = (mode: string) => service.availability[mode as keyof typeof service.availability]?.zones.map(z => z.name) || [];

  return <>
    <section className="mgt-svc-hero">
      <div className="mgt-container">
        <nav className="mgt-breadcrumbs" aria-label="Breadcrumb"><ol>
          <li><Link to="/">Home</Link></li><li><Link to={familyPath}>{FAMILY_LABEL[service.service_family]}</Link></li><li aria-current="page">{service.name}</li>
        </ol></nav>
        <div className="mgt-detail-hero-grid">
          <div>
            <div className="mgt-svc-tags"><span className={`mgt-chip is-${service.service_family}`}>{service.category_name}</span><span className="mgt-chip is-muted">{audienceText(service)}</span></div>
            <h1>{service.name}</h1>
            <p className="mgt-lead">{summaryText(service)}</p>
            <div className="mgt-detail-price">{price.kind === 'price'
              ? <><span>Indicative price</span><b>{price.headline}</b><small>Final price is calculated from your booking details.</small></>
              : price.kind === 'quote' ? <><span>Pricing</span><b>Request a Custom Quote</b><small>The final price depends on your requirements and is confirmed in a written quote.</small></>
                : <><span>Pricing</span><b>Calculated when you book</b><small>Your price is calculated from MGT’s approved rates once you enter the service details.</small></>}</div>
            <div className="mgt-hero-ctas">
              {canBook && <Link to={bookPath(service)} className="mgt-btn mgt-btn-primary mgt-btn-lg">Book This Service <Icon.arrow /></Link>}
              {service.quote_request_enabled && <Link to={bookPath(service, 'quote')} className={`mgt-btn ${canBook ? 'mgt-btn-outline' : 'mgt-btn-primary'} mgt-btn-lg`}>Request a Quote</Link>}
            </div>
            {!canBook && !service.quote_request_enabled && <p className="mgt-note">Online booking for this service is not open in any service area yet.</p>}
          </div>
          <div className="mgt-detail-media"><ServiceImage service={service} /></div>
        </div>
      </div>
    </section>

    <section className="mgt-section">
      <div className="mgt-container mgt-detail-layout">
        <div className="mgt-detail-main">
          <article className="mgt-detail-block"><h2>About this service</h2>
            {(c.overview || service.description).split(/\n{2,}/).map((para, i) => <p key={i}>{para}</p>)}
          </article>
          {!!c.inclusions?.length && <article className="mgt-detail-block"><h2>What’s included</h2><ul className="mgt-check-list">{c.inclusions.map(x => <li key={x}><Icon.check />{x}</li>)}</ul></article>}
          <article className="mgt-detail-block"><h2>Service options</h2><ul className="mgt-option-list">{service.pricing_basis.map(b => <li key={b}>{BASIS_OPTION[b] || b}</li>)}</ul></article>
          <article className="mgt-detail-block" id="pricing"><h2>Pricing</h2>
            {price.kind === 'price' ? <>
              <table className="mgt-price-table"><caption className="mgt-sr">Indicative prices for {service.name}</caption>
                <thead><tr><th scope="col">Basis</th><th scope="col">Applies to</th><th scope="col">Indicative price</th></tr></thead>
                <tbody>{price.lines.map((p, i) => <tr key={i}><td>{BASIS_OPTION[p.pricing_basis] || p.pricing_basis}</td><td>{p.customer_segment === 'both' ? 'Everyone' : p.customer_segment === 'residential' ? 'Homes' : 'Businesses'}</td>
                  <td><b>{priceLine(p)}</b>{p.minimum_charge && Number(p.minimum_charge) > 0 && <small>Minimum charge {money(p.currency, p.minimum_charge)}</small>}{p.varies_by_branch && <small>Rates can differ by branch</small>}</td></tr>)}</tbody></table>
              <p className="mgt-note">These are indicative starting prices from MGT’s approved rates (per {price.lines.map(unitText).filter((x, i, a) => a.indexOf(x) === i).join(', ')}). Your booking shows a calculated estimate from the details you enter; the confirmed charge is set when MGT confirms the booking, and your final invoice follows the completed service.</p>
              {price.needsAssessment && <p className="mgt-note">Some work for this service needs an assessment ({quoteBases.map(b => BASIS_OPTION[b].toLowerCase()).join('; ')}). For that work MGT prepares a quote for your approval before anything is charged.</p>}
            </> : price.kind === 'quote' ? <p>This service is priced individually. Share your requirements and MGT will assess them and send you a quotation to approve. Nothing is booked or charged until you accept the quote.</p>
              : <p>Your price is calculated by MGT’s pricing service from the approved rates for this service once you enter the details (for example weight, items, rooms or area) in the booking form. {quoteBases.length > 0 && 'Where the work needs an assessment, you can request a quote instead.'}</p>}
            <Link to="/pricing" className="mgt-text-link">How pricing works <Icon.arrow /></Link>
          </article>
          {!!c.preparation?.length && <article className="mgt-detail-block"><h2>Before your service</h2><ul className="mgt-check-list">{c.preparation.map(x => <li key={x}><Icon.check />{x}</li>)}</ul></article>}
          {!!c.faqs?.length && <article className="mgt-detail-block"><h2>Frequently asked questions</h2>
            <div className="mgt-faq">{c.faqs.map(f => <details key={f.question}><summary>{f.question}</summary><p>{f.answer}</p></details>)}</div></article>}
        </div>
        <aside className="mgt-detail-aside" aria-label="Availability">
          <div className="mgt-aside-card"><h2>Availability</h2>
            <p className="mgt-aside-meta"><b>Who it’s for:</b> {audienceText(service)}</p>
            <ul className="mgt-mode-list">{service.fulfilment_modes.map(m => {
              const a = service.availability[m];
              return <li key={m} className={a?.available ? 'is-on' : 'is-off'}>
                <b>{MODE_LABEL[m]}</b><span>{a?.available ? MODE_HELP[m] : 'Not currently available online.'}</span>
                {a?.available && m !== 'branch_dropoff' && zoneNames(m).length > 0 && <small>Areas: {zoneNames(m).join(', ')}</small>}
                {a?.available && m === 'branch_dropoff' && <small>{a.branches} participating {a.branches === 1 ? 'branch' : 'branches'}</small>}
              </li>;
            })}</ul>
            <p className="mgt-note">Coverage for your exact address is confirmed during booking.</p>
            {canBook && <Link to={bookPath(service)} className="mgt-btn mgt-btn-primary mgt-btn-block">Book This Service</Link>}
            {service.quote_request_enabled && <Link to={bookPath(service, 'quote')} className="mgt-btn mgt-btn-ghost mgt-btn-block">Request a Quote</Link>}
          </div>
        </aside>
      </div>
    </section>

    {related.length > 0 && <section className="mgt-section mgt-section-tint"><div className="mgt-container">
      <header className="mgt-sec-head is-split"><div><p className="mgt-kicker">Related services</p><h2>You may also need</h2></div><Link to={familyPath} className="mgt-text-link">All {FAMILY_LABEL[service.service_family].toLowerCase()} services <Icon.arrow /></Link></header>
      <div className="mgt-svc-grid">{related.map(s => <ServiceCard key={s.id} service={s} />)}</div></div></section>}
  </>;
}

export function ServiceUnavailablePage() {
  return <section className="mgt-section"><div className="mgt-container mgt-narrow mgt-empty-state">
    <Icon.sparkle /><h1>This service isn’t available online</h1>
    <p>It may be paused, not yet published, or no longer offered for new bookings. Existing bookings are not affected.</p>
    <div className="mgt-hero-ctas is-center"><Link to="/services" className="mgt-btn mgt-btn-primary">Browse available services</Link><Link to="/contact" className="mgt-btn mgt-btn-ghost">Contact MGT</Link></div>
  </div></section>;
}

// ------------------------------------------------------------------ pricing
export function PricingPage({ services, loaded }: { services: PublicService[]; loaded: boolean }) {
  const groups = (['laundry', 'cleaning'] as const).map(f => ({ f, items: services.filter(s => s.service_family === f) }));
  return <>
    <section className="mgt-page-hero"><div className="mgt-container mgt-narrow-left">
      <p className="mgt-kicker">Pricing</p><h1>Clear pricing, from approved rates</h1>
      <p className="mgt-lead">Every MGT price comes from the rates MGT has approved for each service. Some services are priced by weight, item, room, area or time; others need an assessment and a written quote.</p>
    </div></section>
    <section className="mgt-section"><div className="mgt-container">
      <header className="mgt-sec-head"><h2>What each price means</h2></header>
      <ol className="mgt-price-stages">
        <li><b>Indicative price</b><p>A starting rate shown on this website, such as “From KES … per kg”. It helps you compare services; it is not a charge.</p></li>
        <li><b>Calculated estimate</b><p>Calculated by MGT’s pricing service from your booking details and the current approved rates. It is re-checked when you submit.</p></li>
        <li><b>Approved quotation</b><p>For work that needs assessment. MGT prepares a quote and nothing proceeds until you approve it.</p></li>
        <li><b>Confirmed booking charge</b><p>Set when MGT confirms your booking against the estimate or the quote you approved.</p></li>
        <li><b>Final invoice</b><p>Issued for the completed service and shown with payments in your account. Amounts are in Kenyan shillings (KES).</p></li>
      </ol>
    </div></section>
    <section className="mgt-section mgt-section-tint"><div className="mgt-container">
      <header className="mgt-sec-head"><h2>Service prices</h2><p>Prices appear here once MGT publishes approved rates for a service. Where no rate is shown, your price is calculated during booking or given in a quote.</p></header>
      {!loaded ? <div className="mgt-skeleton-grid"><span /><span /></div> : !services.length ? <EmptyCatalogue compact /> :
        groups.filter(g => g.items.length).map(g => <div key={g.f} className="mgt-price-group"><h3>{FAMILY_LABEL[g.f]}</h3>
          <ul className="mgt-price-rows">{g.items.map(s => <li key={s.id}>
            <div><Link to={servicePath(s)}>{s.name}</Link><small>{audienceText(s)}</small></div>
            <PriceTag service={s} />
            <Link to={priceSummary(s).kind === 'quote' || !s.bookable ? bookPath(s, 'quote') : bookPath(s)} className="mgt-btn mgt-btn-ghost mgt-btn-sm">{priceSummary(s).kind === 'quote' || !s.bookable ? 'Request a Quote' : 'Book'}</Link>
          </li>)}</ul></div>)}
    </div></section>
  </>;
}

