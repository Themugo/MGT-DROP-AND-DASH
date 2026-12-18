import type { ReactNode } from 'react';

type PublicService = {
  id: string; code: string; name: string; description: string; service_family: 'laundry' | 'cleaning';
  customer_segment: string; pricing_basis: string[]; quote_request_enabled: boolean; bookable: boolean; fulfilment_modes: string[];
};
type PublicPage = 'home' | 'services' | 'pricing' | 'how' | 'contact' | 'service-detail';
type Props = {
  page: PublicPage;
  services: PublicService[];
  detailSlug: string;
  signInPanel: ReactNode;
  onNavigate: (path: string, page: PublicPage) => void;
  onOpenService: (service: PublicService) => void;
  onStartRequest: (service: PublicService, intent: 'booking' | 'quote') => void;
};
const slugify = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const fmt = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());

function ServiceCards({ services, onOpenService }: { services: PublicService[]; onOpenService: Props['onOpenService'] }) {
  if (!services.length) return <div className="mgt-public-empty"><b>No services are publicly available yet.</b><p>Services appear here only after operational readiness, coverage and public availability have been approved.</p></div>;
  return <div className="mgt-service-grid mgt-public-service-grid">{services.map((service, index) => <article className="mgt-service-card mgt-public-service-card" key={service.id}>
    <span className={`mgt-service-symbol symbol-${index % 4}`}>{service.service_family === 'laundry' ? '✧' : '⌂'}</span>
    <span className="mgt-tag">{fmt(service.service_family)}</span><h3>{service.name}</h3><p>{service.description}</p>
    <small>{service.fulfilment_modes.map(fmt).join(' · ')}</small><button className="mgt-inline-link" onClick={() => onOpenService(service)}>Service details <span>→</span></button>
  </article>)}</div>;
}

