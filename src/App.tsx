import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import PublicWebsite from './PublicWebsite';
import CustomerPortal from './CustomerPortal';
import CustomerSupportInbox from './CustomerSupportInbox';
import AdminOperationsPortal from './AdminOperationsPortal';
import { apiRequest, SESSION_EXPIRED_EVENT, SESSION_EXPIRED_MESSAGE } from './lib/http';

type User = { id: string; email: string; account_type: 'customer' | 'staff'; display_name?: string; roles?: string[]; permissions?: string[]; global_permissions?: string[]; session_idle_minutes?: number };
type Service = {
  id: string; code: string; name: string; description: string; service_family: 'laundry' | 'cleaning';
  customer_segment: string; pricing_basis: string[]; implementation_status: string; readiness_status: string;
  public_visible: boolean; quote_request_enabled: boolean; bookable: boolean; paused: boolean;
  version: number; category_name: string; fulfilment_modes: string[];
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
type Page = 'home'|'services'|'pricing'|'how'|'contact'|'service-detail'|'admin'|'branches'|'customer'|'operations';
const slugify = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const pageFromLocation = (): Page => { const path=window.location.pathname; if(path==='/services')return 'services'; if(path.startsWith('/services/'))return 'service-detail'; if(path==='/pricing')return 'pricing'; if(path==='/how-it-works')return 'how'; if(path==='/contact')return 'contact'; if(path==='/account')return 'customer'; return 'home'; };
const serviceSlugFromLocation = () => decodeURIComponent(window.location.pathname.split('/')[2] || '');
const isPublicRoute = (page: Page) => ['home','services','pricing','how','contact','service-detail'].includes(page);

const api = apiRequest;
const fmt = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
const statusClass = (value: string) => ['ready','verified','completed','active','passed'].includes(value) ? 'good' : ['failed','blocked','paused','suspended'].includes(value) ? 'bad' : 'pending';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [publicServices, setPublicServices] = useState<Service[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchAvailability, setBranchAvailability] = useState<BranchAvailability[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [zoneAvailability, setZoneAvailability] = useState<ZoneAvailability[]>([]);
  const [priceBooks, setPriceBooks] = useState<PriceBook[]>([]);
  const [priceRules, setPriceRules] = useState<PriceRule[]>([]);
  const [newPriceBook, setNewPriceBook] = useState({code:'',name:'',customer_segment:'both'});
  const [newPriceRule, setNewPriceRule] = useState({price_book_id:'',service_id:'',pricing_basis:'per_kg',unit_label:'kg',unit_rate:''});
  const [newZone, setNewZone] = useState({code:'',name:''});
  const [availableBranches, setAvailableBranches] = useState<Branch[]>([]);
  const [selectedBranch, setSelectedBranch] = useState('');
  const [staffQuotes, setStaffQuotes] = useState<Quote[]>([]);
  const [capacitySlots, setCapacitySlots] = useState<CapacitySlot[]>([]);
  const [availableSlots, setAvailableSlots] = useState<CapacitySlot[]>([]);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [newSlot, setNewSlot] = useState({service_id:'',branch_id:'',fulfilment_mode:'branch_dropoff',starts_at:'',ends_at:'',capacity:'1'});
  const [quoteAmounts, setQuoteAmounts] = useState<Record<string,{subtotal:string;fees:string;tax:string;total:string;reason:string}>>({});
  const [page, setPage] = useState<Page>(pageFromLocation);
  const [detailSlug, setDetailSlug] = useState(serviceSlugFromLocation);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [authMode, setAuthMode] = useState<'login'|'register'>('login');
  const [auth, setAuth] = useState({ email: '', password: '', display_name: '', phone: '' });
  const [reason, setReason] = useState('Operational readiness reviewed by authorised administrator.');
  const [verificationEvidence, setVerificationEvidence] = useState('');
  const [readinessEvidence, setReadinessEvidence] = useState('');
  const [independentVerification, setIndependentVerification] = useState(false);
  const [newBranch, setNewBranch] = useState({ code: '', name: '' });
  const [selectedService, setSelectedService] = useState('');
  const [fulfilment, setFulfilment] = useState('branch_dropoff');
  const [selectedAddress, setSelectedAddress] = useState('');
  const [customerAddresses, setCustomerAddresses] = useState<{id:string;label:string;address:Record<string,string>}[]>([]);
  const [bookingNote, setBookingNote] = useState('');
  const [cleaningSegment, setCleaningSegment] = useState('');
  const [pricingBasis, setPricingBasis] = useState('');
  const [pricingQuantity, setPricingQuantity] = useState('1');
  const [pricingPreview, setPricingPreview] = useState<{service_id:string;basis:string;quantity:string;branch_id:string;segment:string;total:string;currency:string}|null>(null);
  const [requestIntent, setRequestIntent] = useState<'booking'|'quote'|null>(null);
  const [customerRefreshVersion,setCustomerRefreshVersion]=useState(0);

  const navigatePublic = (path: string, nextPage: Page, slug = '') => {
    window.history.pushState({}, '', path);
    setPage(nextPage); setDetailSlug(slug); setMobileMenuOpen(false); setError('');
    if (['services','home','pricing','service-detail'].includes(nextPage)) loadPublic().catch(e => setError(e.message));
  };
  const openService = (service: Pick<Service, 'id'|'code'|'pricing_basis'>) => {
    const slug = slugify(service.code);
    setSelectedService(service.id);
    setPricingBasis(service.pricing_basis.find(x => !['site_quote','hybrid','recurring_package'].includes(x)) || '');
    navigatePublic(`/services/${slug}`, 'service-detail', slug);
  };
  const startServiceRequest = (service: Pick<Service, 'id'|'pricing_basis'>, intent: 'booking'|'quote') => {
    setSelectedService(service.id);
    setPricingBasis(service.pricing_basis.find(x => !['site_quote','hybrid','recurring_package'].includes(x)) || '');
    setPricingPreview(null); setRequestIntent(intent);
    if (user?.account_type === 'customer') { window.history.pushState({}, '', '/account'); setPage('customer'); return; }
    if (user?.account_type === 'staff') { setError('Service requests must be submitted from a customer account.'); return; }
    setAuthMode('register'); navigatePublic('/#signin', 'home');
  };
  useEffect(() => {
    const onPopState = () => { setPage(pageFromLocation()); setDetailSlug(serviceSlugFromLocation()); setMobileMenuOpen(false); };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const loadPublic = useCallback(async () => {
    const [data, zoneData] = await Promise.all([
      api<{services: Service[]}>('/api/public/services'),
      api<{zones: Zone[]}>('/api/public/zones'),
    ]);
    setPublicServices(data.services); setZones(zoneData.zones);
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
  const loadCustomer = useCallback(async () => {
    const a=await api<{addresses: {id:string;label:string;address:Record<string,string>}[]}>('/api/customer/addresses');
    setCustomerAddresses(a.addresses);
    if (!selectedAddress && a.addresses[0]) setSelectedAddress(a.addresses[0].id);
  }, [selectedAddress]);
  useEffect(() => {
    let alive = true;
    Promise.all([
      api<{user:User|null}>('/api/auth/me'),
      api<{services:Service[]}>('/api/public/services'),
      api<{zones:Zone[]}>('/api/public/zones'),
    ]).then(([identity,catalogue,zoneData]) => {
      if (!alive) return;
      setUser(identity.user); setPublicServices(catalogue.services); setZones(zoneData.zones);
      if (!identity.user && page === 'customer') { window.history.replaceState({}, '', '/'); setPage('home'); }
      if (identity.user?.account_type === 'staff') {
        if (page === 'home' || page === 'customer') setPage(identity.user.roles?.some(r => ['SUPER_ADMIN','BUSINESS_ADMIN'].includes(r)) ? 'admin' : 'operations');
        if (identity.user.roles?.some(r => ['SUPER_ADMIN','BUSINESS_ADMIN'].includes(r))) {
          loadAdmin().catch(e => setError(e.message));
        } else {
          if (page === 'home') setPage('operations');
        }
      } else if (identity.user?.account_type === 'customer') {
        if (page === 'home') setPage('customer'); loadCustomer().catch(e => setError(e.message));
      }
    }).catch(e => setError(e.message));
    return () => { alive = false; };
  }, [loadAdmin, loadCustomer]);

  useEffect(() => {
    if (page === 'customer' && requestIntent) {
      const target = requestIntent === 'quote' ? 'quote-request' : 'booking-request';
      requestAnimationFrame(() => document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      setRequestIntent(null);
    }
  }, [page, requestIntent]);

  useEffect(() => {
    if (page === 'service-detail' && detailSlug) {
      const match = publicServices.find(service => slugify(service.code) === detailSlug);
      if (match) setSelectedService(match.id);
    }
  }, [page, detailSlug, publicServices]);

  useEffect(() => {
    if (isPublicRoute(page)) {
      const service = page === 'service-detail' ? publicServices.find(item => slugify(item.code) === detailSlug) : undefined;
      const pageTitle = service ? `${service.name} | MGT Drop & Dash` : page === 'home' ? 'MGT Drop & Dash Laundry | Laundry & Cleaning Services' : `${page === 'how' ? 'How it works' : page === 'contact' ? 'Contact' : page === 'pricing' ? 'Pricing' : 'Services'} | MGT Drop & Dash`;
      document.title = pageTitle;
      const description = service?.description || (page === 'pricing' ? 'Understand how MGT service pricing is calculated from approved rates and quotations.' : page === 'services' ? 'Explore MGT laundry, residential cleaning and commercial cleaning services.' : page === 'how' ? 'See how to choose a service, submit requirements, review pricing and track your MGT request.' : page === 'contact' ? 'Contact MGT Drop & Dash about laundry and cleaning service requirements.' : 'Laundry, residential cleaning and commercial cleaning services from MGT Drop & Dash. Explore services, understand pricing and request service online.');
      const setMeta = (attribute: 'name'|'property', key: string, value: string) => {
        let meta = document.querySelector(`meta[${attribute}="${key}"]`);
        if (!meta) { meta = document.createElement('meta'); meta.setAttribute(attribute, key); document.head.appendChild(meta); }
        meta.setAttribute('content', value.slice(0, 300));
      };
      setMeta('name', 'description', description);
      setMeta('property', 'og:title', pageTitle);
      setMeta('property', 'og:description', description);
      if (window.location.hash === '#signin') requestAnimationFrame(() => document.getElementById('signin')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    }
  }, [page, detailSlug, publicServices]);

  useEffect(() => {
    if (!selectedService || !fulfilment) { setAvailableBranches([]); setSelectedBranch(''); return; }
    let alive=true;
    api<{branches:Branch[]}>(`/api/public/branches?service_id=${encodeURIComponent(selectedService)}&mode=${encodeURIComponent(fulfilment)}`)
      .then(data=>{if(alive){setAvailableBranches(data.branches);setSelectedBranch(data.branches[0]?.id||'');}})
      .catch(e=>{if(alive)setError(e.message);});
    return ()=>{alive=false;};
  },[selectedService,fulfilment]);

  useEffect(() => {
    if(!selectedService||!fulfilment){setAvailableSlots([]);setSelectedSlot('');return;}
    if(!selectedBranch){setAvailableSlots([]);setSelectedSlot('');return;}
    let alive=true;
    const query=new URLSearchParams({service_id:selectedService,mode:fulfilment});
    if(selectedBranch)query.set('branch_id',selectedBranch);
    api<{slots:CapacitySlot[]}>(`/api/public/capacity-slots?${query.toString()}`)
      .then(data=>{if(alive){setAvailableSlots(data.slots);setSelectedSlot(data.slots[0]?.id||'');}})
      .catch(e=>{if(alive)setError(e.message);});
    return ()=>{alive=false;};
  },[selectedService,fulfilment,selectedBranch]);

  const run = async (fn: () => Promise<void>, success?: string) => {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); if (success) setNotice(success); }
    catch (e) { setError(e instanceof Error ? e.message : 'The action could not be completed.'); }
    finally { setBusy(false); }
  };

  const submitAuth = async (event: FormEvent) => {
    event.preventDefault();
    await run(async () => {
      const endpoint = authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const data = await api<{user:User}>(endpoint,{method:'POST',body:JSON.stringify(auth)});
      // Load the canonical server identity (roles and effective permission codes) for the new session.
      const identity = await api<{user:User|null}>('/api/auth/me');
      const signedIn = identity.user || data.user;
      setUser(signedIn);
      if (signedIn.account_type === 'customer') { window.history.pushState({}, '', '/account'); setPage('customer'); await loadCustomer(); }
      else {
        setPage(signedIn.roles?.some(r=>['SUPER_ADMIN','BUSINESS_ADMIN'].includes(r))?'admin':'operations');
        if(signedIn.roles?.some(r=>['SUPER_ADMIN','BUSINESS_ADMIN'].includes(r))){await loadAdmin();}
      }
      await loadPublic();
    }, authMode === 'register' ? 'Customer account created.' : 'Signed in successfully.');
  };

  const logout = () => run(async () => {
    await api('/api/auth/logout',{method:'POST',body:'{}'});
    setUser(null); window.history.pushState({}, '', '/'); setPage('home'); setDetailSlug(''); setServices([]); setBranches([]); setCustomerAddresses([]); setSelectedAddress(''); setCustomerRefreshVersion(v=>v+1);
  },'Signed out.');

  // Phase 8: when the API reports that the session is no longer valid (expired, idle timeout,
  // revoked or suspended) drop the cached identity and every protected view immediately.
  useEffect(() => {
    const onExpired = () => {
      setUser(null); setServices([]); setBranches([]); setStaffQuotes([]); setCapacitySlots([]); setCustomerAddresses([]); setSelectedAddress('');
      setPage(current => isPublicRoute(current) ? current : 'home');
      if (!isPublicRoute(pageFromLocation())) window.history.replaceState({}, '', '/');
      setNotice(''); setError(SESSION_EXPIRED_MESSAGE);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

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

  const createQuote = (event:FormEvent) => {
    event.preventDefault();
    run(async()=>{
      const service=publicServices.find(s=>s.id===selectedService);
      if(!service||!service.quote_request_enabled) throw new Error('Choose a service that accepts quote requests.');
      if(service?.service_family==='cleaning'&&service.customer_segment==='both'&&!['residential','commercial'].includes(cleaningSegment)) throw new Error('Choose residential or commercial cleaning for this request.');
      const segment=service?.customer_segment==='both'?cleaningSegment:service?.customer_segment;
      const payload:Record<string,unknown>={service_id:selectedService,fulfilment_mode:fulfilment,scope:{customer_segment:segment,notes:bookingNote}};
      if(selectedBranch)payload.branch_id=selectedBranch;
      if(fulfilment!=='branch_dropoff')payload.address_id=selectedAddress;
      await api('/api/customer/quotes',{method:'POST',body:JSON.stringify(payload)});
      setBookingNote(''); await loadCustomer(); setCustomerRefreshVersion(v=>v+1);
    },'Quote request submitted for assessment.');
  };
  const bookApprovedQuote = (quote:Quote) => run(async()=>{
    if(quote.status!=='approved')throw new Error('Only an approved quotation can be converted into a booking.');
    await api('/api/customer/bookings',{method:'POST',body:JSON.stringify({service_id:quote.service_id,quote_id:quote.id,fulfilment_mode:quote.requested_fulfilment_mode,branch_id:quote.branch_id,address_id:quote.address_id,scope:quote.request_scope||{},idempotency_key:crypto.randomUUID()})});
    setCustomerRefreshVersion(v=>v+1);
  },'Booking request created from the approved quotation.');

  const previewBookingPrice = () => run(async()=>{
    const service=publicServices.find(s=>s.id===selectedService);if(!service)throw new Error('Choose a service first.');
    const segment=service.customer_segment==='both'?cleaningSegment:service.customer_segment;
    const result=await api<{price:{total:string;currency:string}}>('/api/customer/pricing/preview',{method:'POST',body:JSON.stringify({service_id:selectedService,pricing_basis:pricingBasis,quantity:pricingQuantity,branch_id:selectedBranch||null,customer_segment:segment||'both',address_id:selectedAddress||null})});
    setPricingPreview({service_id:selectedService,basis:pricingBasis,quantity:pricingQuantity,branch_id:selectedBranch,segment:segment||service.customer_segment,total:result.price.total,currency:result.price.currency});
  },'Authoritative price calculated.');

  const createBooking = (event: FormEvent) => {
    event.preventDefault();
    run(async () => {
      const service=publicServices.find(s=>s.id===selectedService);
      if (!service) throw new Error('Choose an available service.');
      if(service.service_family==='cleaning'&&service.customer_segment==='both'&&!['residential','commercial'].includes(cleaningSegment)) throw new Error('Choose residential or commercial cleaning for this booking.');
      const segment=service.customer_segment==='both'?cleaningSegment:service.customer_segment;
      const payload:Record<string,unknown>={service_id:selectedService,fulfilment_mode:fulfilment,customer_notes:bookingNote,scope:{customer_segment:segment},idempotency_key:crypto.randomUUID()};
      if(!pricingBasis)throw new Error('This service requires an approved quotation before booking.');
      if(!pricingPreview||pricingPreview.service_id!==selectedService||pricingPreview.basis!==pricingBasis||pricingPreview.quantity!==pricingQuantity||pricingPreview.branch_id!==selectedBranch||pricingPreview.segment!==(segment||service.customer_segment))throw new Error('Calculate the current server price before submitting the booking.');
      payload.pricing_input={pricing_basis:pricingBasis,quantity:pricingQuantity};
      if(selectedSlot)payload.capacity_slot_id=selectedSlot;
      if (fulfilment==='collection_delivery'||fulfilment==='onsite') payload.address_id=selectedAddress;
      if (selectedBranch) payload.branch_id=selectedBranch;
      if (fulfilment==='branch_dropoff'&&!selectedBranch) throw new Error('Choose an available branch for drop-off.');
      await api('/api/customer/bookings',{method:'POST',body:JSON.stringify(payload)});
      setBookingNote(''); await loadCustomer(); setCustomerRefreshVersion(v=>v+1);
    },'Booking request submitted and recorded.');
  };

  const title = page==='admin'?'Administrator control centre':page==='branches'?'Branches & service coverage':page==='customer'?'Customer portal':'Operations workspace';
  const isPublicPage = ['home','services','pricing','how','contact','service-detail'].includes(page);
  const totalChecks = services.reduce((n,s)=>n+s.readiness_checks.length,0);
  const passedChecks = services.reduce((n,s)=>n+s.readiness_checks.filter(c=>c.status==='passed').length,0);

  return <div className="mgt-shell">
    <header className="mgt-header mgt-public-header">
      <button className="mgt-brand" onClick={()=>navigatePublic('/','home')} aria-label="MGT Drop and Dash home"><span className="mgt-mark">M<span>.</span></span><span><b>MGT</b><small>DROP & DASH LAUNDRY</small></span></button>
      <button className="mgt-menu-toggle" aria-label={mobileMenuOpen?'Close navigation':'Open navigation'} aria-expanded={mobileMenuOpen} onClick={()=>setMobileMenuOpen(v=>!v)}>{mobileMenuOpen?'×':'☰'}</button>
      <nav className={`mgt-nav ${mobileMenuOpen?'is-open':''}`} aria-label="Main navigation">
        <button className={page==='home'?'active':''} onClick={()=>navigatePublic('/','home')}>Home</button>
        <button className={page==='services'||page==='service-detail'?'active':''} onClick={()=>navigatePublic('/services','services')}>Services</button>
        <button className={page==='pricing'?'active':''} onClick={()=>navigatePublic('/pricing','pricing')}>Pricing</button>
        <button className={page==='how'?'active':''} onClick={()=>navigatePublic('/how-it-works','how')}>How it works</button>
        <button className={page==='contact'?'active':''} onClick={()=>navigatePublic('/contact','contact')}>Contact</button>
        {user?.account_type==='staff'&&<>{user.roles?.some(r=>['SUPER_ADMIN','BUSINESS_ADMIN'].includes(r))&&<><button className={page==='admin'?'active':''} onClick={()=>run(async()=>{await loadAdmin();setPage('admin');setMobileMenuOpen(false);})}>Administration</button><button className={page==='branches'?'active':''} onClick={()=>run(async()=>{await loadAdmin();setPage('branches');setMobileMenuOpen(false);})}>Branches & zones</button></>}<button className={page==='operations'?'active':''} onClick={()=>run(async()=>{setPage('operations');setMobileMenuOpen(false);})}>Operations</button></>}
        {user?.account_type==='customer'&&<button className={page==='customer'?'active':''} onClick={()=>run(async()=>{await loadCustomer();window.history.pushState({}, '', '/account');setPage('customer');setMobileMenuOpen(false);})}>My account</button>}
      </nav>
      <div className="mgt-account">{user?<><span>{user.display_name||user.email}</span><button className="mgt-button subtle" disabled={busy} onClick={logout}>Sign out</button></>:<button className="mgt-button" onClick={()=>{setAuthMode('login');navigatePublic('/#signin','home');requestAnimationFrame(()=>document.getElementById('signin')?.scrollIntoView({behavior:'smooth',block:'center'}));}}>Sign in</button>}</div>
    </header>

    <main className="mgt-main">
      {error&&<div className="mgt-alert error" role="alert">{error}<button onClick={()=>setError('')}>×</button></div>}
      {notice&&<div className="mgt-alert success" role="status">{notice}<button onClick={()=>setNotice('')}>×</button></div>}
      {!isPublicPage&&<div className="mgt-page-head"><div><p className="mgt-eyebrow">MGT OPERATIONS PLATFORM</p><h1>{title}</h1><p>One connected platform for laundry, residential cleaning and commercial services.</p></div><span className="mgt-live-pill"><i/> API-connected workspace</span></div>}

      {isPublicPage&&<PublicWebsite page={page as 'home'|'services'|'pricing'|'how'|'contact'|'service-detail'} services={publicServices} detailSlug={detailSlug} onNavigate={navigatePublic} onOpenService={openService} onStartRequest={startServiceRequest} signInPanel={<article className="mgt-panel mgt-auth-panel" id="signin">{user?<><h2>Welcome back</h2><p>You are signed in as {user.email}.</p><button className="mgt-button" onClick={()=>{if(user.account_type==='customer'){window.history.pushState({}, '', '/account');loadCustomer().catch(e=>setError(e.message));}setPage(user.account_type==='staff'?'admin':'customer');}}>Open your workspace</button></>:<><h2>{authMode==='login'?'Sign in to MGT':'Create your MGT account'}</h2><p>{authMode==='login'?'Access your bookings and service requests.':'Register to request services and track progress.'}</p><form className="mgt-form" onSubmit={submitAuth}>{authMode==='register'&&<><label>Full name<input required maxLength={160} value={auth.display_name} onChange={e=>setAuth({...auth,display_name:e.target.value})}/></label><label>Phone<input maxLength={40} value={auth.phone} onChange={e=>setAuth({...auth,phone:e.target.value})}/></label></>}<label>Email<input type="email" required autoComplete="email" value={auth.email} onChange={e=>setAuth({...auth,email:e.target.value})}/></label><label>Password<input type="password" required minLength={12} autoComplete={authMode==='login'?'current-password':'new-password'} value={auth.password} onChange={e=>setAuth({...auth,password:e.target.value})}/></label><button className="mgt-button" disabled={busy}>{busy?'Please wait…':authMode==='login'?'Sign in':'Create account'}</button></form><button className="mgt-text-button" onClick={()=>setAuthMode(authMode==='login'?'register':'login')}>{authMode==='login'?'New to MGT? Create an account':'Already registered? Sign in'}</button></>}</article>} />}

      {page==='admin'&&user?.account_type==='staff'&&user.roles?.some(r=>['SUPER_ADMIN','BUSINESS_ADMIN'].includes(r))&&<div className="mgt-stack">
        <AdminOperationsPortal user={user} adminMode />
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
        {user.roles?.some(r=>['SUPER_ADMIN','BUSINESS_ADMIN'].includes(r))&&<CustomerSupportInbox/>}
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

      {page==='customer'&&user?.account_type==='customer'&&<div className="mgt-stack">
        <CustomerPortal refreshVersion={customerRefreshVersion} onBookApprovedQuote={bookApprovedQuote} onLogout={logout} onRequestService={()=>document.getElementById('booking-request')?.scrollIntoView({behavior:'smooth',block:'start'})} onRequestQuote={()=>document.getElementById('quote-request')?.scrollIntoView({behavior:'smooth',block:'start'})}/>
        <section className="mgt-panel" id="booking-request"><h2>Request a service</h2><p>Only currently bookable services can be requested. Your request is confirmed after the server records it.</p>
          {publicServices.filter(s=>s.bookable).length===0?<div className="mgt-empty">No public booking services are available at the moment.</div>:<form className="mgt-form mgt-booking-form" onSubmit={createBooking}>
            <label>Service<select required value={selectedService} onChange={e=>{setSelectedService(e.target.value);setPricingPreview(null);const selected=publicServices.find(s=>s.id===e.target.value);const modes=selected?.fulfilment_modes||[];if(modes.length)setFulfilment(modes[0]);setPricingBasis(selected?.pricing_basis?.find(x=>!['site_quote','hybrid','recurring_package'].includes(x))||'');}}><option value="">Choose a service</option>{publicServices.filter(s=>s.bookable).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label>Fulfilment method<select value={fulfilment} onChange={e=>setFulfilment(e.target.value)}>{(publicServices.find(s=>s.id===selectedService)?.fulfilment_modes||[]).map(mode=><option key={mode} value={mode}>{fmt(mode)}</option>)}</select></label>
            {<label>Service branch<select value={selectedBranch} onChange={e=>{setSelectedBranch(e.target.value);setPricingPreview(null);}} required={fulfilment==='branch_dropoff'}><option value="">Choose a branch</option>{availableBranches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
            {availableSlots.length>0&&<label>Available time slot<select value={selectedSlot} onChange={e=>setSelectedSlot(e.target.value)}><option value="">Request without reserving a slot</option>{availableSlots.map(slot=><option key={slot.id} value={slot.id}>{new Date(slot.starts_at).toLocaleString()} · {slot.remaining} places remaining</option>)}</select></label>}
            {(fulfilment==='collection_delivery'||fulfilment==='onsite')&&<label>Service address<select value={selectedAddress} onChange={e=>{setSelectedAddress(e.target.value);setPricingPreview(null);}} required><option value="">Choose address</option>{customerAddresses.map(a=><option key={a.id} value={a.id}>{a.label}</option>)}</select></label>}
            {publicServices.find(s=>s.id===selectedService)?.service_family==='cleaning'&&publicServices.find(s=>s.id===selectedService)?.customer_segment==='both'&&<label>Cleaning customer type<select value={cleaningSegment} onChange={e=>{setCleaningSegment(e.target.value);setPricingPreview(null);}}><option value="">Choose customer type</option><option value="residential">Residential</option><option value="commercial">Office / commercial</option></select></label>}
            <label>Pricing basis<select required value={pricingBasis} onChange={e=>{setPricingBasis(e.target.value);setPricingPreview(null);}}><option value="">Choose pricing basis</option>{(publicServices.find(s=>s.id===selectedService)?.pricing_basis||[]).filter(x=>!['site_quote','hybrid','recurring_package'].includes(x)).map(x=><option key={x} value={x}>{fmt(x)}</option>)}</select></label>
            <label>Quantity<input required inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,3})?" value={pricingQuantity} onChange={e=>{setPricingQuantity(e.target.value);setPricingPreview(null);}}/></label>
            <button type="button" className="mgt-button subtle" disabled={busy||!selectedService||!pricingBasis} onClick={previewBookingPrice}>Calculate price</button>
            {pricingPreview&&<p className="mgt-price-preview">Server-calculated estimate: <b>{pricingPreview.currency} {pricingPreview.total}</b>. The same rules will be rechecked when the booking is submitted.</p>}
            <label>Instructions<textarea value={bookingNote} onChange={e=>setBookingNote(e.target.value)} maxLength={2000} rows={3}/></label>
            <button className="mgt-button" disabled={busy||!selectedService||!pricingPreview}>Submit booking request</button>
          </form>}
        </section>
        <section className="mgt-panel" id="quote-request"><h2>Request an assessment / quote</h2><p>For services that require assessment or a site quote, MGT will review the scope before issuing a price.</p>
          {publicServices.filter(s=>s.quote_request_enabled).length===0?<div className="mgt-empty">No quote-only services are currently published.</div>:<form className="mgt-form mgt-booking-form" onSubmit={createQuote}>
            <label>Service<select required value={selectedService} onChange={e=>{setSelectedService(e.target.value);setPricingPreview(null);const selected=publicServices.find(s=>s.id===e.target.value);const modes=selected?.fulfilment_modes||[];if(modes.length)setFulfilment(modes[0]);setPricingBasis(selected?.pricing_basis?.find(x=>!['site_quote','hybrid','recurring_package'].includes(x))||'');}}><option value="">Choose a quote service</option>{publicServices.filter(s=>s.quote_request_enabled).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label>Fulfilment method<select value={fulfilment} onChange={e=>setFulfilment(e.target.value)}>{(publicServices.find(s=>s.id===selectedService)?.fulfilment_modes||[]).map(mode=><option key={mode} value={mode}>{fmt(mode)}</option>)}</select></label>
            <label>Service branch<select value={selectedBranch} onChange={e=>{setSelectedBranch(e.target.value);setPricingPreview(null);}} required={fulfilment==='branch_dropoff'}><option value="">Choose branch</option>{availableBranches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>{fulfilment!=='branch_dropoff'&&<label>Service address<select value={selectedAddress} onChange={e=>{setSelectedAddress(e.target.value);setPricingPreview(null);}} required><option value="">Choose address</option>{customerAddresses.map(a=><option key={a.id} value={a.id}>{a.label}</option>)}</select></label>}
            {publicServices.find(s=>s.id===selectedService)?.service_family==='cleaning'&&publicServices.find(s=>s.id===selectedService)?.customer_segment==='both'&&<label>Cleaning customer type<select value={cleaningSegment} onChange={e=>{setCleaningSegment(e.target.value);setPricingPreview(null);}}><option value="">Choose customer type</option><option value="residential">Residential</option><option value="commercial">Office / commercial</option></select></label>}
            <label>Scope / instructions<textarea value={bookingNote} onChange={e=>setBookingNote(e.target.value)} rows={3}/></label><button className="mgt-button" disabled={busy||!selectedService}>Submit quote request</button>
          </form>}
        </section>
      </div>}

      {page==='operations'&&user?.account_type==='staff'&&<div className="mgt-stack">
        <AdminOperationsPortal user={user} />
        {user.roles?.some(r=>['CUSTOMER_SUPPORT','SUPER_ADMIN','BUSINESS_ADMIN','OPERATIONS_MANAGER','BRANCH_MANAGER'].includes(r))&&<CustomerSupportInbox/>}
      </div>}
    </main>
    <footer className={`mgt-footer ${isPublicPage?"mgt-public-footer":""}`}><span>© {new Date().getFullYear()} MGT Drop & Dash Laundry</span><span>{isPublicPage?"Laundry care · Residential cleaning · Commercial cleaning":"Independent MGT infrastructure · KES · Africa/Nairobi"}</span>{isPublicPage&&<button className="mgt-inline-link" onClick={()=>navigatePublic("/contact","contact")}>Contact MGT <span>→</span></button>}</footer>
  </div>;
}
