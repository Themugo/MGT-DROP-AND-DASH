import { useEffect, useRef, useState } from 'react';
import type { PublicService } from './catalogue';
import { servesSegment } from './catalogue';
import { Icon } from './Illustrations';
import { Link } from './SiteChrome';
import { ServiceCard } from './ServiceCard';

type Segment = 'all' | 'residential' | 'commercial';
const PANELS = [
  { to: '/residential', title: 'Home Cleaning', items: ['Residential cleaning', 'Deep cleaning', 'Move-in and move-out cleaning'] },
  { to: '/commercial', title: 'Business Cleaning', items: ['Office cleaning', 'Commercial premises cleaning', 'Workplace cleaning'] },
];
const HEADINGS: Record<Segment, string> = { all: 'Cleaning services', residential: 'Home cleaning services', commercial: 'Business cleaning services' };
const STEPS = ['Choose your cleaning service.', 'Book an available service or request a quote.', 'MGT confirms the arrangements and updates you through your request.'];

/** One cleaning experience. /residential and /commercial open it pre-filtered. */
export function CleaningPage({ initial, services, loaded }: { initial: Segment; services: PublicService[]; loaded: boolean }) {
  const [segment, setSegment] = useState<Segment>(initial);
  const [query, setQuery] = useState('');
  const catalogue = useRef<HTMLElement>(null);
  useEffect(() => { if (initial !== 'all') catalogue.current?.scrollIntoView(); }, [initial]);

  const cleaning = services.filter(s => s.service_family === 'cleaning');
  const q = query.trim().toLowerCase();
  const results = cleaning.filter(s => (segment === 'all' || servesSegment(s, segment))
    && (!q || `${s.name} ${s.description} ${s.content.summary || ''} ${s.category_name}`.toLowerCase().includes(q)));

  const actions = <div className="mgt-clean-ctas">
    <Link to="/book?intent=quote" className="mgt-btn mgt-btn-primary">Request a Quote</Link>
    <Link to="/contact" className="mgt-btn mgt-btn-ghost">Contact MGT</Link>
  </div>;

  return <div className="mgt-clean">
    <section className="mgt-clean-hero"><div className="mgt-container">
      <div>
        <h1>Cleaning made simple. For homes and businesses.</h1>
        <p>Professional cleaning solutions for homes, offices and commercial spaces. Find the service you need and check its availability with MGT.</p>
        <div className="mgt-clean-ctas">
          <button type="button" className="mgt-btn mgt-btn-primary" onClick={() => catalogue.current?.scrollIntoView({ behavior: 'smooth' })}>Explore Cleaning Services</button>
          <Link to="/book?intent=quote" className="mgt-btn mgt-btn-outline">Request a Cleaning Quote</Link>
        </div>
      </div>
      <img src="/images/service-office-cleaning.webp" alt="Professional office cleaning" />
    </div></section>

    <section className="mgt-container mgt-clean-panels" aria-label="Choose your customer type">
      {PANELS.map(p => <Link key={p.to} to={p.to}>
        <h2>{p.title} <Icon.arrow /></h2><p>{p.items.join(' · ')}</p>
      </Link>)}
    </section>

    <section ref={catalogue} className="mgt-container mgt-clean-catalogue" aria-labelledby="clean-catalogue">
      <h2 id="clean-catalogue">{HEADINGS[segment]}</h2>
      {cleaning.length > 0 && <form className="mgt-filters" role="search" aria-label="Filter cleaning services" onSubmit={e => e.preventDefault()}>
        <label className="mgt-search"><Icon.search /><span className="mgt-sr">Search services</span>
          <input type="search" placeholder="Search cleaning services" value={query} onChange={e => setQuery(e.target.value)} maxLength={80} /></label>
        <fieldset className="mgt-chip-group"><legend className="mgt-sr">Customer type</legend>
          {(['all', 'residential', 'commercial'] as const).map(f => <label key={f} className={segment === f ? 'is-on' : ''}><input type="radio" name="segment" checked={segment === f} onChange={() => setSegment(f)} />{f === 'all' ? 'Everyone' : f === 'residential' ? 'Homes' : 'Businesses'}</label>)}
        </fieldset>
      </form>}
      {!loaded ? <div className="mgt-skeleton-grid" aria-busy="true"><span /><span /><span /></div>
        : results.length ? <div className="mgt-svc-grid">{results.map(s => <ServiceCard key={s.id} service={s} showAreas />)}</div>
          : cleaning.length && (q || segment !== 'all') ? <div className="mgt-clean-empty"><p>No cleaning services match your filters.</p>
            <button type="button" className="mgt-btn mgt-btn-ghost" onClick={() => { setQuery(''); setSegment('all'); }}>Clear filters</button></div>
            : <div className="mgt-clean-empty"><p>Online cleaning services are not listed yet. Send MGT your requirements and ask about availability.</p>{actions}</div>}
    </section>

    <section className="mgt-clean-steps" aria-labelledby="clean-how"><div className="mgt-container">
      <h2 id="clean-how">How MGT cleaning works</h2>
      <ol>{STEPS.map((s, i) => <li key={s}><i>{i + 1}</i>{s}</li>)}</ol>
    </div></section>

    <section className="mgt-clean-enquiry"><div className="mgt-container">
      <div><h2>Need cleaning for your home or business?</h2><p>Tell MGT what you need cleaned and the team can guide you towards the right service or quotation process.</p></div>
      {actions}
    </div></section>
  </div>;
}
