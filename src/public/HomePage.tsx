import type { PublicService } from './catalogue';
import { homeImages } from '../images';
import { HeroSlider } from './HeroSlider';
import type { Slide } from './HeroSlider';
import { Icon, Scene } from './Illustrations';
import { Link } from './SiteChrome';
import { ServiceCard } from './ServiceCard';

const available = (services: PublicService[], mode: 'collection_delivery' | 'branch_dropoff' | 'onsite') => services.some(s => s.available_modes.includes(mode));

export function EmptyCatalogue({ compact = false }: { compact?: boolean }) {
  return <div className={`mgt-empty-state ${compact ? 'is-compact' : ''}`}>
    <Icon.sparkle />
    <h3>Services are being prepared for online booking</h3>
    <p>Only services that MGT has approved, verified and made available in a service area are listed here. Please check back soon.</p>
  </div>;
}

const BOOK: [string, string] = ['Book a Service', '/book'];
const heroSlides = (collection: boolean): Slide[] => [
  { ...homeImages.heroHandover, title: 'Drop it off. We do the rest.', text: 'Laundry and cleaning for homes and businesses.', primary: BOOK, secondary: ['Explore Services', '/services'] },
  { ...homeImages.heroTowels, title: 'Fresh clothes. Ready to go.', text: 'Washing and folding, so you get your time back.', primary: BOOK, secondary: ['See laundry services', '/laundry'] },
  { ...homeImages.heroWasher, title: 'Professional care for every garment.', text: 'Tell us what needs special attention.', primary: ['Make an Enquiry', '/contact'], secondary: ['How It Works', '/how-it-works'] },
  { ...homeImages.heroBedding, title: collection ? 'Laundry care, delivered to your door.' : 'Care for home and business linen.',
    text: collection ? 'Collection and delivery in covered areas.' : 'See the options for your area when you book.', primary: BOOK, secondary: ['Commercial services', '/commercial'] },
];

type Card = { title: string; text: string; to: string; action: string; image?: { src: string; alt: string }; scene?: 'folded' | 'home' | 'office' };
const serviceCards: Card[] = [
  { title: 'Wash & Fold', text: 'Everyday washing, dried and folded.', to: '/laundry', action: 'See laundry', image: homeImages.washFold },
  { title: 'Wash, Dry & Iron', text: 'Washed, dried and pressed ready to wear.', to: '/laundry', action: 'See laundry', image: homeImages.washIron },
  { title: 'Dry Cleaning', text: 'For garments that need more than a wash.', to: '/laundry', action: 'See laundry', scene: 'folded' },
  { title: 'Pickup & Delivery', text: 'Available for selected services and areas.', to: '/how-it-works', action: 'How it works', image: homeImages.delivery },
  { title: 'Residential Cleaning', text: 'Standard, deep and move-in or move-out cleaning.', to: '/residential', action: 'Book for Your Home', scene: 'home' },
  { title: 'Commercial Cleaning', text: 'Offices and business premises.', to: '/commercial', action: 'Book for Your Business', scene: 'office' },
];

