import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import CustomerPortal from './CustomerPortal';
import CustomerSupportInbox from './CustomerSupportInbox';
import StaffComplaintsPanel from './StaffComplaintsPanel';
import AdminOperationsPortal from './AdminOperationsPortal';
import ServicePublicContentEditor from './ServicePublicContentEditor';
import { apiRequest, SESSION_EXPIRED_EVENT, SESSION_EXPIRED_MESSAGE } from './lib/http';
import { parseRoute } from './public/routes';
import type { PublicRoute } from './public/routes';
import type { PublicService, PublicZone } from './public/catalogue';
import { servicePath } from './public/catalogue';
import { Link, NavContext, SiteFooter, SiteHeader } from './public/SiteChrome';
import { AuthPanel } from './public/AuthPanel';
import type { SessionUser } from './public/AuthPanel';
import { HomePage } from './public/HomePage';
import { CleaningPage } from './public/CleaningPage';
import { CataloguePage, PricingPage, ServiceDetailPage, ServiceUnavailablePage } from './public/CataloguePages';
import { AboutPage, ContactPage, HowItWorksPage, LegalPage, NotFoundPage } from './public/InfoPages';
import { BookingFlow, ServicePicker } from './public/BookingFlow';
import { ServiceImage } from './public/Illustrations';
import { applyPageMeta, ORGANIZATION } from './public/seo';

type User = SessionUser;
type Service = {
  id: string; code: string; name: string; description: string; service_family: 'laundry' | 'cleaning';
  customer_segment: string; pricing_basis: string[]; implementation_status: string; readiness_status: string;
  public_visible: boolean; quote_request_enabled: boolean; bookable: boolean; paused: boolean;
  version: number; category_name: string; fulfilment_modes: string[];
  public_content?: Parameters<typeof ServicePublicContentEditor>[0]['service']['public_content']; public_price_visible?: boolean;
  readiness_checks: { id: string; code: string; label: string; required: boolean; status: string; notes: string }[];
};
type Branch = { id: string; code: string; name: string; is_active: boolean; address: Record<string, string> };
type Zone = { id: string; code: string; name: string; description?: string; is_active?: boolean };
type ZoneAvailability = { zone_id:string; service_id:string; fulfilment_mode:string|null; is_enabled:boolean };
type BranchAvailability = { branch_id:string; service_id:string; fulfilment_mode:string|null; is_enabled:boolean; capacity_per_slot:number|null };
type PriceBook = {id:string;code:string;name:string;currency:string;status:string;customer_segment:string};
type PriceRule = {id:string;price_book_id:string;service_id:string;service_code:string;service_name:string;book_code:string;pricing_basis:string;unit_label:string;unit_rate:string|null;is_active:boolean;book_status:string};
type CapacitySlot = {id:string;service_id:string;service_name?:string;branch_id:string|null;branch_name?:string;fulfilment_mode:string;starts_at:string;ends_at:string;capacity:number;reserved:number;remaining?:number;status?:string};
type Quote = {id:string;quote_number:string;status:string;current_revision:number;subtotal:string;fees:string;tax:string;total:string;currency:string;requested_fulfilment_mode:string;service_name:string;service_family:string;customer_name?:string;service_id?:string;branch_id?:string|null;address_id?:string|null;request_scope?:Record<string,unknown>};
// 'public' renders the route-driven public website (including /account for customers); the staff
// workspaces are not URL-addressable, as before Phase 5.
type Page = 'public'|'admin'|'branches'|'operations';