export default function PublicWebsite({ page, services, detailSlug, signInPanel, onNavigate, onOpenService, onStartRequest }: Props) {
  const laundry = services.filter(s => s.service_family === 'laundry');
  const cleaning = services.filter(s => s.service_family === 'cleaning');
  const detail = services.find(s => slugify(s.code) === detailSlug);
  return <div className="mgt-public-page">
    {page === 'home' && <>
      <section className="mgt-hero-public">
        <div className="mgt-hero-copy"><p className="mgt-public-kicker">LAUNDRY CARE · HOME & WORKPLACE CLEANING</p><h1>More time for life.<br/><em>We’ll handle the clean.</em></h1><p>Thoughtful laundry and cleaning services for homes, offices and commercial spaces. Choose what you need and let MGT take care of the details.</p>
          <div className="mgt-hero-actions"><button className="mgt-button mgt-button-light" onClick={() => onNavigate('/services', 'services')}>Explore our services <span>↗</span></button><button className="mgt-hero-link" onClick={() => onNavigate('/how-it-works', 'how')}>How it works <span>→</span></button></div>
          <div className="mgt-hero-proof"><span><b>01</b> Laundry care</span><span><b>02</b> Home cleaning</span><span><b>03</b> Commercial care</span></div>
        </div>
        <div className="mgt-hero-art" aria-label="Illustration of freshly cleaned laundry and a tidy home"><div className="mgt-art-sun"/><div className="mgt-art-window"><i/><i/><i/><i/></div><div className="mgt-art-basket"><span/><span/><span/><b>MGT</b></div><div className="mgt-art-towel towel-one"/><div className="mgt-art-towel towel-two"/><div className="mgt-art-leaf leaf-one">✦</div><div className="mgt-art-leaf leaf-two">✧</div><div className="mgt-art-caption"><b>Fresh feels good.</b><small>Care in every detail.</small></div></div>
      </section>
      <section className="mgt-public-intro"><div><p className="mgt-public-kicker">THE MGT DIFFERENCE</p><h2>Everyday care,<br/>made a little easier.</h2></div><p>From the clothes you wear every day to the spaces where life and business happen, MGT brings laundry and cleaning services together in one simple place.</p></section>
      <section className="mgt-category-feature-grid">
        <article className="mgt-category-feature laundry-feature"><div className="mgt-category-visual laundry-visual"><span className="fabric fabric-a"/><span className="fabric fabric-b"/><span className="fabric fabric-c"/><span className="visual-spark">✦</span></div><div className="mgt-category-content"><p className="mgt-public-kicker">01 / LAUNDRY</p><h2>Fresh clothes.<br/>Less on your list.</h2><p>Everyday garment care, specialist treatments and laundry support for businesses.</p><button className="mgt-inline-link" onClick={() => onNavigate('/services', 'services')}>Explore laundry services <span>→</span></button><small>{laundry.length} currently published services</small></div></article>
        <article className="mgt-category-feature cleaning-feature"><div className="mgt-category-visual cleaning-visual"><span className="cleaning-window"/><span className="cleaning-bottle"/><span className="cleaning-cloth"/><span className="visual-spark">✦</span></div><div className="mgt-category-content"><p className="mgt-public-kicker">02 / CLEANING</p><h2>Spaces that feel<br/>good to come home to.</h2><p>Residential, office and commercial cleaning shaped around the space and the work required.</p><button className="mgt-inline-link" onClick={() => onNavigate('/services', 'services')}>Explore cleaning services <span>→</span></button><small>{cleaning.length} currently published services</small></div></article>
      </section>
      <section className="mgt-home-services"><div className="mgt-public-section-head"><div><p className="mgt-public-kicker">SERVICES AVAILABLE NOW</p><h2>Find the care you need.</h2></div><button className="mgt-inline-link" onClick={() => onNavigate('/services', 'services')}>View all services <span>→</span></button></div><ServiceCards services={services.slice(0, 6)} onOpenService={onOpenService}/></section>
      <section className="mgt-how-strip"><div><p className="mgt-public-kicker">SIMPLE FROM THE START</p><h2>Good care, in<br/>three simple steps.</h2></div><div className="mgt-how-steps"><article><b>01</b><h3>Choose your service</h3><p>Explore the catalogue and select the laundry or cleaning service that fits.</p></article><article><b>02</b><h3>Share the details</h3><p>Tell us what you need. We’ll confirm the right price or prepare a quotation.</p></article><article><b>03</b><h3>We take it from here</h3><p>Follow your request through your MGT account as the service progresses.</p></article></div></section>
      <section className="mgt-public-cta"><div><p className="mgt-public-kicker">READY WHEN YOU ARE</p><h2>Let’s make room<br/>for what matters.</h2></div><button className="mgt-button mgt-button-light" onClick={() => onNavigate('/services', 'services')}>Choose a service <span>↗</span></button></section>
      <section className="mgt-auth-public" id="signin"><div><p className="mgt-public-kicker">YOUR MGT ACCOUNT</p><h2>Keep everything<br/>in one place.</h2><p>Create an account to request services, manage your addresses and follow bookings and quotations.</p></div>{signInPanel}</section>
    </>}

    {page === 'services' && <div className="mgt-public-subpage"><section className="mgt-subpage-hero"><p className="mgt-public-kicker">THE MGT SERVICE CATALOGUE</p><h1>Care for clothes.<br/><em>Care for spaces.</em></h1><p>Explore the services currently published by MGT. Public availability reflects approved operational readiness and service coverage.</p></section>
      <section className="mgt-catalogue-section"><div className="mgt-public-section-head"><div><p className="mgt-public-kicker">01 / LAUNDRY CARE</p><h2>Laundry services</h2></div><span className="mgt-count">{laundry.length} published</span></div><ServiceCards services={laundry} onOpenService={onOpenService}/></section>
      <section className="mgt-catalogue-section"><div className="mgt-public-section-head"><div><p className="mgt-public-kicker">02 / SPACE CARE</p><h2>Cleaning services</h2></div><span className="mgt-count">{cleaning.length} published</span></div><ServiceCards services={cleaning} onOpenService={onOpenService}/></section>
      <section className="mgt-public-cta"><div><p className="mgt-public-kicker">NOT SURE WHAT YOU NEED?</p><h2>Tell us a little<br/>about the job.</h2></div><button className="mgt-button mgt-button-light" onClick={() => onNavigate('/contact', 'contact')}>Get in touch <span>↗</span></button></section>
    </div>}

    {page === 'service-detail' && <div className="mgt-public-subpage">{detail ? <>
      <section className="mgt-subpage-hero mgt-detail-hero"><button className="mgt-breadcrumb-link" onClick={() => onNavigate('/services', 'services')}>← All services</button><p className="mgt-public-kicker">{fmt(detail.service_family)} / SERVICE DETAILS</p><h1>{detail.name}</h1><p>{detail.description}</p><div className="mgt-detail-meta"><span>{fmt(detail.customer_segment)} customers</span><span>{detail.fulfilment_modes.map(fmt).join(' · ')}</span></div><div className="mgt-hero-actions">{detail.bookable && <button className="mgt-button" onClick={() => onStartRequest(detail, 'booking')}>Start a booking <span>↗</span></button>}{detail.quote_request_enabled && <button className="mgt-button subtle" onClick={() => onStartRequest(detail, 'quote')}>Request a quotation <span>↗</span></button>}</div></section>
      <section className="mgt-detail-grid"><article className="mgt-panel"><p className="mgt-public-kicker">SERVICE OVERVIEW</p><h2>What to expect</h2><p>{detail.description}</p><p>Service scope and fulfilment are confirmed as part of your request. Any special handling or site requirements can be included in the instructions for the MGT team.</p></article><article className="mgt-panel"><p className="mgt-public-kicker">PRICING APPROACH</p><h2>{detail.pricing_basis.some(x => ['site_quote','hybrid','recurring_package'].includes(x)) ? 'Quotation or tailored pricing' : 'Configured service pricing'}</h2><p>Pricing is based on the configured service method: {detail.pricing_basis.map(fmt).join(', ')}.</p><p>Where a current price rule is available, the final estimate is calculated by MGT’s pricing service after the relevant service details are provided. If assessment is required, MGT will prepare a quotation.</p><button className="mgt-inline-link" onClick={() => onNavigate('/pricing', 'pricing')}>Understand pricing <span>→</span></button></article></section>
      <section className="mgt-detail-next"><div><p className="mgt-public-kicker">NEXT STEP</p><h2>Ready to arrange this service?</h2><p>Sign in or create an account to submit your request and follow it from your MGT account.</p></div><button className="mgt-button" onClick={() => onStartRequest(detail, detail.quote_request_enabled && !detail.bookable ? 'quote' : 'booking')}>{detail.quote_request_enabled && !detail.bookable ? 'Request a quotation' : 'Continue to booking'} <span>↗</span></button></section>
    </> : <section className="mgt-public-empty"><b>This service is not currently published.</b><p>It may be paused, not yet approved for public availability, or no longer available for new requests.</p><button className="mgt-button" onClick={() => onNavigate('/services', 'services')}>Return to services</button></section>}</div>}

    {page === 'pricing' && <div className="mgt-public-subpage"><section className="mgt-subpage-hero"><p className="mgt-public-kicker">CLEAR, SERVICE-BASED PRICING</p><h1>Know what shapes<br/><em>your service price.</em></h1><p>MGT pricing depends on the service, quantity, service area and any special requirements. We confirm prices using the active pricing rules for your request.</p></section>
      <section className="mgt-pricing-method-grid"><article><span>01</span><h2>Measured services</h2><p>Some services are priced by weight, item, garment, room, area or time, depending on the configured service basis.</p></article><article><span>02</span><h2>Packages and fixed work</h2><p>Where an approved fixed package applies, its configured price is used for the relevant service and customer segment.</p></article><article><span>03</span><h2>Assessment and quotation</h2><p>Site-specific, hybrid and specialist work may require a scope review before MGT can confirm a price.</p></article></section>
      <section className="mgt-pricing-note"><div><p className="mgt-public-kicker">NO GUESSWORK</p><h2>Your estimate is calculated<br/>from approved MGT rates.</h2><p>We do not publish made-up starting prices. When you sign in and provide the required service details, the pricing service checks the current effective rules. If a price is not configured or an assessment is needed, you will be directed to a quotation instead.</p></div><button className="mgt-button" onClick={() => onNavigate('/services', 'services')}>Explore services <span>→</span></button></section>
    </div>}

    {page === 'how' && <div className="mgt-public-subpage"><section className="mgt-subpage-hero"><p className="mgt-public-kicker">HOW MGT WORKS</p><h1>Simple steps.<br/><em>Thoughtful service.</em></h1><p>From choosing a service to following your request, the process is designed to be clear and straightforward.</p></section>
      <section className="mgt-process-list"><article><b>01</b><div><h2>Choose the right service</h2><p>Browse laundry and cleaning services and open the details for the service that matches your needs.</p></div></article><article><b>02</b><div><h2>Share your requirements</h2><p>Choose the available fulfilment method, provide the requested details and include any special instructions.</p></div></article><article><b>03</b><div><h2>Review the price or quotation</h2><p>Where an approved price rule applies, MGT calculates an estimate. Services requiring assessment follow the quotation process.</p></div></article><article><b>04</b><div><h2>Track your request</h2><p>Use your MGT account to review booking updates, quotations, invoices and notifications.</p></div></article></section>
      <section className="mgt-public-cta"><div><p className="mgt-public-kicker">START WITH WHAT YOU NEED</p><h2>Find your service.</h2></div><button className="mgt-button mgt-button-light" onClick={() => onNavigate('/services', 'services')}>Browse services <span>↗</span></button></section>
    </div>}

    {page === 'contact' && <div className="mgt-public-subpage"><section className="mgt-subpage-hero"><p className="mgt-public-kicker">CONTACT MGT</p><h1>Let’s talk about<br/><em>what you need.</em></h1><p>Choose a service and share your requirements through the MGT request process. For a general enquiry, sign in or create an account and send your service details.</p></section>
      <section className="mgt-contact-grid"><article><p className="mgt-public-kicker">SERVICE ENQUIRIES</p><h2>Start with the service catalogue.</h2><p>For service-specific questions, open the relevant service and submit a booking or quotation request. This keeps your enquiry connected to the correct service workflow.</p><button className="mgt-button" onClick={() => onNavigate('/services', 'services')}>Explore services</button></article><article><p className="mgt-public-kicker">CUSTOMER SUPPORT</p><h2>Your account keeps it together.</h2><p>Once registered, you can manage addresses and follow your bookings, quotations, invoices and MGT notifications in one place.</p><button className="mgt-button subtle" onClick={() => onNavigate('/#signin', 'home')}>Sign in / register</button></article></section>
    </div>}
  </div>;
}