export function HomePage({ services, loaded }: { services: PublicService[]; loaded: boolean }) {
  const collection = available(services, 'collection_delivery');
  const featured = [...services].sort((a, b) => Number(b.bookable) - Number(a.bookable)).slice(0, 6);

  return <>
    {/* A — Hero slider */}
    <HeroSlider slides={heroSlides(collection)} />

    {/* B — Service advantages */}
    <section className="mgt-advantages" aria-label="Why customers choose MGT">
      <div className="mgt-container mgt-adv-grid">
        <article><span className="mgt-icon-badge"><Icon.truck /></span><div>
          <h2>{collection ? 'Convenient Collection & Delivery' : 'Convenient Service Options'}</h2>
          <p>{collection ? 'Schedule a collection in covered areas and get your laundry returned to your door.' : 'Choose the collection, drop-off or on-site option available for your service and area when you book.'}</p>
        </div></article>
        <article><span className="mgt-icon-badge"><Icon.homeBuilding /></span><div><h2>Residential &amp; Commercial</h2><p>Laundry and cleaning for households, offices and business premises.</p></div></article>
        <article><span className="mgt-icon-badge"><Icon.care /></span><div><h2>Careful Handling</h2><p>Every order moves through intake, processing and quality checks before it is returned.</p></div></article>
        <article><span className="mgt-icon-badge"><Icon.shield /></span><div><h2>Reliable Service</h2><p>Clear confirmations and status updates you can follow from your MGT account.</p></div></article>
      </div>
    </section>

    {/* C — Services */}
    <section className="mgt-section" aria-labelledby="categories-title">
      <div className="mgt-container">
        <header className="mgt-sec-head"><h2 id="categories-title">Laundry and cleaning services</h2></header>
        <div className="mgt-six">{serviceCards.map(c => <article key={c.title}>
          <div className="mgt-six-media">{c.image ? <img src={c.image.src} alt={c.image.alt} loading="lazy" /> : <Scene name={c.scene!} />}</div>
          <div><h3>{c.title}</h3><p>{c.text}</p><Link to={c.to} className="mgt-text-link">{c.action} <Icon.arrow /></Link></div>
        </article>)}</div>
      </div>
    </section>

    {/* F — Featured services (backend) */}
    <section className="mgt-section mgt-section-tint" aria-labelledby="featured-title">
      <div className="mgt-container">
        <header className="mgt-sec-head is-split"><div><p className="mgt-kicker">Featured services</p><h2 id="featured-title">Book a service today</h2></div>
          <Link to="/services" className="mgt-text-link">View all services <Icon.arrow /></Link></header>
        {!loaded ? <div className="mgt-skeleton-grid" aria-busy="true" aria-label="Loading services"><span /><span /><span /></div>
          : featured.length ? <div className="mgt-svc-grid">{featured.map(s => <ServiceCard key={s.id} service={s} />)}</div> : <EmptyCatalogue compact />}
      </div>
    </section>

    {/* E — How it works */}
    <section className="mgt-section" aria-labelledby="how-title">
      <div className="mgt-container">
        <header className="mgt-sec-head"><p className="mgt-kicker">How it works</p><h2 id="how-title">Three simple steps</h2></header>
        <ol className="mgt-steps">
          <li><span className="mgt-step-no">1</span><span className="mgt-icon-badge"><Icon.search /></span><h3>Choose a service</h3><p>Browse laundry or cleaning services, check what is included and see how each one is priced.</p></li>
          <li><span className="mgt-step-no">2</span><span className="mgt-icon-badge"><Icon.calendar /></span><h3>Schedule collection or cleaning</h3><p>Pick collection, drop-off or on-site service where available, choose an open time and confirm your details.</p></li>
          <li><span className="mgt-step-no">3</span><span className="mgt-icon-badge"><Icon.sparkle /></span><h3>Relax while MGT takes care of it</h3><p>MGT confirms your request and keeps you updated. Follow progress, quotes and invoices in your account.</p></li>
        </ol>
        <p className="mgt-center"><Link to="/how-it-works" className="mgt-text-link">See the full process <Icon.arrow /></Link></p>
      </div>
    </section>

    {/* About */}
    <section className="mgt-section mgt-section-tint" aria-labelledby="about-title">
      <div className="mgt-container mgt-about">
        <img src={homeImages.about.src} alt={homeImages.about.alt} loading="lazy" />
        <div><h2 id="about-title">About MGT Drop &amp; Dash</h2>
          <p>MGT provides laundry and cleaning services for households, offices and business premises. Book online and follow each request from your account.</p>
          <Link to="/about" className="mgt-btn mgt-btn-primary">About MGT</Link></div>
      </div>
    </section>

    {/* G — Service confidence */}
    <section className="mgt-section mgt-confidence" aria-labelledby="confidence-title">
      <div className="mgt-container mgt-confidence-grid">
        <div><p className="mgt-kicker is-light">Why choose us</p><h2 id="confidence-title">Professional care, clearly communicated</h2>
          <p>MGT runs every request through the same structured process, so you always know what is happening and what it will cost.</p>
          </div>
        <ul className="mgt-confidence-list">
          <li><Icon.care /><div><h3>Professional handling</h3><p>Orders are received, processed and inspected in defined stages, with any rework tracked until it is right.</p></div></li>
          <li><Icon.chat /><div><h3>Clear service communication</h3><p>You receive confirmations and status updates, and can raise a support request from your account at any time.</p></div></li>
          <li><Icon.calendar /><div><h3>Convenient scheduling</h3><p>Choose from open service times. Capacity is reserved for you when MGT confirms the booking.</p></div></li>
          <li><Icon.list /><div><h3>Transparent pricing</h3><p>Prices come from MGT’s approved rates. Work that needs assessment gets a written quote for your approval first.</p></div></li>
        </ul>
      </div>
    </section>

    {/* H — Final CTA */}
    <section className="mgt-final-cta" aria-labelledby="cta-title">
      <div className="mgt-container mgt-final-cta-inner">
        <div><h2 id="cta-title">Ready for a Fresher Day?</h2><p>Book your laundry or cleaning service today.</p></div>
        <div className="mgt-hs-ctas"><Link to="/book" className="mgt-btn mgt-btn-light mgt-btn-lg">Book Now <Icon.arrow /></Link><Link to="/contact" className="mgt-btn mgt-btn-light mgt-btn-lg">Make an Enquiry</Link></div>
      </div>
    </section>
  </>;
}
