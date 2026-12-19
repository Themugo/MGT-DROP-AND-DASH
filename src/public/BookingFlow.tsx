// Phase 5: the one public booking and quotation journey.
//
// This is a front end for the EXISTING Phase 4/6 workflows only. It calls:
//   GET  /api/public/branches, /api/public/capacity-slots        (availability)
//   GET/POST /api/customer/addresses                              (service location + zone)
//   POST /api/customer/pricing/preview                            (authoritative server estimate)
//   POST /api/customer/bookings                                   (booking request, idempotent)
//   POST /api/customer/quotes                                     (quotation request)
// It never calculates a price, never sends a price, and only shows a confirmation after the API
// has acknowledged and recorded the request.
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { apiRequest, ApiError } from '../lib/http';
import type { Mode, PublicService, PublicZone } from './catalogue';
import { FAMILY_LABEL, MODE_LABEL, QUOTE_BASES, audienceText, money, priceSummary, servesSegment, summaryText } from './catalogue';
import { Icon, ServiceImage } from './Illustrations';
import { Link, NavContext } from './SiteChrome';
import { AuthPanel } from './AuthPanel';
import type { SessionUser } from './AuthPanel';

type Branch = { id: string; name: string; address?: Record<string, string> | null };
type Slot = { id: string; starts_at: string; ends_at: string; remaining: number };
type Address = { id: string; label: string; address: Record<string, string>; zone_id: string | null; access_instructions?: string };
type Estimate = { key: string; total: string; currency: string };
type Done = { kind: 'booking'; number: string; status: string; estimate: string | null; currency: string } | { kind: 'quote'; number: string; status: string };

const BASIS_LABEL: Record<string, string> = { per_kg: 'Weight (kg)', per_item: 'Number of items', per_garment: 'Number of garments', fixed_package: 'Number of packages', per_room: 'Number of rooms', per_area: 'Area (square metres)', hourly: 'Hours', team_hour: 'Team hours' };
const WHOLE = ['per_item', 'per_garment', 'fixed_package', 'per_room'];
const when = (iso: string) => new Date(iso).toLocaleString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Nairobi' });
const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

function Step({ n, title, done, disabled, children }: { n: number; title: string; done?: boolean; disabled?: boolean; children: ReactNode }) {
  return <section className={`mgt-step ${done ? 'is-done' : ''} ${disabled ? 'is-disabled' : ''}`} aria-labelledby={`step-${n}`} aria-disabled={disabled || undefined}>
    <h2 id={`step-${n}`}><span className="mgt-step-no">{done ? <Icon.check /> : n}</span>{title}</h2>
    {!disabled && <div className="mgt-step-body">{children}</div>}
  </section>;
}

export function ServicePicker({ services, intent }: { services: PublicService[]; intent: 'booking' | 'quote' }) {
  const [family, setFamily] = useState<'all' | 'laundry' | 'cleaning'>('all');
  const [segment, setSegment] = useState<'all' | 'residential' | 'commercial'>('all');
  const list = services.filter(s => (intent === 'quote' ? s.quote_request_enabled : (s.bookable && s.available_modes.length > 0) || s.quote_request_enabled)
    && (family === 'all' || s.service_family === family) && (segment === 'all' || servesSegment(s, segment)));
  return <div className="mgt-picker">
    <div className="mgt-filters">
      <fieldset className="mgt-chip-group"><legend className="mgt-sr">Service type</legend>{(['all', 'laundry', 'cleaning'] as const).map(f => <label key={f} className={family === f ? 'is-on' : ''}><input type="radio" name="pick-family" checked={family === f} onChange={() => setFamily(f)} />{f === 'all' ? 'All' : FAMILY_LABEL[f]}</label>)}</fieldset>
      <fieldset className="mgt-chip-group"><legend className="mgt-sr">Customer type</legend>{(['all', 'residential', 'commercial'] as const).map(f => <label key={f} className={segment === f ? 'is-on' : ''}><input type="radio" name="pick-segment" checked={segment === f} onChange={() => setSegment(f)} />{f === 'all' ? 'Everyone' : f === 'residential' ? 'My home' : 'My business'}</label>)}</fieldset>
    </div>
    {list.length ? <ul className="mgt-pick-list">{list.map(s => <li key={s.id}><Link to={`/book/${s.slug}${intent === 'quote' ? '?intent=quote' : ''}`}>
      <span className="mgt-pick-media"><ServiceImage service={s} /></span>
      <span className="mgt-pick-text"><b>{s.name}</b><small>{summaryText(s)}</small><em>{priceSummary(s).headline} · {audienceText(s)}</em></span><Icon.arrow /></Link></li>)}</ul>
      : <div className="mgt-empty-state is-compact"><h3>No services match</h3><p>{services.length ? 'Try another filter.' : 'No services are open for online booking yet. Please check back soon.'}</p></div>}
  </div>;
}

