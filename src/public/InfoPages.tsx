import { contact } from '../contact';
import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/http';
import type { PublicService } from './catalogue';
import { Icon, Scene } from './Illustrations';
import { Link } from './SiteChrome';

export function HowItWorksPage() {
  return <>
    <section className="mgt-page-hero"><div className="mgt-container mgt-page-hero-grid">
      <div><p className="mgt-kicker">How it works</p><h1>From booking to done, step by step</h1>
        <p className="mgt-lead">Booking with MGT takes a few minutes. Here is exactly what happens after you choose a service.</p>
        <div className="mgt-hero-ctas"><Link to="/book" className="mgt-btn mgt-btn-primary">Book a Service</Link><Link to="/services" className="mgt-btn mgt-btn-outline">Explore Services</Link></div></div>
      <div className="mgt-page-hero-art"><Scene name="laundry" /></div>
    </div></section>
    <section className="mgt-section"><div className="mgt-container">
      <ol className="mgt-process">
        <li><span className="mgt-step-no">1</span><div><h2>Choose a service</h2>
          <p>Browse laundry or cleaning services and open a service to see what is included, who it is for, how it is priced and how it can be fulfilled in your area.</p></div></li>
        <li><span className="mgt-step-no">2</span><div><h2>Schedule collection or cleaning</h2>
          <p>Tell us whether the service is for your home or business, choose collection and delivery, branch drop-off or on-site service where available, and pick an open time if one is offered. Add any special instructions.</p>
          <p>Sign in or create a free account so MGT can confirm the request and keep you updated. Collection and on-site services check that your address is inside a covered service area.</p></div></li>
        <li><span className="mgt-step-no">3</span><div><h2>See your price or request a quote</h2>
          <p>For measured services, MGT’s pricing service calculates an estimate from the approved rates and your details. Work that needs an assessment goes to a quote request instead; MGT reviews it and sends you a quote to approve.</p></div></li>
        <li><span className="mgt-step-no">4</span><div><h2>Relax while MGT takes care of it</h2>
          <p>Your request is recorded the moment you submit it and MGT confirms it. Laundry is received, processed and quality-checked; cleaning teams follow a service checklist. You can follow progress, approve quotes, view invoices and contact support from your account.</p></div></li>
      </ol>
    </div></section>
    <section className="mgt-final-cta"><div className="mgt-container mgt-final-cta-inner"><div><h2>Ready for a Fresher Day?</h2><p>Book your laundry or cleaning service today.</p></div><Link to="/book" className="mgt-btn mgt-btn-light mgt-btn-lg">Book Now</Link></div></section>
  </>;
}

export function AboutPage() {
  return <>
    <section className="mgt-page-hero"><div className="mgt-container mgt-page-hero-grid">
      <div><p className="mgt-kicker">About MGT</p><h1>Laundry and cleaning, under one roof</h1>
        <p className="mgt-lead">MGT Drop &amp; Dash Laundry provides laundry and cleaning services for homes and businesses, with online booking and a customer account for every request.</p></div>
      <div className="mgt-page-hero-art"><Scene name="folded" /></div>
    </div></section>
    <section className="mgt-section"><div className="mgt-container mgt-two-col">
      <article><h2>What we do</h2><p>Our laundry services cover everyday washing and folding, ironing, dry cleaning, bulky bedding, stain treatment, delicate garments and laundry programmes for businesses.</p>
        <p>Our cleaning services cover standard and deep cleaning for homes, move-in and move-out cleaning, office and commercial premises cleaning, post-construction cleaning and upholstery, carpet and mattress cleaning.</p>
        <p>Each service is offered online only once MGT has prepared the team, equipment and process for it and opened it in a service area, so what you see here is what you can book.</p></article>
      <article><h2>How we work</h2><ul className="mgt-check-list">
        <li><Icon.check />Prices come from MGT’s approved rates, or from a quote you approve.</li>
        <li><Icon.check />Requests are confirmed by MGT, and capacity is reserved for confirmed bookings.</li>
        <li><Icon.check />Work moves through defined stages with quality checks before it is returned or signed off.</li>
        <li><Icon.check />You can follow progress, invoices and support requests in your account.</li>
      </ul></article>
    </div></section>
  </>;
}

