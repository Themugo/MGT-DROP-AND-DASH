import type { PublicService } from './catalogue';
import { homeImages } from '../images';
import { HeroSlider } from './HeroSlider';
import type { Slide } from './HeroSlider';
import { Icon } from './Illustrations';
import { Link } from './SiteChrome';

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
  { ...homeImages.handover, title: 'Drop it off. We do the rest.', text: 'Professional laundry and cleaning for homes and businesses.', primary: BOOK, secondary: ['Explore Services', '/services'] },
  { ...homeImages.washing, title: 'Professional care for every garment.', text: 'Careful handling from intake through to quality check.', primary: ['Make an Enquiry', '/contact'], secondary: ['How It Works', '/how-it-works'] },
  { ...homeImages.bedding, title: collection ? 'Laundry care, delivered to your door.' : 'Linen care for homes and businesses.',
    text: collection ? 'Scheduled collection and delivery in covered areas.' : 'Bedding, towels and workplace linen, handled with care.', primary: BOOK, secondary: ['Commercial Services', '/commercial'] },
];

const tiles = [
  { icon: Icon.sparkle, title: 'Wash & Fold', to: '/laundry' },
  { icon: Icon.care, title: 'Wash, Dry & Iron', to: '/laundry' },
  { icon: Icon.shield, title: 'Dry Cleaning', to: '/laundry' },
  { icon: Icon.truck, title: 'Pickup & Delivery', to: '/how-it-works' },
  { icon: Icon.homeBuilding, title: 'Residential Cleaning', to: '/residential' },
  { icon: Icon.list, title: 'Commercial Cleaning', to: '/commercial' },
];

const steps = [
  ['Book', 'Choose a service and an open time.'],
  ['Hand over', 'Collection, drop-off or on-site, where available.'],
  ['We clean', 'Processed and quality-checked.'],
  ['Done', 'Follow progress and invoices in your account.'],
];

export function HomePage({ services }: { services: PublicService[]; loaded: boolean }) {
  return <div className="mgt-home1">
    <HeroSlider slides={heroSlides(available(services, 'collection_delivery'))} />

    <section className="mgt-container mgt-tiles" aria-label="Our services">
      {tiles.map(t => <Link key={t.title} to={t.to} className="mgt-tile"><t.icon /><b>{t.title}</b></Link>)}
    </section>

    <section className="mgt-flow" aria-label="How it works">
      <ol className="mgt-container">{steps.map(([title, text], i) => <li key={title}><i>{i + 1}</i><div><b>{title}</b><span>{text}</span></div></li>)}</ol>
    </section>

    <section className="mgt-cta1" aria-label="Book or enquire">
      <div className="mgt-container"><h2>Ready to book?</h2>
        <div className="mgt-hs-ctas"><Link to="/book" className="mgt-btn mgt-btn-primary">Book Now</Link><Link to="/contact" className="mgt-btn mgt-btn-light">Make an Enquiry</Link></div></div>
    </section>
  </div>;
}