const api = apiRequest;
const fmt = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
const statusClass = (value: string) => ['ready','verified','completed','active','passed'].includes(value) ? 'good' : ['failed','blocked','paused','suspended'].includes(value) ? 'bad' : 'pending';
const isAdmin = (u: User | null) => !!u?.roles?.some(r => ['SUPER_ADMIN','BUSINESS_ADMIN'].includes(r));
const currentRoute = () => parseRoute(window.location.pathname, window.location.search);

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [identityLoaded, setIdentityLoaded] = useState(false);
  const [services, setServices] = useState<Service[]>([]);
  const [publicServices, setPublicServices] = useState<PublicService[]>([]);
  const [publicLoaded, setPublicLoaded] = useState(false);
  const [publicZones, setPublicZones] = useState<PublicZone[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchAvailability, setBranchAvailability] = useState<BranchAvailability[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [zoneAvailability, setZoneAvailability] = useState<ZoneAvailability[]>([]);
  const [priceBooks, setPriceBooks] = useState<PriceBook[]>([]);
  const [priceRules, setPriceRules] = useState<PriceRule[]>([]);
  const [newPriceBook, setNewPriceBook] = useState({code:'',name:'',customer_segment:'both'});
  const [newPriceRule, setNewPriceRule] = useState({price_book_id:'',service_id:'',pricing_basis:'per_kg',unit_label:'kg',unit_rate:''});
  const [newZone, setNewZone] = useState({code:'',name:''});
  const [staffQuotes, setStaffQuotes] = useState<Quote[]>([]);
  const [capacitySlots, setCapacitySlots] = useState<CapacitySlot[]>([]);
  const [newSlot, setNewSlot] = useState({service_id:'',branch_id:'',fulfilment_mode:'branch_dropoff',starts_at:'',ends_at:'',capacity:'1'});
  const [quoteAmounts, setQuoteAmounts] = useState<Record<string,{subtotal:string;fees:string;tax:string;total:string;reason:string}>>({});
  const [route, setRoute] = useState<PublicRoute>(currentRoute);
  const [page, setPage] = useState<Page>('public');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reason, setReason] = useState('Operational readiness reviewed by authorised administrator.');
  const [verificationEvidence, setVerificationEvidence] = useState('');
  const [readinessEvidence, setReadinessEvidence] = useState('');
  const [independentVerification, setIndependentVerification] = useState(false);
  const [newBranch, setNewBranch] = useState({ code: '', name: '' });
  const [customerRefreshVersion,setCustomerRefreshVersion]=useState(0);

  // ------------------------------------------------------------ navigation (History API)
  const navigate = useCallback((path: string, options: { replace?: boolean } = {}) => {
    const url = new URL(path, window.location.origin);
    if (url.origin !== window.location.origin) { window.location.assign(path); return; }
    const target = `${url.pathname}${url.search}${url.hash}`;
    if (options.replace) window.history.replaceState({}, '', target); else window.history.pushState({}, '', target);
    setRoute(parseRoute(url.pathname, url.search)); setPage('public'); setError(''); setNotice('');
    if (!url.hash) window.scrollTo({ top: 0 });
  }, []);
  useEffect(() => {
    const onPopState = () => { setRoute(currentRoute()); setPage('public'); };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const loadPublic = useCallback(async () => {
    const [data, zoneData] = await Promise.all([
      api<{services: PublicService[]}>('/api/public/services'),
      api<{zones: PublicZone[]}>('/api/public/zones'),
    ]);
    setPublicServices(data.services); setPublicZones(zoneData.zones); setPublicLoaded(true);
  }, []);
  const loadAdmin = useCallback(async () => {
    const [s,b,z,p,q,capacity] = await Promise.all([
      api<{services: Service[]}>('/api/admin/services'),
      api<{branches: Branch[]}>('/api/admin/branches'),
      api<{zones: Zone[]}>('/api/admin/zones'),
      api<{price_books:PriceBook[];price_rules:PriceRule[]}>('/api/admin/pricing'),
      api<{quotes:Quote[]}>('/api/admin/quotes'),
      api<{slots:CapacitySlot[]}>('/api/admin/capacity-slots'),
    ]);
    const [branchData,zoneData]=await Promise.all([
      Promise.all(b.branches.map(async branch=>{
        const data=await api<{availability:Omit<BranchAvailability,'branch_id'>[]}>(`/api/admin/branches/${branch.id}/services`);
        return data.availability.map(item=>({...item,branch_id:branch.id}));
      })),
      Promise.all(z.zones.map(async zone=>{
        const data=await api<{availability:Omit<ZoneAvailability,'zone_id'>[]}>(`/api/admin/zones/${zone.id}/services`);
        return data.availability.map(item=>({...item,zone_id:zone.id}));
      })),
    ]);
    setServices(s.services); setBranches(b.branches); setZones(z.zones);
    setBranchAvailability(branchData.flat()); setZoneAvailability(zoneData.flat());
    setPriceBooks(p.price_books); setPriceRules(p.price_rules); setStaffQuotes(q.quotes); setCapacitySlots(capacity.slots);
  }, []);

  const openWorkspace = useCallback((signedIn: User) => {
    if (isAdmin(signedIn)) { setPage('admin'); loadAdmin().catch(e => setError(e.message)); } else setPage('operations');
  }, [loadAdmin]);

  useEffect(() => {
    let alive = true;
    loadPublic().catch(e => { if (alive) { setPublicLoaded(true); if (window.location.pathname !== '/') setError(e.message); } });
    api<{user:User|null}>('/api/auth/me').then(identity => {
      if (!alive) return;
      setUser(identity.user); setIdentityLoaded(true);
      const r = currentRoute();
      if (identity.user?.account_type === 'staff' && (r.page === 'home' || r.page === 'account')) openWorkspace(identity.user);
    }).catch(e => { if (alive) { setIdentityLoaded(true); if (window.location.pathname !== '/') setError(e.message); } });
    return () => { alive = false; };
  }, [loadPublic, openWorkspace]);

  const run = async (fn: () => Promise<void>, success?: string) => {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); if (success) setNotice(success); }
    catch (e) { setError(e instanceof Error ? e.message : 'The action could not be completed.'); }
    finally { setBusy(false); }
  };

  // Sign-in from the booking journey keeps the customer on /book; elsewhere customers go to their
  // account and staff to their workspace (the pre-Phase-5 behaviour).
  const handleSignedIn = async (signedIn: User, mode: 'login'|'register') => {
    setUser(signedIn); setError('');
    setNotice(mode === 'register' ? 'Customer account created.' : 'Signed in successfully.');
    if (route.page === 'book') return;
    if (signedIn.account_type === 'customer') navigate('/account');
    else { window.history.pushState({}, '', '/account'); setRoute({ page: 'account' }); openWorkspace(signedIn); }
  };

  const logout = () => run(async () => {
    await api('/api/auth/logout',{method:'POST',body:'{}'});
    setUser(null); setServices([]); setBranches([]); setCustomerRefreshVersion(v=>v+1); navigate('/');
  },'Signed out.');

  // Phase 8: when the API reports that the session is no longer valid (expired, idle timeout,
  // revoked or suspended) drop the cached identity and every protected view immediately.
  useEffect(() => {
    const onExpired = () => {
      setUser(null); setServices([]); setBranches([]); setStaffQuotes([]); setCapacitySlots([]);
      setPage('public');
      if (currentRoute().page === 'account') { window.history.replaceState({}, '', '/sign-in'); setRoute({ page: 'signin' }); }
      setNotice(''); setError(SESSION_EXPIRED_MESSAGE);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  // A legacy /services/<code-or-name-slug> link is redirected to the canonical service URL.
  useEffect(() => {
    if (route.page !== 'legacy-service' || !publicLoaded) return;
    const match = publicServices.find(s => s.slug === route.slug || s.code.toLowerCase().replace(/[^a-z0-9]+/g, '-') === route.slug);
    if (match) navigate(servicePath(match), { replace: true });
  }, [route, publicLoaded, publicServices, navigate]);

  const updateReadiness = (service: Service, checkCode: string, status: string) => {
    if(status==='passed'&&!readinessEvidence.trim()){setError('Enter an evidence reference before passing a readiness check.');return;}
    return run(async () => {
    await api(`/api/admin/services/${service.id}/readiness`,{method:'PATCH',body:JSON.stringify({
      check_code:checkCode,status,notes:status==='waived'?'Waived with administrator reason.':'',evidence_reference:status==='passed'?readinessEvidence:'',reason,
    })});
    await loadAdmin();
  },'Readiness record saved.');
  };
  const updateImplementation = (service: Service, status: string) => {
    if(status==='verified'&&(!verificationEvidence.trim()||!independentVerification)){
      setError('Provide the verification evidence reference and explicitly attest that independent workflow tests are complete.'); return;
    }
    return run(async () => {
    await api(`/api/admin/services/${service.id}/implementation`,{method:'PATCH',body:JSON.stringify({
      status,evidence_reference:status==='verified'?verificationEvidence:'Implementation work tracking',
      independent_verification:status==='verified'&&independentVerification,reason,
    })});
    await loadAdmin();
  },'Implementation status updated.');
  };
  const rollout = (service: Service, action: string) => run(async () => {
    await api(`/api/admin/services/${service.id}/rollout`,{method:'PATCH',body:JSON.stringify({
      action,reason,bookable:action!=='pause'&&action!=='withdraw',quote_request_enabled:false,
    })});
    await Promise.all([loadAdmin(),loadPublic()]);
  },action==='pause'?'Service paused; existing records are retained.':'Rollout configuration saved.');

  const createCapacitySlot = (event:FormEvent) => {
    event.preventDefault();
    run(async()=>{
      await api('/api/admin/capacity-slots',{method:'POST',body:JSON.stringify({
        ...newSlot,capacity:Number(newSlot.capacity),branch_id:newSlot.branch_id||null,
        starts_at:new Date(newSlot.starts_at).toISOString(),ends_at:new Date(newSlot.ends_at).toISOString(),
      })});
      setNewSlot(v=>({...v,starts_at:'',ends_at:''})); await loadAdmin();
    },'Capacity slot created.');
  };
  const createPriceBook = (event:FormEvent) => {
    event.preventDefault();
    run(async()=>{
      const data=await api<{price_book:PriceBook}>('/api/admin/pricing/books',{method:'POST',body:JSON.stringify(newPriceBook)});
      setNewPriceBook({code:'',name:'',customer_segment:'both'});
      setNewPriceRule(v=>({...v,price_book_id:data.price_book.id}));
      await loadAdmin();
    },'Draft price book created. Add the owner-approved service rates before activating it.');
  };
  const createPriceRule = (event:FormEvent) => {
    event.preventDefault();
    run(async()=>{
      await api('/api/admin/pricing/rules',{method:'POST',body:JSON.stringify(newPriceRule)});
      setNewPriceRule(v=>({...v,service_id:'',unit_rate:''})); await loadAdmin();
    },'Pricing rule saved as inactive within the draft price book.');
  };
  const activatePriceBook = (book:PriceBook) => run(async()=>{
    await api(`/api/admin/pricing/books/${book.id}/activate`,{method:'POST',body:'{}'});
    await loadAdmin();
  },'Price book activated.');

  const createZone = (event:FormEvent) => {
    event.preventDefault();
    run(async()=>{
      await api('/api/admin/zones',{method:'POST',body:JSON.stringify(newZone)});
      setNewZone({code:'',name:''}); await loadAdmin(); await loadPublic();
    },'Service zone created inactive.');
  };
  const setZoneActive = (zone:Zone,active:boolean) => run(async()=>{
    await api(`/api/admin/zones/${zone.id}`,{method:'PATCH',body:JSON.stringify({is_active:active,reason})});
    await loadAdmin(); await loadPublic();
  },'Service zone status saved.');
  const setZoneServiceAvailability = (zone:Zone,service:Service,mode:string,enabled:boolean) => run(async()=>{
    await api(`/api/admin/zones/${zone.id}/services`,{method:'PUT',body:JSON.stringify({service_id:service.id,fulfilment_mode:mode,is_enabled:enabled,reason})});
    await loadAdmin();
  },'Zone service availability saved.');

  const createBranch = (event: FormEvent) => {
    event.preventDefault();
    run(async () => {
      await api('/api/admin/branches',{method:'POST',body:JSON.stringify(newBranch)});
      setNewBranch({code:'',name:''}); await loadAdmin();
    },'Branch created inactive. Activate and configure service availability before publication.');
  };
  const setBranchServiceAvailability = (branch:Branch, service:Service, mode:string, enabled:boolean) => run(async()=>{
    await api(`/api/admin/branches/${branch.id}/services`,{method:'PUT',body:JSON.stringify({
      service_id:service.id,fulfilment_mode:mode,is_enabled:enabled,reason,
    })});
    await loadAdmin();
  },'Branch service availability saved.');

  const setBranchActive = (branch: Branch, active: boolean) => run(async () => {
    await api(`/api/admin/branches/${branch.id}`,{method:'PATCH',body:JSON.stringify({is_active:active,reason})});
    await loadAdmin();
  },'Branch status saved.');


  const bookApprovedQuote = (quote:Quote) => run(async()=>{
    if(quote.status!=='approved')throw new Error('Only an approved quotation can be converted into a booking.');
    await api('/api/customer/bookings',{method:'POST',body:JSON.stringify({service_id:quote.service_id,quote_id:quote.id,fulfilment_mode:quote.requested_fulfilment_mode,branch_id:quote.branch_id,address_id:quote.address_id,scope:quote.request_scope||{},idempotency_key:crypto.randomUUID()})});
    setCustomerRefreshVersion(v=>v+1);
  },'Booking request created from the approved quotation.');


  // ------------------------------------------------------------ public routes
  const serviceForRoute = route.page === 'service' ? publicServices.find(s => s.slug === route.slug && s.service_family === route.family)
    : route.page === 'book' && route.slug ? publicServices.find(s => s.slug === route.slug) : undefined;

  useEffect(() => {
    if (page !== 'public') return;
    const s = serviceForRoute;
    const meta = (title: string, description: string, extra: { noindex?: boolean; jsonLd?: Record<string, unknown> | null } = {}) =>
      applyPageMeta({ title, description, path: window.location.pathname, ...extra });
    switch (route.page) {
      case 'home': return meta('MGT Drop & Dash Laundry', 'Laundry and cleaning services for homes and businesses. Explore services, see how pricing works and book online with MGT Drop & Dash Laundry.', { jsonLd: { ...ORGANIZATION, url: window.location.origin } });
      case 'services': return meta('Laundry & Cleaning Services', 'Browse MGT laundry, residential cleaning and commercial cleaning services available to book online.');
      case 'laundry': return meta('Laundry Services', 'Wash and fold, wash and iron, ironing, dry cleaning, bulky bedding, stain treatment, delicate care and commercial laundry from MGT.');
      case 'cleaning': return meta('Cleaning Services', 'Residential standard and deep cleaning, move-in and move-out cleaning, office and commercial premises cleaning and specialist cleaning from MGT.');
      case 'residential': return meta('Home Cleaning', 'Cleaning services for homes. Check availability, book or request a quote with MGT.');
      case 'commercial': return meta('Business Cleaning', 'Cleaning for offices, workplaces and commercial premises. Check availability or request a quote from MGT.');
      case 'pricing': return meta('Pricing', 'How MGT prices laundry and cleaning: indicative prices, calculated estimates, quotations, confirmed charges and invoices in KES.');
      case 'how': return meta('How It Works', 'Choose a service, schedule collection or cleaning, and follow your request in your MGT account.');
      case 'about': return meta('About MGT', 'MGT Drop & Dash Laundry provides laundry and cleaning services for homes and businesses.');
      case 'contact': return meta('Contact', 'Book a service, request a quote or contact MGT support from your customer account.');
      case 'privacy': return meta('Privacy Policy', 'MGT Drop & Dash Laundry privacy policy.', { noindex: true });
      case 'terms': return meta('Terms of Service', 'MGT Drop & Dash Laundry terms of service.', { noindex: true });
      case 'signin': return meta('Sign in', 'Sign in to your MGT account.', { noindex: true });
      case 'account': return meta('My account', 'Your MGT customer account.', { noindex: true });
      case 'book': return meta(s ? `Book ${s.name}` : 'Book a Service', s ? `Book ${s.name} with MGT Drop & Dash Laundry.` : 'Choose a laundry or cleaning service and book online.', { noindex: true });
      case 'service':
        if (s) {
          const offers = s.pricing.map(p => ({ '@type': 'Offer', priceCurrency: p.currency, price: p.from_rate, priceSpecification: { '@type': 'UnitPriceSpecification', priceCurrency: p.currency, price: p.from_rate, unitText: p.unit_label } }));
          const areas = [...new Set(Object.values(s.availability).flatMap(a => a?.zones.map(z => z.name) || []))];
          return meta(s.name, (s.content.summary || s.description).slice(0, 160), { jsonLd: { '@type': 'Service', name: s.name, description: s.content.overview || s.description, serviceType: s.category_name, provider: ORGANIZATION, ...(areas.length ? { areaServed: areas } : {}), ...(offers.length ? { offers } : {}) } });
        }
        return meta('Service not available', 'This service is not currently available online.', { noindex: true });
      default: return meta('Page not found', 'The page could not be found.', { noindex: true });
    }
  }, [route, page, serviceForRoute]);

  const renderPublic = () => {
    switch (route.page) {
      case 'home': return <HomePage services={publicServices} loaded={publicLoaded} />;
      case 'cleaning': case 'residential': case 'commercial':
        return <CleaningPage key={route.page} initial={route.page === 'cleaning' ? 'all' : route.page} services={publicServices} loaded={publicLoaded} />;
      case 'services': case 'laundry':
        return <CataloguePage key={route.page} variant={route.page} services={publicServices} loaded={publicLoaded} />;
      case 'service':
        if (!publicLoaded) return <div className="mgt-container mgt-section"><div className="mgt-skeleton-grid" aria-busy="true"><span /></div></div>;
        return serviceForRoute ? <ServiceDetailPage service={serviceForRoute} services={publicServices} /> : <ServiceUnavailablePage />;
      case 'legacy-service': return publicLoaded ? <ServiceUnavailablePage /> : null;
      case 'pricing': return <PricingPage services={publicServices} loaded={publicLoaded} />;
      case 'how': return <HowItWorksPage />;
      case 'about': return <AboutPage />;
      case 'contact': return <ContactPage />;
      case 'privacy': case 'terms': return <LegalPage kind={route.page} />;
      case 'signin': return <section className="mgt-section"><div className="mgt-container mgt-auth-layout">
        <div><p className="mgt-kicker">Your MGT account</p><h1>Everything in one place</h1><p className="mgt-lead">Book services, approve quotes, follow progress and view invoices and payments.</p></div>
        {user ? <div className="mgt-auth-card"><h2>You are signed in</h2><p>{user.email}</p><Link to="/account" className="mgt-btn mgt-btn-primary">Open my account</Link></div> : <AuthPanel onSignedIn={handleSignedIn} />}
      </div></section>;
      case 'book': {
        if (!publicLoaded) return <div className="mgt-container mgt-section"><div className="mgt-skeleton-grid" aria-busy="true"><span /></div></div>;
        if (route.slug && !serviceForRoute) return <ServiceUnavailablePage />;
        return <section className="mgt-section mgt-book"><div className="mgt-container mgt-book-layout">
          <div className="mgt-book-main">
            <p className="mgt-kicker">{route.intent === 'quote' ? 'Request a quote' : 'Book a service'}</p>
            <h1>{serviceForRoute ? serviceForRoute.name : route.intent === 'quote' ? 'What do you need a quote for?' : 'Which service do you need?'}</h1>
            {serviceForRoute ? <BookingFlow key={`${serviceForRoute.id}-${route.intent}`} service={serviceForRoute} zones={publicZones} user={user} intent={route.intent}
              onSignedIn={handleSignedIn} onSubmitted={() => setCustomerRefreshVersion(v => v + 1)} />
              : <ServicePicker services={publicServices} intent={route.intent} />}
          </div>
          {serviceForRoute && <aside className="mgt-book-aside"><div className="mgt-aside-card"><div className="mgt-aside-media"><ServiceImage service={serviceForRoute} /></div>
            <h2>{serviceForRoute.name}</h2><p>{serviceForRoute.content.summary || serviceForRoute.description}</p>
            <Link to={servicePath(serviceForRoute)} className="mgt-text-link">Service details</Link></div></aside>}
        </div></section>;
      }
      case 'account':
        if (!identityLoaded) return <div className="mgt-container mgt-section"><div className="mgt-skeleton-grid" aria-busy="true"><span /></div></div>;
        if (user?.account_type === 'customer') return <div className="mgt-container mgt-account-wrap"><div className="mgt-stack">
          <CustomerPortal refreshVersion={customerRefreshVersion} onBookApprovedQuote={bookApprovedQuote} onLogout={logout} onRequestService={()=>navigate('/book')} onRequestQuote={()=>navigate('/book?intent=quote')}/>
        </div></div>;
        if (user?.account_type === 'staff') return <section className="mgt-section"><div className="mgt-container mgt-narrow"><h1>Staff workspace</h1><p>Open your workspace from the menu.</p><button className="mgt-btn mgt-btn-primary" onClick={() => openWorkspace(user)}>Open workspace</button></div></section>;
        return <section className="mgt-section"><div className="mgt-container mgt-auth-layout">
          <div><p className="mgt-kicker">Your MGT account</p><h1>Sign in to continue</h1><p className="mgt-lead">Your account keeps your bookings, quotes, invoices and support messages together.</p></div>
          <AuthPanel onSignedIn={handleSignedIn} /></div></section>;
      default: return <NotFoundPage />;
    }
  };

  const title = page==='admin'?'Administrator control centre':page==='branches'?'Branches & service coverage':'Operations workspace';
  const totalChecks = services.reduce((n,s)=>n+s.readiness_checks.length,0);
  const passedChecks = services.reduce((n,s)=>n+s.readiness_checks.filter(c=>c.status==='passed').length,0);
  const account = useMemo(() => user ? { label: user.account_type === 'customer' ? 'My account' : 'Workspace', to: '/account' } : null, [user]);
  const workspaceNav = user?.account_type === 'staff' ? <span className="mgt-workspace-nav">
    {isAdmin(user) && <><button type="button" className={page==='admin'?'is-active':''} onClick={()=>run(async()=>{await loadAdmin();setPage('admin');})}>Administration</button>
      <button type="button" className={page==='branches'?'is-active':''} onClick={()=>run(async()=>{await loadAdmin();setPage('branches');})}>Branches &amp; zones</button></>}
    <button type="button" className={page==='operations'?'is-active':''} onClick={()=>setPage('operations')}>Operations</button></span> : null;

  return <NavContext.Provider value={navigate}><div className={`mgt-shell ${page === 'public' ? 'is-public' : 'is-workspace'}`}>
    <a className="mgt-skip-link" href="#main">Skip to content</a>
    <SiteHeader route={page === 'public' ? route : { page: 'account' }} services={publicServices} account={account} onSignOut={user ? logout : undefined} workspace={workspaceNav} />
    <main className={page === 'public' ? 'mgt-site-main' : 'mgt-main'} id="main" tabIndex={-1}>
      {(error||notice)&&<div className="mgt-container mgt-alerts">
        {error&&<div className="mgt-alert error" role="alert">{error}<button onClick={()=>setError('')} aria-label="Dismiss">×</button></div>}
        {notice&&<div className="mgt-alert success" role="status">{notice}<button onClick={()=>setNotice('')} aria-label="Dismiss">×</button></div>}
      </div>}
      {page === 'public' && renderPublic()}
      {page !== 'public'&&<div className="mgt-page-head"><div><p className="mgt-eyebrow">MGT OPERATIONS PLATFORM</p><h1>{title}</h1><p>One connected platform for laundry, residential cleaning and commercial services.</p></div><span className="mgt-live-pill"><i/> API-connected workspace</span></div>}
      {page==='admin'&&user?.account_type==='staff'&&user.roles?.some(r=>['SUPER_ADMIN','BUSINESS_ADMIN'].includes(r))&&<div className="mgt-stack">
        <AdminOperationsPortal user={user} adminMode />
        <nav className="mgt-admin-jump" aria-label="Administration sections">{['Service rollout & readiness','Capacity management','Quote assessment queue','Pricing configuration'].map(title=><button type="button" key={title} onClick={()=>Array.from(document.querySelectorAll('h2')).find(h=>h.textContent===title)?.scrollIntoView({behavior:'smooth',block:'start'})}>{title}</button>)}</nav>
        <section className="mgt-metrics">
          <article><small>Service definitions</small><b>{services.length}</b><span>Existing canonical catalogue</span></article>
          <article><small>Readiness checks passed</small><b>{passedChecks}/{totalChecks}</b><span>Evidence must be recorded</span></article>
          <article><small>Publicly visible</small><b>{services.filter(s=>s.public_visible&&!s.paused).length}</b><span>Database-backed publication</span></article>
          <article><small>Branches</small><b>{branches.length}</b><span>{branches.filter(b=>b.is_active).length} active</span></article>
        </section>
        <section className="mgt-panel">
          <div className="mgt-section-head"><div><h2>Service rollout & readiness</h2><p>All changes are validated by the API and stored in PostgreSQL. No service is pre-activated.</p></div><button className="mgt-button subtle" onClick={()=>run(loadAdmin,'Configuration refreshed.')}>Refresh</button></div>
          <label className="mgt-reason">Change reason<input value={reason} onChange={e=>setReason(e.target.value)} maxLength={500}/></label>
          <div className="mgt-verification"><label>Readiness evidence reference<input value={readinessEvidence} onChange={e=>setReadinessEvidence(e.target.value)} placeholder="Equipment checklist / staff capability / terms approval reference"/></label><label>Independent verification evidence<input value={verificationEvidence} onChange={e=>setVerificationEvidence(e.target.value)} placeholder="Test report / verification record reference"/></label><label className="mgt-check-attest"><input type="checkbox" checked={independentVerification} onChange={e=>setIndependentVerification(e.target.checked)}/> I confirm independent workflow tests have been completed for the selected service.</label></div>
          <div className="mgt-admin-list">{services.map(service=><article className="mgt-admin-service" key={service.id}>
            <div className="mgt-admin-title"><div><span className="mgt-tag">{service.code}</span><h3>{service.name}</h3><small>{service.category_name} · {fmt(service.customer_segment)}</small></div><span className={`mgt-status ${statusClass(service.readiness_status)}`}>{fmt(service.readiness_status)}</span></div>
            <div className="mgt-service-meta"><span>Build: <b>{fmt(service.implementation_status)}</b></span><span>Public: <b>{service.public_visible&&!service.paused?'Yes':'No'}</b></span><span>Bookable: <b>{service.bookable?'Yes':'No'}</b></span><span>Version: <b>{service.version}</b></span></div>
            <div className="mgt-readiness-grid">{service.readiness_checks.map(check=><div className="mgt-check" key={check.id}><div><b>{check.label}</b><small>{check.required?'Required':'Optional'} · <span className={`mgt-status ${statusClass(check.status)}`}>{fmt(check.status)}</span></small></div><div className="mgt-check-actions"><button disabled={busy||check.status==='passed'} onClick={()=>updateReadiness(service,check.code,'passed')}>Pass</button><button disabled={busy||check.status==='pending'} onClick={()=>updateReadiness(service,check.code,'pending')}>Reset</button></div></div>)}</div>
            <div className="mgt-actions">
              <select disabled={busy} value={service.implementation_status} onChange={e=>updateImplementation(service,e.target.value)} aria-label={`Implementation status for ${service.name}`}><option value="planned">Planned</option><option value="in_progress">In progress</option><option value="implemented">Implemented</option><option value="verified">Verified (independent test required)</option></select>
              {service.public_visible&&!service.paused?<button className="mgt-button danger" disabled={busy} onClick={()=>rollout(service,'pause')}>Pause service</button>:<button className="mgt-button" disabled={busy||service.implementation_status!=='verified'||service.readiness_status!=='ready'} onClick={()=>rollout(service,'publish')}>Publish & enable booking</button>}
            </div>
            <ServicePublicContentEditor key={`${service.id}-${service.version}`} service={service} reason={reason} disabled={busy} onSaved={async()=>{await Promise.all([loadAdmin(),loadPublic()]);}} />
          </article>)}</div>
        </section>
        <section className="mgt-panel"><h2>Capacity management</h2><p>Create actual future capacity. Booking confirmation and reservation are managed in the unified operations workspace.</p>
          <form className="mgt-inline-form mgt-capacity-form" onSubmit={createCapacitySlot}>
            <select required value={newSlot.service_id} onChange={e=>{const service=services.find(s=>s.id===e.target.value);setNewSlot(v=>({...v,service_id:e.target.value,fulfilment_mode:service?.fulfilment_modes?.[0]||'branch_dropoff'}));}}><option value="">Service</option>{services.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
            <select value={newSlot.fulfilment_mode} onChange={e=>setNewSlot({...newSlot,fulfilment_mode:e.target.value})}>{(services.find(s=>s.id===newSlot.service_id)?.fulfilment_modes||[]).map(m=><option key={m} value={m}>{fmt(m)}</option>)}</select>
            <select value={newSlot.branch_id} onChange={e=>setNewSlot({...newSlot,branch_id:e.target.value})}><option value="">No branch</option>{branches.filter(b=>b.is_active).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select>
            <label>Starts<input required type="datetime-local" value={newSlot.starts_at} onChange={e=>setNewSlot({...newSlot,starts_at:e.target.value})}/></label>
            <label>Ends<input required type="datetime-local" value={newSlot.ends_at} onChange={e=>setNewSlot({...newSlot,ends_at:e.target.value})}/></label>
            <input required type="number" min="1" max="10000" value={newSlot.capacity} onChange={e=>setNewSlot({...newSlot,capacity:e.target.value})}/>
            <button className="mgt-button" disabled={busy||!newSlot.service_id}>Create capacity</button>
          </form>
          <div className="mgt-price-rule-list">{capacitySlots.map(slot=><div key={slot.id}><b>{slot.service_name}</b><span>{fmt(slot.fulfilment_mode)} · {new Date(slot.starts_at).toLocaleString()} · {slot.reserved}/{slot.capacity} reserved</span><small>{slot.branch_name||'Zone / branch-independent'} · {fmt(slot.status||'open')}</small></div>)}</div>
        </section>
        <section className="mgt-panel"><h2>Quote assessment queue</h2><p>Prepare a revision using approved price and scope details. Totals are validated using exact decimal arithmetic.</p>
          {staffQuotes.filter(q=>q.status==='draft'||q.status==='declined').length===0?<div className="mgt-empty">No quote requests awaiting assessment.</div>:staffQuotes.filter(q=>q.status==='draft'||q.status==='declined').map(q=>{
            const values=quoteAmounts[q.id]||{subtotal:'',fees:'0.00',tax:'0.00',total:'',reason:'Quote assessment'};
            return <form className="mgt-quote-row" key={q.id} onSubmit={event=>{event.preventDefault();run(async()=>{await api(`/api/admin/quotes/${q.id}/revision`,{method:'POST',body:JSON.stringify({...values,change_reason:values.reason})});await loadAdmin();},'Quote revision issued for customer approval.');}}>
              <div><b>{q.service_name}</b><small>{q.quote_number} · {q.customer_name} · {fmt(q.requested_fulfilment_mode)}</small></div>
              <input required inputMode="decimal" placeholder="Subtotal KES" value={values.subtotal} onChange={e=>setQuoteAmounts({...quoteAmounts,[q.id]:{...values,subtotal:e.target.value}})}/>
              <input required inputMode="decimal" placeholder="Fees" value={values.fees} onChange={e=>setQuoteAmounts({...quoteAmounts,[q.id]:{...values,fees:e.target.value}})}/>
              <input required inputMode="decimal" placeholder="Tax" value={values.tax} onChange={e=>setQuoteAmounts({...quoteAmounts,[q.id]:{...values,tax:e.target.value}})}/>
              <input required inputMode="decimal" placeholder="Total" value={values.total} onChange={e=>setQuoteAmounts({...quoteAmounts,[q.id]:{...values,total:e.target.value}})}/>
              <input required placeholder="Reason" value={values.reason} onChange={e=>setQuoteAmounts({...quoteAmounts,[q.id]:{...values,reason:e.target.value}})}/>
              <button className="mgt-button" disabled={busy}>Issue quote</button>
            </form>;
          })}
        </section>
        <section className="mgt-panel">
          <h2>Pricing configuration</h2><p>Enter only owner-approved prices. No rates or tax assumptions are prefilled.</p>
          <form className="mgt-inline-form" onSubmit={createPriceBook}>
            <input required placeholder="Price book code" value={newPriceBook.code} onChange={e=>setNewPriceBook({...newPriceBook,code:e.target.value})}/>
            <input required placeholder="Price book name" value={newPriceBook.name} onChange={e=>setNewPriceBook({...newPriceBook,name:e.target.value})}/>
            <select value={newPriceBook.customer_segment} onChange={e=>setNewPriceBook({...newPriceBook,customer_segment:e.target.value})}><option value="both">Both segments</option><option value="residential">Residential</option><option value="commercial">Commercial</option></select>
            <button className="mgt-button" disabled={busy}>Create draft book</button>
          </form>
          <form className="mgt-inline-form mgt-price-rule-form" onSubmit={createPriceRule}>
            <select required value={newPriceRule.price_book_id} onChange={e=>setNewPriceRule({...newPriceRule,price_book_id:e.target.value})}><option value="">Draft price book</option>{priceBooks.filter(b=>b.status==='draft').map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select>
            <select required value={newPriceRule.service_id} onChange={e=>{const s=services.find(x=>x.id===e.target.value);setNewPriceRule({...newPriceRule,service_id:e.target.value,pricing_basis:s?.pricing_basis?.[0]||'site_quote'});}}><option value="">Service</option>{services.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
            <select value={newPriceRule.pricing_basis} onChange={e=>setNewPriceRule({...newPriceRule,pricing_basis:e.target.value})}>{(services.find(s=>s.id===newPriceRule.service_id)?.pricing_basis||['site_quote']).map(b=><option key={b} value={b}>{fmt(b)}</option>)}</select>
            <input required placeholder="Unit label" value={newPriceRule.unit_label} onChange={e=>setNewPriceRule({...newPriceRule,unit_label:e.target.value})}/>
            <input placeholder="Rate in KES (e.g. 120.00)" inputMode="decimal" value={newPriceRule.unit_rate} onChange={e=>setNewPriceRule({...newPriceRule,unit_rate:e.target.value})}/>
            <button className="mgt-button" disabled={busy||!newPriceRule.price_book_id||!newPriceRule.service_id}>Add pricing rule</button>
          </form>
          <div className="mgt-price-books">{priceBooks.map(book=><div className="mgt-branch-row" key={book.id}><div><b>{book.name}</b><small>{book.code} · {book.currency} · {fmt(book.customer_segment)}</small></div><span className={`mgt-status ${statusClass(book.status)}`}>{fmt(book.status)}</span>{book.status==='draft'&&<button className="mgt-button subtle" disabled={busy||!priceRules.some(r=>r.price_book_id===book.id)} onClick={()=>activatePriceBook(book)}>Activate price book</button>}</div>)}</div>
          <div className="mgt-price-rule-list">{priceRules.map(rule=><div key={rule.id}><b>{rule.service_name}</b><span>{fmt(rule.pricing_basis)} · {rule.unit_label} · {rule.unit_rate===null?'Quote required':`KES ${rule.unit_rate}`}</span><small>{rule.book_code} · {fmt(rule.book_status)}</small></div>)}</div>
        </section>
        {user.roles?.some(r=>['SUPER_ADMIN','BUSINESS_ADMIN'].includes(r))&&<><CustomerSupportInbox/><StaffComplaintsPanel/></>}
      </div>}

      {page==='branches'&&user?.account_type==='staff'&&user.roles?.some(r=>['SUPER_ADMIN','BUSINESS_ADMIN'].includes(r))&&<div className="mgt-stack">
        <section className="mgt-panel"><h2>Add a branch</h2><p>New branches are created inactive and cannot provide public services until configured.</p><form className="mgt-inline-form" onSubmit={createBranch}><input required placeholder="Branch code" value={newBranch.code} onChange={e=>setNewBranch({...newBranch,code:e.target.value})}/><input required placeholder="Branch name" value={newBranch.name} onChange={e=>setNewBranch({...newBranch,name:e.target.value})}/><button className="mgt-button" disabled={busy}>Create branch</button></form></section>
        <section className="mgt-panel"><h2>Configured branches</h2>{branches.map(b=><article className="mgt-branch-config" key={b.id}><div className="mgt-branch-row"><div><b>{b.name}</b><small>{b.code}</small></div><span className={`mgt-status ${b.is_active?'good':'pending'}`}>{b.is_active?'Active':'Inactive'}</span><button className="mgt-button subtle" disabled={busy} onClick={()=>setBranchActive(b,!b.is_active)}>{b.is_active?'Deactivate':'Activate'}</button></div><div className="mgt-branch-coverage"><b>Service fulfilment availability</b><div className="mgt-coverage-grid">{services.map(service=><div key={service.id}><span>{service.name}</span>{(service.fulfilment_modes||[]).map(mode=>{const found=branchAvailability.find(x=>x.branch_id===b.id&&x.service_id===service.id&&x.fulfilment_mode===mode);return <label key={mode}><input type="checkbox" checked={found?.is_enabled===true} disabled={busy||!b.is_active} onChange={e=>setBranchServiceAvailability(b,service,mode,e.target.checked)}/>{fmt(mode)}</label>;})}</div>)}</div></div></article>)}</section>
      </div>}

      {page==='branches'&&user?.account_type==='staff'&&user.roles?.some(r=>['SUPER_ADMIN','BUSINESS_ADMIN'].includes(r))&&<div className="mgt-stack">
        <section className="mgt-panel"><h2>Service zones</h2><p>Zones are activated independently and can enable collection/delivery or on-site service coverage.</p><form className="mgt-inline-form" onSubmit={createZone}><input required placeholder="Zone code" value={newZone.code} onChange={e=>setNewZone({...newZone,code:e.target.value})}/><input required placeholder="Zone name" value={newZone.name} onChange={e=>setNewZone({...newZone,name:e.target.value})}/><button className="mgt-button" disabled={busy}>Create zone</button></form>
          {zones.map(zone=><article className="mgt-branch-config" key={zone.id}><div className="mgt-branch-row"><div><b>{zone.name}</b><small>{zone.code}</small></div><span className={`mgt-status ${zone.is_active?'good':'pending'}`}>{zone.is_active?'Active':'Inactive'}</span><button className="mgt-button subtle" disabled={busy} onClick={()=>setZoneActive(zone,!zone.is_active)}>{zone.is_active?'Deactivate':'Activate'}</button></div><div className="mgt-branch-coverage"><b>Zone service availability</b><div className="mgt-coverage-grid">{services.map(service=><div key={service.id}><span>{service.name}</span>{(service.fulfilment_modes||[]).map(mode=>{const found=zoneAvailability.find(x=>x.zone_id===zone.id&&x.service_id===service.id&&x.fulfilment_mode===mode);return <label key={mode}><input type="checkbox" checked={found?.is_enabled===true} disabled={busy||!zone.is_active} onChange={e=>setZoneServiceAvailability(zone,service,mode,e.target.checked)}/>{fmt(mode)}</label>;})}</div>)}</div></div></article>)}
        </section>
      </div>}

      {page==='operations'&&user?.account_type==='staff'&&<div className="mgt-stack">
        <AdminOperationsPortal user={user} />
        {user.roles?.some(r=>['CUSTOMER_SUPPORT','SUPER_ADMIN','BUSINESS_ADMIN','OPERATIONS_MANAGER','BRANCH_MANAGER'].includes(r))&&<><CustomerSupportInbox/><StaffComplaintsPanel/></>}
      </div>}
    </main>
    {page === 'public' ? <SiteFooter services={publicServices} zones={publicZones} /> : <footer className="mgt-footer"><span>© {new Date().getFullYear()} MGT Drop & Dash Laundry</span><span>Independent MGT infrastructure · KES · Africa/Nairobi</span></footer>}
  </div></NavContext.Provider>;
}
