// Addresses: Kenyan address fields. Removing an address archives it, so past bookings keep theirs.
import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Address, SectionProps, Zone } from './lib';
import { addressLine, post, put } from './lib';
import { Dialog, Empty, ErrorBox, Feedback, Loading, PageHead, useAction, useResource } from './ui';

const COUNTIES = ['Nairobi', 'Kiambu', 'Kajiado', 'Machakos', 'Mombasa', 'Nakuru', 'Kisumu', 'Uasin Gishu', 'Murang\'a', 'Nyeri', 'Other'];
type Form = { id: string; label: string; building: string; floor_unit: string; line1: string; street: string; area: string; city: string; county: string; landmark: string; phone: string; premises_type: string; zone_id: string; access_instructions: string; is_default: boolean };
const blank: Form = { id: '', label: 'Home', building: '', floor_unit: '', line1: '', street: '', area: '', city: 'Nairobi', county: 'Nairobi', landmark: '', phone: '', premises_type: 'residential', zone_id: '', access_instructions: '', is_default: false };

export function AddressesSection(_: SectionProps) {
  const list = useResource<{ addresses: Address[] }>('/api/customer/addresses');
  const zones = useResource<{ zones: Zone[] }>('/api/public/zones');
  const action = useAction();
  const [form, setForm] = useState<Form | null>(null);
  const [removing, setRemoving] = useState<Address | null>(null);
  const edit = (a?: Address) => setForm(a ? { ...blank, ...a.address, id: a.id, label: a.label, zone_id: a.zone_id || '', access_instructions: a.access_instructions || '', is_default: a.is_default } : { ...blank, is_default: !list.data?.addresses.length });
  const field = (k: keyof Form) => ({ value: String(form?.[k] ?? ''), onChange: (e: { target: { value: string } }) => setForm(f => f && ({ ...f, [k]: e.target.value })) });
  const save = (e: FormEvent) => { e.preventDefault(); if (!form) return; action.run(async () => {
    const { id, label, zone_id, access_instructions, is_default, ...address } = form;
    const payload = { label, zone_id: zone_id || null, access_instructions, is_default, address: Object.fromEntries(Object.entries(address).filter(([, v]) => v !== '')) };
    if (id) await put(`/api/customer/addresses/${id}`, payload); else await post('/api/customer/addresses', payload);
    setForm(null); list.reload();
  }, form.id ? 'Address updated.' : 'Address added.'); };
  const makeDefault = (a: Address) => action.run(async () => { await post(`/api/customer/addresses/${a.id}/default`); list.reload(); }, `${a.label} is now your default address.`);
  const remove = () => removing && action.run(async () => { await post(`/api/customer/addresses/${removing.id}/archive`); setRemoving(null); list.reload(); }, 'Address removed. Past bookings keep their original address.');

  return <div className="cp-section">
    <PageHead kicker="Service locations" title="Addresses" intro="Where we collect, deliver or clean. Your default address is suggested first when you book."
      actions={<button type="button" className="mgt-btn mgt-btn-primary" onClick={() => edit()}>Add address</button>} />
    <Feedback error={form || removing ? '' : action.error} notice={action.notice} onClear={() => action.setNotice('')} />
    {list.loading && !list.data ? <Loading /> : list.error ? <ErrorBox message={list.error} onRetry={list.reload} />
      : !list.data?.addresses.length ? <Empty title="No saved addresses" action={<button type="button" className="mgt-btn mgt-btn-primary" onClick={() => edit()}>Add your first address</button>}>Save your home or business address to book faster.</Empty>
      : <ul className="cp-cards">{list.data.addresses.map(a => <li key={a.id} className="cp-card">
        <div className="cp-card-top"><b>{a.label}</b>{a.is_default && <span className="cp-badge cp-tone-good"><span aria-hidden="true">✓</span>Default</span>}</div>
        <p>{addressLine(a.address)}</p>
        <small>{a.address.premises_type === 'commercial' ? 'Business premises' : 'Home'}{a.address.landmark ? ` · near ${a.address.landmark}` : ''}{a.address.phone ? ` · ${a.address.phone}` : ''}</small>
        <small>{a.zone_name ? `Service area: ${a.zone_name}` : 'No service area chosen. Collection, delivery and cleaning visits need one.'}</small>
        {a.access_instructions && <small>Access: {a.access_instructions}</small>}
        <div className="cp-actions">
          {a.used_by_records ? <span className="cp-muted cp-note">Used by a booking or quotation, so it cannot be edited. Add a new address instead.</span>
            : <button type="button" className="mgt-btn mgt-btn-outline cp-btn-sm" onClick={() => edit(a)}>Edit<span className="cp-sr"> {a.label}</span></button>}
          {!a.is_default && <button type="button" className="mgt-btn mgt-btn-ghost cp-btn-sm" disabled={action.busy} onClick={() => makeDefault(a)}>Make default<span className="cp-sr"> {a.label}</span></button>}
          <button type="button" className="mgt-btn mgt-btn-ghost cp-btn-sm cp-danger-text" onClick={() => setRemoving(a)}>Remove<span className="cp-sr"> {a.label}</span></button>
        </div></li>)}</ul>}

    {form && <Dialog open title={form.id ? 'Edit address' : 'Add an address'} onClose={() => setForm(null)}>
      <form className="cp-form cp-form-grid" onSubmit={save}>
        <label className="cp-field">Label<input required maxLength={80} placeholder="Home, Office…" {...field('label')} /></label>
        <label className="cp-field">Type of premises<select {...field('premises_type')}><option value="residential">Home</option><option value="commercial">Business premises</option></select></label>
        <label className="cp-field">Building or estate name <span className="cp-muted">(optional)</span><input maxLength={120} autoComplete="address-line2" {...field('building')} /></label>
        <label className="cp-field">House, floor or unit <span className="cp-muted">(optional)</span><input maxLength={60} {...field('floor_unit')} /></label>
        <label className="cp-field cp-wide">Address<input required maxLength={180} autoComplete="address-line1" placeholder="e.g. House 12, Kindaruma Road" {...field('line1')} /></label>
        <label className="cp-field">Road or street <span className="cp-muted">(optional)</span><input maxLength={120} {...field('street')} /></label>
        <label className="cp-field">Estate or neighbourhood<input required maxLength={120} placeholder="e.g. Kilimani" {...field('area')} /></label>
        <label className="cp-field">Town<input required maxLength={100} autoComplete="address-level2" {...field('city')} /></label>
        <label className="cp-field">County<select {...field('county')}>{COUNTIES.map(c => <option key={c}>{c}</option>)}</select></label>
        <label className="cp-field">Nearby landmark <span className="cp-muted">(optional)</span><input maxLength={160} placeholder="e.g. opposite Yaya Centre" {...field('landmark')} /></label>
        <label className="cp-field">Contact phone at this address <span className="cp-muted">(optional)</span><input type="tel" maxLength={40} autoComplete="tel" placeholder="07XX XXX XXX" {...field('phone')} /></label>
        <label className="cp-field">Service area<select {...field('zone_id')}><option value="">Not sure yet</option>{(zones.data?.zones || []).map(z => <option key={z.id} value={z.id}>{z.name}</option>)}</select>
          <small>Needed for collection, delivery and cleaning visits.</small></label>
        <label className="cp-field cp-wide">Access instructions <span className="cp-muted">(optional)</span><textarea rows={2} maxLength={1000} placeholder="Gate code, parking, who to ask for…" {...field('access_instructions')} /></label>
        {!form.id && <label className="cp-check cp-wide"><input type="checkbox" checked={form.is_default} onChange={e => setForm({ ...form, is_default: e.target.checked })} /> Make this my default address</label>}
        {action.error && <div className="cp-wide"><ErrorBox message={action.error} /></div>}
        <div className="cp-dialog-actions cp-wide"><button type="button" className="mgt-btn mgt-btn-ghost" onClick={() => setForm(null)}>Cancel</button><button className="mgt-btn mgt-btn-primary" disabled={action.busy}>{action.busy ? 'Saving…' : 'Save address'}</button></div>
      </form>
    </Dialog>}
    {removing && <Dialog open title={`Remove ${removing.label}?`} onClose={() => setRemoving(null)} footer={<><button type="button" className="mgt-btn mgt-btn-ghost" onClick={() => setRemoving(null)}>Keep address</button>
      <button type="button" className="mgt-btn cp-btn-danger" disabled={action.busy} onClick={remove}>Remove address</button></>}>
      <p>{addressLine(removing.address)}</p><p className="cp-muted">It will no longer be offered when you book. Bookings and quotations that already use it keep it. An address that an active booking still needs cannot be removed.</p>
      {action.error && <ErrorBox message={action.error} />}
    </Dialog>}
  </div>;
}
