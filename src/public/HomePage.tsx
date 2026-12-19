import type { PublicService } from './catalogue';
import { servesSegment } from './catalogue';
import { HeroIllustration, Icon, Scene } from './Illustrations';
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

export function HomePage({ services, loaded }: { services: PublicService[]; loaded: boolean }) {
  const collection = available(services, 'collection_delivery');
  const featured = [...services].sort((a, b) => Number(b.bookable) - Number(a.bookable)).slice(0, 6);
  const laundryCount = services.filter(s => s.service_family === 'laundry').length;
  const cleaningCount = services.filter(s => s.service_family === 'cleaning').length;
  const residentialCount = services.filter(s => servesSegment(s, 'residential')).length;
  const commercialCount = services.filter(s => servesSegment(s, 'commercial')).length;

  return <>
    {/* A — Hero */}
    <section className="mgt-home-hero" aria-labelledby="hero-title">
      <div className="mgt-container mgt-hero-grid">
        <div className="mgt-home-hero-copy">
          <p className="mgt-eyebrow-pill"><Icon.sparkle />Laundry · Residential cleaning · Commercial cleaning</p>
          <h1 id="hero-title">Laundry &amp; Cleaning, <span>Made Effortless.</span></h1>
          <p className="mgt-lead">{collection
            ? 'Fresh laundry. Spotless spaces. Convenient collection and delivery for homes and businesses.'
            : 'Fresh laundry. Spotless spaces. Professional laundry and cleaning care for homes and businesses.'}</p>
          <div className="mgt-hero-ctas">
            <Link to="/book" className="mgt-btn mgt-btn-primary mgt-btn-lg">Book a Service <Icon.arrow /></Link>
            <Link to="/services" className="mgt-btn mgt-btn-outline mgt-btn-lg">Explore Services</Link>
          </div>
          <ul className="mgt-hero-points">
            <li><Icon.check />Book online in a few steps</li>
            <li><Icon.check />Prices from approved MGT rates</li>
            <li><Icon.check />Track every request in your account</li>
          </ul>
        </div>
        <div className="mgt-home-hero-art"><HeroIllustration /></div>
      </div>
    </section>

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

    {/* C — Main service categories */}
    <section className="mgt-section" aria-labelledby="categories-title">
      <div className="mgt-container">
        <header className="mgt-sec-head"><p className="mgt-kicker">Our services</p><h2 id="categories-title">Two services. One trusted team.</h2>
          <p>Whether it is the clothes you wear or the spaces you live and work in, MGT takes care of the cleaning so you don’t have to.</p></header>
        <div className="mgt-category-grid">
          <article className="mgt-category-card">
            <div className="mgt-category-media"><Scene name="laundry" /></div>
            <div className="mgt-category-body"><p className="mgt-kicker">Laundry services</p><h3>Fresh, folded and ready to wear</h3>
              <p>Everyday washing and folding, ironing, dry cleaning, bulky bedding, stain treatment and delicate care, plus laundry programmes for businesses.</p>
              <div className="mgt-category-foot"><Link to="/laundry" className="mgt-btn mgt-btn-primary">Explore Laundry <Icon.arrow /></Link>{loaded && <span>{laundryCount} available online</span>}</div></div>
          </article>
          <article className="mgt-category-card">
            <div className="mgt-category-media"><Scene name="home" /></div>
            <div className="mgt-category-body"><p className="mgt-kicker">Cleaning services</p><h3>Spotless homes and workplaces</h3>
              <p>Standard and deep cleaning for homes, move-in and move-out cleaning, office and commercial premises cleaning, and specialist fabric care.</p>
              <div className="mgt-category-foot"><Link to="/cleaning" className="mgt-btn mgt-btn-primary">Explore Cleaning <Icon.arrow /></Link>{loaded && <span>{cleaningCount} available online</span>}</div></div>
          </article>
        </div>
      </div>
    </section>

    {/* D — Customer segments */}
    <section className="mgt-section mgt-section-tint" aria-labelledby="segments-title">
      <div className="mgt-container">
        <header className="mgt-sec-head"><p className="mgt-kicker">Who we serve</p><h2 id="segments-title">Care for every kind of space</h2></header>
        <div className="mgt-segment-grid">
          <article className="mgt-segment-card is-residential">
            <div className="mgt-segment-media"><Scene name="folded" /></div>
            <div><h3>Residential</h3><p>For households that want laundry done and homes cleaned without giving up their weekends.</p>
              {loaded && <small>{residentialCount} services for homes</small>}
              <Link to="/residential" className="mgt-btn mgt-btn-primary">Book for Your Home <Icon.arrow /></Link></div>
          </article>
          <article className="mgt-segment-card is-commercial">
            <div className="mgt-segment-media"><Scene name="office" /></div>
            <div><h3>Commercial</h3><p>For offices, workplaces and commercial premises that need dependable laundry and cleaning.</p>
              {loaded && <small>{commercialCount} services for businesses</small>}
              <Link to="/commercial" className="mgt-btn mgt-btn-light">Book for Your Business <Icon.arrow /></Link></div>
          </article>
        </div>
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

    {/* F — Featured services (backend) */}
    <section className="mgt-section mgt-section-tint" aria-labelledby="featured-title">
      <div className="mgt-container">
        <header className="mgt-sec-head is-split"><div><p className="mgt-kicker">Featured services</p><h2 id="featured-title">Book a service today</h2></div>
          <Link to="/services" className="mgt-text-link">View all services <Icon.arrow /></Link></header>
        {!loaded ? <div className="mgt-skeleton-grid" aria-busy="true" aria-label="Loading services"><span /><span /><span /></div>
          : featured.length ? <div className="mgt-svc-grid">{featured.map(s => <ServiceCard key={s.id} service={s} />)}</div> : <EmptyCatalogue compact />}
      </div>
    </section>

    {/* G — Service confidence */}
    <section className="mgt-section mgt-confidence" aria-labelledby="confidence-title">
      <div className="mgt-container mgt-confidence-grid">
        <div><p className="mgt-kicker is-light">Our service approach</p><h2 id="confidence-title">Professional care, clearly communicated</h2>
          <p>MGT runs every request through the same structured process, so you always know what is happening and what it will cost.</p>
          <Link to="/about" className="mgt-btn mgt-btn-light">About MGT</Link></div>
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
        <Link to="/book" className="mgt-btn mgt-btn-light mgt-btn-lg">Book Now <Icon.arrow /></Link>
      </div>
    </section>
  </>;
}