export function BookingFlow({ service, zones, user, intent: initialIntent, onSignedIn, onSubmitted }: {
  service: PublicService | null; zones: PublicZone[]; user: SessionUser | null; intent: 'booking' | 'quote';
  onSignedIn: (user: SessionUser, mode: 'login' | 'register') => void | Promise<void>; onSubmitted: () => void;
}) {
  const navigate = useContext(NavContext);
  const [intent, setIntent] = useState<'booking' | 'quote'>(initialIntent);
  const [segment, setSegment] = useState<'' | 'residential' | 'commercial'>('');
  const [mode, setMode] = useState<Mode | ''>('');
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branch, setBranch] = useState('');
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slot, setSlot] = useState('');
  const [details, setDetails] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressId, setAddressId] = useState('');
  const [addingAddress, setAddingAddress] = useState(false);
  const [addressForm, setAddressForm] = useState({ label: 'Home', line1: '', area: '', city: 'Nairobi', phone: '', zone_id: '', access_instructions: '' });
  const [basis, setBasis] = useState('');
  const [quantity, setQuantity] = useState('');
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [priceProblem, setPriceProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<Done | null>(null);
  const idempotency = useRef(newKey());

  const isCustomer = user?.account_type === 'customer';
  const measuredBases = useMemo(() => (service?.pricing_basis || []).filter(b => !QUOTE_BASES.includes(b)), [service]);
  const canBook = !!service?.bookable && measuredBases.length > 0 && (service?.available_modes.length || 0) > 0;
  const canQuote = !!service?.quote_request_enabled;
  const modes = service ? (intent === 'quote' ? service.fulfilment_modes.filter(m => service.availability[m]?.available) : service.available_modes) : [];
  const needsSegment = service?.customer_segment === 'both';
  const effectiveSegment = needsSegment ? segment : service?.customer_segment || '';
  const coveredZones = mode && service ? service.availability[mode]?.zones || [] : [];
  const needsAddress = mode === 'collection_delivery' || mode === 'onsite';
  // Mirrors the booking API: collection needs a covered zone; on-site needs a covered zone unless a serving branch is chosen.
  const addressCovered = (a: Address) => !needsAddress || coveredZones.some(z => z.id === a.zone_id) || (mode === 'onsite' && !!branch);
  const chosenAddress = addresses.find(a => a.id === addressId);

  // Reset everything when the service changes; choose sensible defaults from what is actually available.
  useEffect(() => {
    setIntent(initialIntent === 'quote' && service?.quote_request_enabled ? 'quote' : service && !(service.bookable && service.pricing_basis.some(b => !QUOTE_BASES.includes(b)) && service.available_modes.length) && service.quote_request_enabled ? 'quote' : 'booking');
    setSegment(''); setMode(''); setBranch(''); setSlot(''); setDetails({}); setNotes('');
    setBasis(''); setQuantity(''); setEstimate(null); setPriceProblem(''); setDone(null); setError(''); idempotency.current = newKey();
  }, [service?.id, initialIntent]);
  useEffect(() => { if (modes.length === 1 && !mode) setMode(modes[0]); }, [modes.join(','), mode]);
  useEffect(() => { if (measuredBases.length === 1) setBasis(measuredBases[0]); }, [measuredBases]);
  useEffect(() => { if (!isCustomer) { setAddresses([]); return; }
    apiRequest<{ addresses: Address[] }>('/api/customer/addresses').then(d => setAddresses(d.addresses)).catch(e => setError(e.message)); }, [isCustomer, user?.id]);
  useEffect(() => { // branches offering this service + method
    setBranch(''); setBranches([]);
    if (!service || !mode) return;
    let alive = true;
    apiRequest<{ branches: Branch[] }>(`/api/public/branches?service_id=${encodeURIComponent(service.id)}&mode=${encodeURIComponent(mode)}`)
      .then(d => { if (alive) { setBranches(d.branches); if (d.branches.length === 1) setBranch(d.branches[0].id); } }).catch(e => alive && setError(e.message));
    return () => { alive = false; };
  }, [service?.id, mode]);
  useEffect(() => { // open capacity for this service, method and branch
    setSlot(''); setSlots([]);
    if (!service || !mode || intent !== 'booking') return;
    let alive = true;
    const q = new URLSearchParams({ service_id: service.id, mode });
    if (branch) q.set('branch_id', branch);
    apiRequest<{ slots: Slot[] }>(`/api/public/capacity-slots?${q}`).then(d => alive && setSlots(d.slots)).catch(() => alive && setSlots([]));
    return () => { alive = false; };
  }, [service?.id, mode, branch, intent]);
  useEffect(() => { if (addressId && chosenAddress && !addressCovered(chosenAddress)) setAddressId(''); }, [mode, branch]);
  useEffect(() => { if (!addressId) { const first = addresses.find(addressCovered); if (first) setAddressId(first.id); } }, [addresses, mode]);

  if (!service) return null;
  const priceKey = [service.id, basis, quantity, branch, effectiveSegment, addressId].join('|');
  const estimateFresh = estimate?.key === priceKey;
  const detailsComplete = (!needsSegment || !!segment) && !!mode && (mode !== 'branch_dropoff' || !!branch);
  const locationComplete = !needsAddress || (!!chosenAddress && addressCovered(chosenAddress));
  const ready = detailsComplete && isCustomer && locationComplete && (intent === 'quote' || estimateFresh);
  const set = (k: string, v: string) => setDetails(d => ({ ...d, [k]: v }));

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.'); } finally { setBusy(false); }
  };
  const saveAddress = () => run(async () => {
    const r = await apiRequest<{ address: Address }>('/api/customer/addresses', { method: 'POST', body: JSON.stringify({ label: addressForm.label, address: { line1: addressForm.line1, area: addressForm.area, city: addressForm.city, phone: addressForm.phone }, zone_id: addressForm.zone_id || null, access_instructions: addressForm.access_instructions }) });
    setAddresses(a => [...a, r.address]); setAddressId(r.address.id); setAddingAddress(false);
  });
  const calculate = () => run(async () => {
    setPriceProblem('');
    try {
      const r = await apiRequest<{ price: { total: string; currency: string } }>('/api/customer/pricing/preview', { method: 'POST', body: JSON.stringify({ service_id: service.id, pricing_basis: basis, quantity, branch_id: branch || null, customer_segment: effectiveSegment || 'both', address_id: addressId || null }) });
      setEstimate({ key: priceKey, total: r.price.total, currency: r.price.currency });
    } catch (e) {
      if (e instanceof ApiError && (e.code === 'pricing_unconfigured' || e.code === 'quote_required')) { setEstimate(null); setPriceProblem(e.message); return; }
      throw e;
    }
  });
  const scope = () => {
    const filled = Object.fromEntries(Object.entries(details).filter(([, v]) => v.trim()));
    return { customer_segment: effectiveSegment || undefined, details: filled, ...(intent === 'quote' ? { notes } : {}) };
  };
  const submit = () => { if (!ready) return; run(async () => {
    if (intent === 'booking') {
      const payload: Record<string, unknown> = { service_id: service.id, fulfilment_mode: mode, customer_notes: notes, scope: scope(), idempotency_key: idempotency.current, pricing_input: { pricing_basis: basis, quantity } };
      if (branch) payload.branch_id = branch;
      if (needsAddress) payload.address_id = addressId;
      if (slot) payload.capacity_slot_id = slot;
      const r = await apiRequest<{ booking: { booking_number: string; status: string; estimated_total: string | null; currency: string } }>('/api/customer/bookings', { method: 'POST', body: JSON.stringify(payload) });
      setDone({ kind: 'booking', number: r.booking.booking_number, status: r.booking.status, estimate: r.booking.estimated_total, currency: r.booking.currency || 'KES' });
    } else {
      const payload: Record<string, unknown> = { service_id: service.id, fulfilment_mode: mode, scope: scope() };
      if (branch) payload.branch_id = branch;
      if (needsAddress) payload.address_id = addressId;
      const r = await apiRequest<{ quote: { quote_number: string; status: string } }>('/api/customer/quotes', { method: 'POST', body: JSON.stringify(payload) });
      setDone({ kind: 'quote', number: r.quote.quote_number, status: r.quote.status });
    }
    idempotency.current = newKey(); onSubmitted();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }); };

  if (done) return <div className="mgt-book-done" role="status">
    <span className="mgt-done-icon"><Icon.check /></span>
    <h2>{done.kind === 'booking' ? 'Booking request received' : 'Quote request received'}</h2>
    <p>MGT has recorded your {done.kind === 'booking' ? 'booking request' : 'quote request'} for <b>{service.name}</b>.</p>
    <dl><div><dt>Reference</dt><dd>{done.number}</dd></div><div><dt>Status</dt><dd>{done.status.replaceAll('_', ' ')}</dd></div>
      {done.kind === 'booking' && done.estimate && <div><dt>Calculated estimate</dt><dd>{money(done.currency, done.estimate)}</dd></div>}</dl>
    <p className="mgt-note">{done.kind === 'booking' ? 'This is a request, not yet a confirmed booking. MGT will confirm it and reserve your time; the confirmed charge is set at that point. You will see every update in your account.' : 'MGT will assess your requirements and send a quotation to your account for approval. Nothing is booked or charged until you accept it.'}</p>
    <div className="mgt-hero-ctas"><Link to="/account" className="mgt-btn mgt-btn-primary">Go to my account</Link><Link to="/services" className="mgt-btn mgt-btn-ghost">Browse more services</Link></div>
  </div>;

  const familyFields = service.service_family === 'laundry' ? <>
    <label>Special care or stain notes <span className="mgt-optional">(optional)</span><input maxLength={300} value={details.special_care || ''} onChange={e => set('special_care', e.target.value)} placeholder="e.g. wine stain on a white shirt, wool jumper" /></label>
  </> : effectiveSegment === 'commercial' ? <>
    <label>Business or organisation<input maxLength={160} value={details.organisation || ''} onChange={e => set('organisation', e.target.value)} /></label>
    <label>Premises type<select value={details.premises_type || ''} onChange={e => set('premises_type', e.target.value)}><option value="">Choose</option><option>Office</option><option>Retail / shop</option><option>Restaurant / hospitality</option><option>Warehouse / industrial</option><option>Clinic / healthcare</option><option>School / institution</option><option>Other</option></select></label>
    <label>Approximate size <span className="mgt-optional">(optional)</span><input maxLength={60} value={details.premises_size || ''} onChange={e => set('premises_size', e.target.value)} placeholder="e.g. 250 m² or 3 floors" /></label>
    <label>How often? <select value={details.frequency || ''} onChange={e => set('frequency', e.target.value)}><option value="">Choose</option><option>One-off</option><option>Daily</option><option>Weekly</option><option>Fortnightly</option><option>Monthly</option></select></label>
    <label className="mgt-check-row"><input type="checkbox" checked={details.site_assessment === 'requested'} onChange={e => set('site_assessment', e.target.checked ? 'requested' : '')} />Please arrange a site assessment</label>
  </> : <>
    <label>Property type<select value={details.property_type || ''} onChange={e => set('property_type', e.target.value)}><option value="">Choose</option><option>Apartment</option><option>House</option><option>Townhouse</option><option>Other</option></select></label>
    <label>Number of rooms <span className="mgt-optional">(optional)</span><input inputMode="numeric" pattern="[0-9]{1,3}" maxLength={3} value={details.rooms || ''} onChange={e => set('rooms', e.target.value)} /></label>
    <label>Approximate size <span className="mgt-optional">(optional)</span><input maxLength={60} value={details.property_size || ''} onChange={e => set('property_size', e.target.value)} placeholder="e.g. 3 bedrooms, 120 m²" /></label>
  </>;

  // A <div>, not a <form>: the inline sign-in panel has its own form and forms must not be nested.
  return <div className="mgt-book-flow">
    {error && <div className="mgt-form-error" role="alert">{error}</div>}
    {canBook && canQuote && <div className="mgt-intent-switch" role="radiogroup" aria-label="Request type">
      <label className={intent === 'booking' ? 'is-on' : ''}><input type="radio" name="intent" checked={intent === 'booking'} onChange={() => setIntent('booking')} />Book this service</label>
      <label className={intent === 'quote' ? 'is-on' : ''}><input type="radio" name="intent" checked={intent === 'quote'} onChange={() => setIntent('quote')} />Request a custom quote</label>
    </div>}
    {!canBook && !canQuote && <div className="mgt-form-error" role="alert">This service is not open for online booking in any service area yet.</div>}

    <Step n={1} title="Service details" done={detailsComplete}>
      <div className="mgt-form-grid">
        {needsSegment && <fieldset className="mgt-choice-row"><legend>Is this for your home or your business?</legend>
          {(['residential', 'commercial'] as const).map(sg => <label key={sg} className={segment === sg ? 'is-on' : ''}><input type="radio" name="segment" required checked={segment === sg} onChange={() => { setSegment(sg); setEstimate(null); }} />{sg === 'residential' ? 'My home' : 'My business'}</label>)}</fieldset>}
        <fieldset className="mgt-choice-row"><legend>How should MGT fulfil it?</legend>
          {modes.length ? modes.map(m => <label key={m} className={mode === m ? 'is-on' : ''}><input type="radio" name="mode" required checked={mode === m} onChange={() => { setMode(m); setEstimate(null); }} />{MODE_LABEL[m]}</label>)
            : <p className="mgt-note">No fulfilment option is open for this service yet.</p>}</fieldset>
        {mode && branches.length > 0 && <label>{mode === 'branch_dropoff' ? 'Drop-off branch' : 'Serving branch'} {mode !== 'branch_dropoff' && <span className="mgt-optional">(optional)</span>}
          <select value={branch} required={mode === 'branch_dropoff'} onChange={e => { setBranch(e.target.value); setEstimate(null); }}>
            <option value="">{mode === 'branch_dropoff' ? 'Choose a branch' : 'Any branch'}</option>{branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
        {mode === 'branch_dropoff' && !branches.length && <p className="mgt-note">No branch currently accepts drop-off for this service.</p>}
        {intent === 'booking' && mode && <label>Preferred time {slots.length ? '' : <span className="mgt-optional">(MGT will propose a time)</span>}
          <select value={slot} onChange={e => setSlot(e.target.value)} disabled={!slots.length}>
            <option value="">{slots.length ? 'No preference – MGT will propose a time' : 'No open times published'}</option>
            {slots.map(s => <option key={s.id} value={s.id}>{when(s.starts_at)} · {s.remaining} {s.remaining === 1 ? 'place' : 'places'} left</option>)}</select></label>}
        {familyFields}
        <label className="mgt-span-2">{intent === 'quote' ? 'Describe the work' : 'Instructions for the MGT team'} {intent === 'booking' && <span className="mgt-optional">(optional)</span>}
          <textarea rows={3} maxLength={2000} value={notes} onChange={e => setNotes(e.target.value)} placeholder={intent === 'quote' ? 'Scope, rooms or areas, access, timing and anything MGT should know' : 'Anything MGT should know'} /></label>
      </div>
    </Step>

    <Step n={2} title="Your MGT account" done={isCustomer} disabled={!detailsComplete}>
      {isCustomer ? <p className="mgt-signed-in"><Icon.account />Signed in as <b>{user?.display_name || user?.email}</b></p>
        : user?.account_type === 'staff' ? <p className="mgt-form-error" role="alert">Service requests must be made from a customer account. Sign out of the staff workspace to book as a customer.</p>
          : <AuthPanel initialMode="register" onSignedIn={onSignedIn} title="Sign in or create an account" intro="Your details stay on this page. We use your account to confirm the request and send you updates." />}
    </Step>

    {needsAddress && <Step n={3} title="Service address" done={locationComplete && !!chosenAddress} disabled={!detailsComplete || !isCustomer}>
      {coveredZones.length > 0 ? <p className="mgt-note">Covered areas for {MODE_LABEL[mode as Mode].toLowerCase()}: {coveredZones.map(z => z.name).join(', ')}.</p>
        : <p className="mgt-note">Choose the address for this service; coverage is checked when you submit.</p>}
      {addresses.length > 0 && <fieldset className="mgt-address-list"><legend className="mgt-sr">Saved addresses</legend>
        {addresses.map(a => { const ok = addressCovered(a); const zone = zones.find(z => z.id === a.zone_id);
          return <label key={a.id} className={`${addressId === a.id ? 'is-on' : ''} ${ok ? '' : 'is-off'}`}>
            <input type="radio" name="address" disabled={!ok} checked={addressId === a.id} onChange={() => { setAddressId(a.id); setEstimate(null); }} />
            <span><b>{a.label}</b>{[a.address.line1, a.address.area, a.address.city].filter(Boolean).join(', ')}<small>{zone ? zone.name : 'No service area selected'}{ok ? '' : ' · outside coverage for this service'}</small></span></label>; })}
      </fieldset>}
      {!addingAddress ? <button type="button" className="mgt-btn mgt-btn-ghost" onClick={() => { setAddingAddress(true); setAddressForm(f => ({ ...f, zone_id: coveredZones[0]?.id || '' })); }}>+ Add an address</button>
        : <div className="mgt-subform"><div className="mgt-form-grid">
          <label>Label<input maxLength={80} value={addressForm.label} onChange={e => setAddressForm({ ...addressForm, label: e.target.value })} /></label>
          <label>Service area<select required value={addressForm.zone_id} onChange={e => setAddressForm({ ...addressForm, zone_id: e.target.value })}><option value="">Choose your area</option>{(coveredZones.length ? coveredZones : zones).map(z => <option key={z.id} value={z.id}>{z.name}</option>)}</select></label>
          <label>Building / street<input required maxLength={180} value={addressForm.line1} onChange={e => setAddressForm({ ...addressForm, line1: e.target.value })} /></label>
          <label>Area / estate<input required maxLength={120} value={addressForm.area} onChange={e => setAddressForm({ ...addressForm, area: e.target.value })} /></label>
          <label>City<input required maxLength={100} value={addressForm.city} onChange={e => setAddressForm({ ...addressForm, city: e.target.value })} /></label>
          <label>Contact phone <span className="mgt-optional">(optional)</span><input type="tel" maxLength={40} value={addressForm.phone} onChange={e => setAddressForm({ ...addressForm, phone: e.target.value })} /></label>
          <label className="mgt-span-2">Access instructions <span className="mgt-optional">(optional)</span><input maxLength={1000} value={addressForm.access_instructions} onChange={e => setAddressForm({ ...addressForm, access_instructions: e.target.value })} placeholder="Gate code, parking, floor, who to ask for" /></label>
        </div>
        {coveredZones.length > 0 && <p className="mgt-note">If your area is not listed, this service is not yet available at your address.</p>}
        <div className="mgt-hero-ctas"><button type="button" className="mgt-btn mgt-btn-primary" disabled={busy || !addressForm.zone_id || !addressForm.line1.trim() || !addressForm.area.trim() || !addressForm.city.trim()} onClick={saveAddress}>Save address</button><button type="button" className="mgt-btn mgt-btn-ghost" onClick={() => setAddingAddress(false)}>Cancel</button></div></div>}
    </Step>}

    {intent === 'booking' && <Step n={needsAddress ? 4 : 3} title="Your price" done={estimateFresh} disabled={!detailsComplete || !isCustomer || !locationComplete}>
      <div className="mgt-form-grid">
        {measuredBases.length > 1 && <label>Price by<select value={basis} onChange={e => { setBasis(e.target.value); setEstimate(null); }}><option value="">Choose</option>{measuredBases.map(b => <option key={b} value={b}>{BASIS_LABEL[b] || b}</option>)}</select></label>}
        <label>{BASIS_LABEL[basis] || 'Quantity'}{service.service_family === 'laundry' && basis === 'per_kg' && <span className="mgt-optional"> (estimate; weighed at intake)</span>}
          <input inputMode="decimal" required pattern={WHOLE.includes(basis) ? '[0-9]{1,6}' : '[0-9]{1,6}(\\.[0-9]{1,3})?'} value={quantity} onChange={e => { setQuantity(e.target.value.trim()); setEstimate(null); }} /></label>
      </div>
      <button type="button" className="mgt-btn mgt-btn-outline" disabled={busy || !basis || !/^\d{1,6}(\.\d{1,3})?$/.test(quantity) || (WHOLE.includes(basis) && !/^\d+$/.test(quantity))} onClick={calculate}>Calculate estimate</button>
      {estimateFresh && estimate && <p className="mgt-estimate" role="status"><span>Calculated estimate</span><b>{money(estimate.currency, estimate.total)}</b><small>Calculated by MGT’s pricing service from current approved rates. It is re-checked when you submit and confirmed by MGT.</small></p>}
      {priceProblem && <div className="mgt-callout is-warn" role="status"><Icon.list /><div><p>{priceProblem}</p>{canQuote ? <button type="button" className="mgt-btn mgt-btn-primary mgt-btn-sm" onClick={() => setIntent('quote')}>Request a custom quote instead</button> : <p>Please contact MGT about this service.</p>}</div></div>}
    </Step>}

    <Step n={(needsAddress ? 4 : 3) + (intent === 'booking' ? 1 : 0)} title="Review and send" disabled={!ready}>
      <dl className="mgt-review">
        <div><dt>Service</dt><dd>{service.name}</dd></div>
        <div><dt>Request</dt><dd>{intent === 'booking' ? 'Booking request' : 'Quote request'}</dd></div>
        {effectiveSegment && <div><dt>For</dt><dd>{effectiveSegment === 'residential' ? 'Home' : effectiveSegment === 'commercial' ? 'Business' : 'Home or business'}</dd></div>}
        {mode && <div><dt>Fulfilment</dt><dd>{MODE_LABEL[mode]}{branch ? ` · ${branches.find(b => b.id === branch)?.name || ''}` : ''}</dd></div>}
        {chosenAddress && needsAddress && <div><dt>Address</dt><dd>{chosenAddress.label}</dd></div>}
        {slot && <div><dt>Time</dt><dd>{when(slots.find(s => s.id === slot)?.starts_at || '')}</dd></div>}
        {intent === 'booking' && estimate && <div><dt>Calculated estimate</dt><dd>{money(estimate.currency, estimate.total)}</dd></div>}
      </dl>
      <button type="button" className="mgt-btn mgt-btn-primary mgt-btn-lg" disabled={busy || !ready} onClick={submit}>{busy ? 'Sending…' : intent === 'booking' ? 'Send booking request' : 'Send quote request'}</button>
      <p className="mgt-note">Nothing is charged now. {intent === 'booking' ? 'MGT confirms the booking before any charge applies.' : 'MGT sends a quote for your approval.'}</p>
    </Step>
    <p className="mgt-note"><button type="button" className="mgt-link-button" onClick={() => navigate('/book')}>Choose a different service</button></p>
  </div>;
}
