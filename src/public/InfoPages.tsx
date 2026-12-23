import { contact } from '../contact';
import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/http';
import { Icon, Scene } from './Illustrations';
import { Link } from './SiteChrome';

const HOW_STEPS: [string, string[]][] = [
  ['Choose the service you need', ['Explore our laundry and cleaning services for homes and businesses. Open a service to check what’s included, who it serves, how pricing works and whether it’s available in your area.']],
  ['Tell us what you need', ['Select the service arrangements available to you, such as collection and delivery, branch drop-off or on-site cleaning. Choose an available time where offered, enter your location and add any special instructions.',
    'Sign in or create an account to submit your request and follow its progress. For collection and on-site services, we’ll check that your address is within our service area.']],
  ['Review your price or quotation', ['Where approved rates apply, MGT calculates an estimate using the service details you provide.',
    'If your request needs an assessment, submit a quotation request instead. Our team reviews the details and shares a quote for your approval before the work proceeds.']],
  ['We take care of the work', ['Once submitted, your request is recorded for MGT’s review and confirmation. We’ll keep you updated through your customer account.',
    'Laundry is received, processed and quality-checked. Cleaning work is carried out according to the relevant service requirements. You can use your account to follow progress, review quotations, access invoices and contact support.']],
];
const ACCOUNT_ITEMS = [
  ['Your requests', 'View your submitted service requests and their progress.'],
  ['Quotations', 'Review and approve quotations where applicable.'],
  ['Invoices', 'Access available billing information.'],
  ['Updates', 'Follow service updates and communicate with the MGT team.'],
];

export function HowItWorksPage() {
  return <div className="mgt-how">
    <section className="mgt-how-hero"><div className="mgt-container">
      <p className="mgt-kicker">How It Works</p>
      <h1>A simpler way to get laundry and cleaning done.</h1>
      <p>From choosing a service to receiving the finished work, MGT makes the process straightforward. Here’s what to expect at every stage.</p>
      <div className="mgt-how-ctas"><Link to="/book" className="mgt-btn mgt-btn-primary">Book a Service</Link><Link to="/services" className="mgt-btn mgt-btn-light">Explore Services</Link></div>
    </div></section>
    <section className="mgt-container mgt-how-block">
      <h2>Your service journey, in four simple steps</h2>
      <ol className="mgt-how-steps">{HOW_STEPS.map(([title, paragraphs], i) => <li key={title}>
        <span>{String(i + 1).padStart(2, '0')}</span><h3>{title}</h3>{paragraphs.map(t => <p key={t}>{t}</p>)}
      </li>)}</ol>
    </section>
    <section className="mgt-how-account"><div className="mgt-container mgt-how-block">
      <h2>What you can manage from your MGT account</h2>
      <ul>{ACCOUNT_ITEMS.map(([title, text]) => <li key={title}><b>{title}</b>{text}</li>)}</ul>
    </div></section>
    <section className="mgt-how-cta"><div className="mgt-container">
      <div><h2>Ready for a fresher day?</h2><p>Let MGT make your next laundry or cleaning task easier.<br />Choose a service and send us your request. We’ll guide you through the next steps.</p></div>
      <div className="mgt-how-ctas"><Link to="/book" className="mgt-btn mgt-btn-primary">Book a Service</Link><Link to="/contact" className="mgt-btn mgt-btn-light">Contact MGT</Link></div>
    </div></section>
  </div>;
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
export function ContactPage() {
  const [branches, setBranches] = useState<Branch[]>([]);
  useEffect(() => { apiRequest<{ branches: Branch[] }>('/api/public/branches').then(d => setBranches(d.branches)).catch(() => setBranches([])); }, []);
  const addressText = (a: Branch['address']) => a ? Object.values(a).filter(v => typeof v === 'string' && v.trim()).join(', ') : '';
  return <div className="mgt-how">
    <section className="mgt-how-hero"><div className="mgt-container">
      <p className="mgt-kicker">Contact MGT</p>
      <h1>We’re here to make things easier.</h1>
      <p>Whether you need laundry collected, a home or business cleaned, a quotation for a larger job, or help with an existing request, MGT is ready to help you take the next step.</p>
    </div></section>
    <section className="mgt-container mgt-how-block mgt-reach">
      <article><h2>Book a service</h2><p>Ready to get started? Explore our available laundry and cleaning services, check coverage for your area and submit a service request.</p>
        <Link to="/book" className="mgt-btn mgt-btn-primary">Book a Service</Link></article>
      <article><h2>Request a quotation</h2><p>Have a larger, commercial or specialist requirement? Tell us what needs to be done and submit a quotation request. Our team will review the details and share a quote for your approval.</p>
        <Link to="/book?intent=quote" className="mgt-btn mgt-btn-primary">Request a Quote</Link></article>
      <article><h2>Existing customer support</h2><p>Already have an account with MGT? Sign in to access support for your bookings, quotations, invoices and service updates. This helps us understand your request and assist you more efficiently.</p>
        <Link to="/account" className="mgt-btn mgt-btn-primary">Go to My Account</Link></article>
    </section>
    <section className="mgt-how-account"><div className="mgt-container mgt-how-block mgt-direct">
      <div><h2>Speak to the MGT team</h2><p>For general enquiries, you can reach us directly by phone or email.</p>
        <p>Phone: <a href={contact.phoneHref}>{contact.phone}</a><br />Email: <a href={contact.emailHref}>{contact.email}</a></p></div>
      <div><h2>Where we operate</h2><p>MGT serves homes and businesses in supported service areas. Enter your address during booking to check whether your selected service is available at your location.</p>
        {branches.length > 0 && <ul className="mgt-branch-list">{branches.map(b => <li key={b.id}><Icon.pin /><div><b>{b.name}</b>{addressText(b.address) && <span>{addressText(b.address)}</span>}</div></li>)}</ul>}</div>
    </div></section>
    <section className="mgt-how-cta"><div className="mgt-container">
      <div><h2>Need a fresher day?</h2><p>Let MGT take laundry and cleaning off your to-do list.</p></div>
      <div className="mgt-how-ctas"><Link to="/book" className="mgt-btn mgt-btn-primary">Book a Service</Link><Link to="/services" className="mgt-btn mgt-btn-light">Explore Services</Link></div>
    </div></section>
  </div>;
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
