// Phase 6: staff decisions on customer complaints and rework requests (GET/PATCH /api/ops/complaints).
// The API enforces customer.support, branch scope, the PostgreSQL transition guard, a customer-facing
// explanation for resolve/reject, and laundry.manage or cleaning.manage before rework is opened.
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from './lib/http';

type Complaint = { id: string; request_kind: string; category: string; status: string; description: string; requested_resolution: string; resolution: string; created_at: string;
  booking_number: string; order_number: string; service_family: string; customer_name: string; ticket_number: string | null; rework_status: string | null };
const fmt = (v: string) => String(v || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
const NEXT: Record<string, string[]> = { open: ['investigating', 'awaiting_customer', 'resolved', 'rejected'], investigating: ['awaiting_customer', 'resolved', 'rejected'],
  awaiting_customer: ['investigating', 'resolved', 'rejected'], resolved: ['reopened'], rejected: ['reopened'], reopened: ['investigating', 'awaiting_customer', 'resolved', 'rejected'] };

export default function StaffComplaintsPanel() {
  const [items, setItems] = useState<Complaint[]>([]);
  const [selected, setSelected] = useState<Complaint | null>(null);
  const [form, setForm] = useState({ status: '', customer_note: '', open_rework: false });
  const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { const d = await apiRequest<{ complaints: Complaint[] }>('/api/ops/complaints'); setItems(d.complaints); return d.complaints; }, []);
  useEffect(() => { load().catch(e => setError(e.message)); }, [load]);
  const choose = (c: Complaint) => { setSelected(c); setForm({ status: NEXT[c.status]?.[0] || '', customer_note: '', open_rework: false }); setError(''); setNotice(''); };
  const save = async () => {
    if (!selected) return; setBusy(true); setError(''); setNotice('');
    try {
      await apiRequest(`/api/ops/complaints/${selected.id}`, { method: 'PATCH', body: JSON.stringify(form) });
      const fresh = await load(); const updated = fresh.find(c => c.id === selected.id); if (updated) choose(updated); else setSelected(null); setNotice('Complaint updated and the customer notified.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to update the complaint.'); } finally { setBusy(false); }
  };
  return <section className="mgt-panel">
    <div className="mgt-section-head"><div><h2>Complaints and rework requests</h2><p>Customer complaints linked to their bookings. Outcomes you write here are shown to the customer.</p></div>
      <button className="mgt-button subtle" onClick={() => load().catch(e => setError(e.message))}>Refresh</button></div>
    {error && <div className="mgt-alert error" role="alert">{error}</div>}{notice && <div className="mgt-alert success" role="status">{notice}</div>}
    {items.length === 0 ? <div className="mgt-empty">No complaints in your scope.</div> : <div className="mgt-op-table-wrap"><table className="mgt-op-table"><thead><tr><th>Booking</th><th>Customer</th><th>Type</th><th>Status</th><th>Rework</th><th /></tr></thead>
      <tbody>{items.map(c => <tr key={c.id}><td>{c.booking_number}<small> {c.ticket_number}</small></td><td>{c.customer_name}</td><td>{c.request_kind === 'rework_request' ? 'Rework' : 'Complaint'}: {fmt(c.category)}</td>
        <td>{fmt(c.status)}</td><td>{c.rework_status ? fmt(c.rework_status) : '—'}</td><td><button className="mgt-button subtle" onClick={() => choose(c)}>Review</button></td></tr>)}</tbody></table></div>}
    {selected && <div className="mgt-panel"><h3>{selected.booking_number} · {fmt(selected.category)}</h3>
      <p><b>Customer description:</b> {selected.description}</p>{selected.requested_resolution && <p><b>Requested:</b> {selected.requested_resolution}</p>}
      {selected.resolution && <p><b>Outcome:</b> {selected.resolution}</p>}
      {(NEXT[selected.status] || []).length > 0 && <div className="mgt-complaint-form">
        <label>New status<select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>{NEXT[selected.status].map(s => <option key={s} value={s}>{fmt(s)}</option>)}</select></label>
        <label>Message to the customer{['resolved', 'rejected'].includes(form.status) ? ' (required)' : ' (optional)'}<textarea rows={3} maxLength={2000} value={form.customer_note} onChange={e => setForm({ ...form, customer_note: e.target.value })} /></label>
        {form.status === 'resolved' && <label className="mgt-complaint-check"><input type="checkbox" checked={form.open_rework} onChange={e => setForm({ ...form, open_rework: e.target.checked })} /> Open a rework task for operations (needs laundry or cleaning management permission)</label>}
        <button className="mgt-button" disabled={busy || !form.status} onClick={save}>Save decision</button>
      </div>}
    </div>}
  </section>;
}
