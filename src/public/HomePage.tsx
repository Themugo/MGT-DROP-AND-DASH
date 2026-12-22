import type { PublicService } from './catalogue';
import { homeImages } from '../images';
import { HeroSlider } from './HeroSlider';
import type { Slide } from './HeroSlider';
import { Icon } from './Illustrations';
import { Link } from './SiteChrome';
import { ServiceCard } from './ServiceCard';

const available = (services: PublicService[], mode: 'collection_delivery') => services.some(s => s.available_modes.includes(mode));

export function EmptyCatalogue({ compact = false }: { compact?: boolean }) {
  return <div className={`mgt-empty-state ${compact ? 'is-compact' : ''}`}>
    <Icon.sparkle />
    <h3>Services are being prepared for online booking</h3>
    <p>Only services that MGT has approved, verified and made available in a service area are listed here. Please check back soon.</p>
  </div>;
}

const BOOK: [string, string] = ['Book a Service', '/book'];
const heroSlides = (collection: boolean): Slide[] => [
  { ...homeImages.handover, title: 'Laundry Made Easy.', text: 'Drop. Clean. Get It Back. Fresh laundry and careful garment care, without the extra running around.', primary: BOOK, secondary: ['Explore Services', '/services'] },
  { ...homeImages.washing, title: 'Care for Every Load.', text: 'Everyday washing, ironing and garment care, handled through a clear, convenient service journey.', primary: BOOK, secondary: ['Laundry Services', '/laundry'] },
  { ...homeImages.boda, title: 'Pickup That Fits Your Day.', text: collection ? 'Choose collection and delivery where your address is covered.' : 'Check available service options for your area before booking.', primary: BOOK, secondary: ['How It Works', '/how-it-works'] },
  { ...homeImages.office, title: 'Clean Spaces. Better Workdays.', text: 'Explore residential, office and commercial cleaning services from one place.', primary: ['Explore Cleaning', '/cleaning'], secondary: ['Commercial Services', '/commercial'] },
];

const highlights = [
  { icon: Icon.sparkle, title: 'Laundry & garment care', text: 'Everyday laundry, ironing and specialist care.' },
  { icon: Icon.truck, title: 'Collection & delivery', text: 'Pickup options are shown when your address is covered.' },
  { icon: Icon.homeBuilding, title: 'Home & office cleaning', text: 'Cleaning options for households and workplaces.' },
];

const steps = [
  ['Choose a service', 'Select laundry or cleaning and review the details.'],
  ['Book or request a quote', 'Choose an available option and send your request.'],
  ['MGT takes it from here', 'Follow the request and updates in your account.'],
];

export function HomePage({ services, loaded }: { services: PublicService[]; loaded: boolean }) {
  const priority = (name: string) => {
    const n = name.toLowerCase();
    if (/wash.*fold|fold.*wash/.test(n)) return 0;
    if (/wash.*iron|iron.*wash/.test(n)) return 1;
    if (/dry clean/.test(n)) return 2;
    if (/residential.*clean|standard.*clean/.test(n)) return 0;
    if (/office clean/.test(n)) return 1;
    if (/commercial.*clean|premises.*clean/.test(n)) return 2;
    return 10;
  };
  const featured = [
    ...services.filter(s => s.service_family === 'laundry').sort((a,b) => priority(a.name)-priority(b.name)).slice(0,3),
    ...services.filter(s => s.service_family === 'cleaning').sort((a,b) => priority(a.name)-priority(b.name)).slice(0,3),
  ];
  return <div className="mgt-home1">
    <HeroSlider slides={heroSlides(available(services, 'collection_delivery'))} />

    <section className="mgt-home-highlights mgt-container" aria-label="MGT services at a glance">
      {highlights.map(({ icon: ItemIcon, title, text }) => <article key={title}><span className="mgt-home-highlight-icon"><ItemIcon /></span><div><b>{title}</b><p>{text}</p></div></article>)}
    </section>

    <section className="mgt-home-services mgt-container" aria-labelledby="mgt-home-services-title">
      <header className="mgt-home-section-head"><div><p className="mgt-kicker">What we do</p><h2 id="mgt-home-services-title">Services made simple</h2><p>Choose the service you need, check the details and book online.</p></div><Link to="/services" className="mgt-text-link">View all services <Icon.arrow /></Link></header>
      {!loaded ? <div className="mgt-skeleton-grid" aria-busy="true"><span /><span /><span /></div>
        : !featured.length ? <EmptyCatalogue compact />
          : <div className="mgt-svc-grid mgt-home-service-grid">{featured.map(service => <ServiceCard key={service.id} service={service} compact />)}</div>}
    </section>

    <section className="mgt-home-process" aria-labelledby="mgt-home-process-title"><div className="mgt-container"><header className="mgt-home-section-head"><div><p className="mgt-kicker">Simple process</p><h2 id="mgt-home-process-title">How It Works</h2></div><Link to="/how-it-works" className="mgt-text-link">See the full process <Icon.arrow /></Link></header>
      <ol>{steps.map(([title, text], i) => <li key={title}><span className="mgt-home-step-no">{i + 1}</span><div><b>{title}</b><p>{text}</p></div>{i < steps.length - 1 && <Icon.arrow />}</li>)}</ol>
    </div></section>

    <section className="mgt-home-action"><div className="mgt-container"><div><p className="mgt-kicker is-light">Need help choosing?</p><h2>Tell us what you need cleaned.</h2><p>Start a booking or send an enquiry. MGT will guide you to the right next step.</p></div><div className="mgt-hs-ctas"><Link to="/book" className="mgt-btn mgt-btn-primary">Book a Service</Link><Link to="/contact" className="mgt-btn mgt-btn-light">Make an Enquiry</Link></div></div></section>
  </div>;
}