type Branch = { id: string; name: string; address: Record<string, string> | null };
export function ContactPage({ services }: { services: PublicService[] }) {
  const [branches, setBranches] = useState<Branch[]>([]);
  useEffect(() => { apiRequest<{ branches: Branch[] }>('/api/public/branches').then(d => setBranches(d.branches)).catch(() => setBranches([])); }, []);
  const quoteService = services.find(s => s.quote_request_enabled);
  const addressText = (a: Branch['address']) => a ? Object.values(a).filter(v => typeof v === 'string' && v.trim()).join(', ') : '';
  return <>
    <section className="mgt-page-hero"><div className="mgt-container mgt-narrow-left"><p className="mgt-kicker">Contact</p><h1>How can we help?</h1>
      <p className="mgt-lead">The quickest way to reach MGT is through a booking, a quote request or your customer account, so your message goes straight to the right team with the details attached.</p></div></section>
    <section className="mgt-section"><div className="mgt-container mgt-contact-cards">
      <article className="mgt-contact-card"><span className="mgt-icon-badge"><Icon.calendar /></span><h2>Book a service</h2><p>Choose a service, check availability for your area and send your request in a few steps.</p><Link to="/book" className="mgt-btn mgt-btn-primary">Book a Service</Link></article>
      <article className="mgt-contact-card"><span className="mgt-icon-badge"><Icon.list /></span><h2>Request a quote</h2><p>For larger, commercial or specialist work, describe what you need and MGT will prepare a quote for your approval.</p>
        <Link to={quoteService ? `/book/${quoteService.slug}?intent=quote` : '/book?intent=quote'} className="mgt-btn mgt-btn-ghost">Request a Quote</Link></article>
      <article className="mgt-contact-card"><span className="mgt-icon-badge"><Icon.chat /></span><h2>Questions and support</h2><p>Signed-in customers can send a support message about any booking, quote or invoice from the Support tab of their account.</p><Link to="/account" className="mgt-btn mgt-btn-ghost">Go to my account</Link></article>
      <article className="mgt-contact-card"><span className="mgt-icon-badge"><Icon.chat /></span><h2>Call or email us</h2><p><a href={contact.phoneHref}>{contact.phone}</a><br /><a href={contact.emailHref}>{contact.email}</a></p></article>
    </div></section>
    {branches.length > 0 && <section className="mgt-section mgt-section-tint"><div className="mgt-container"><header className="mgt-sec-head"><h2>Our branches</h2></header>
      <ul className="mgt-branch-list">{branches.map(b => <li key={b.id}><Icon.pin /><div><b>{b.name}</b>{addressText(b.address) && <span>{addressText(b.address)}</span>}</div></li>)}</ul></div></section>}
  </>;
}

export function LegalPage({ kind }: { kind: 'privacy' | 'terms' }) {
  const title = kind === 'privacy' ? 'Privacy Policy' : 'Terms of Service';
  return <section className="mgt-section"><div className="mgt-container mgt-narrow">
    <p className="mgt-kicker">Legal</p><h1>{title}</h1>
    <div className="mgt-callout"><Icon.shield /><div><p>MGT’s {title.toLowerCase()} is being finalised and will be published on this page once it has been approved.</p>
      {kind === 'privacy' ? <p>You can review and update your profile, contact preferences and addresses in your account at any time.</p> : <p>Until then, the service, its price or quotation and its schedule are confirmed with you for each booking.</p>}</div></div>
    <p><Link to="/contact" className="mgt-text-link">Questions? Contact MGT <Icon.arrow /></Link></p>
  </div></section>;
}

export function NotFoundPage() {
  return <section className="mgt-section"><div className="mgt-container mgt-narrow mgt-empty-state">
    <Icon.search /><h1>We couldn’t find that page</h1><p>The link may be out of date. You can browse our services or go back to the homepage.</p>
    <div className="mgt-hero-ctas is-center"><Link to="/services" className="mgt-btn mgt-btn-primary">Browse services</Link><Link to="/" className="mgt-btn mgt-btn-ghost">Homepage</Link></div>
  </div></section>;
}
