// Reusable customer portal building blocks: status badges, states, dialogs, timelines.
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { api, dateTime, errorText, statusView } from './lib';
import type { Milestone } from './lib';

const ICON = { good: '✓', bad: '✕', wait: '◔', info: '●', neutral: '○' } as const;
/** Status is never shown by colour alone: every badge carries an icon and a text label. */
export function StatusBadge({ status, kind = 'generic' }: { status: string; kind?: 'booking' | 'generic' }) {
  const v = statusView(kind, status);
  return <span className={`cp-badge cp-tone-${v.tone}`}><span aria-hidden="true">{ICON[v.tone]}</span>{v.label}</span>;
}

export function PageHead({ kicker, title, intro, actions }: { kicker?: string; title: string; intro?: string; actions?: ReactNode }) {
  return <div className="cp-page-head"><div>{kicker && <p className="cp-kicker">{kicker}</p>}<h2>{title}</h2>{intro && <p>{intro}</p>}</div>{actions && <div className="cp-head-actions">{actions}</div>}</div>;
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="cp-empty"><span aria-hidden="true">◌</span><h3>{title}</h3>{children && <p>{children}</p>}{action}</div>;
}
export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <div className="cp-loading" role="status" aria-live="polite"><span className="cp-spinner" aria-hidden="true" />{label}</div>;
}
export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <div className="cp-alert cp-alert-error" role="alert"><span>{message}</span>{onRetry && <button type="button" className="cp-link" onClick={onRetry}>Try again</button>}</div>;
}
export function Notice({ message, onClose }: { message: string; onClose?: () => void }) {
  return <div className="cp-alert cp-alert-ok" role="status"><span>{message}</span>{onClose && <button type="button" className="cp-link" onClick={onClose} aria-label="Dismiss">×</button>}</div>;
}

/** Accessible modal confirmation: focus moves in, Escape closes, focus returns to the opener. */
export function Dialog({ open, title, children, onClose, footer }: { open: boolean; title: string; children: ReactNode; onClose: () => void; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null); const id = useId();
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>('button, [href], input, select, textarea');
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && ref.current) {
        const items = [...ref.current.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input, select, textarea')];
        if (!items.length) return;
        if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); items[items.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === items[items.length - 1]) { e.preventDefault(); items[0].focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); opener?.focus?.(); };
  }, [open, onClose]);
  if (!open) return null;
  return <div className="cp-dialog-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="cp-dialog" role="dialog" aria-modal="true" aria-labelledby={id} ref={ref}>
      <div className="cp-dialog-head"><h3 id={id}>{title}</h3><button type="button" className="cp-icon-btn" onClick={onClose} aria-label="Close">×</button></div>
      <div className="cp-dialog-body">{children}</div>
      {footer && <div className="cp-dialog-foot">{footer}</div>}
    </div>
  </div>;
}

/** Recorded events only. Rows created when detailed tracking began are labelled as such. */
export function Timeline({ items }: { items: Milestone[] }) {
  if (!items.length) return <p className="cp-muted">No progress has been recorded yet.</p>;
  return <ol className="cp-timeline">{items.map((m, i) => <li key={`${m.created_at}-${i}`} className={i === items.length - 1 ? 'is-current' : ''}>
    <span className="cp-dot" aria-hidden="true" /><div><b>{m.display_status}</b>
      <small>{dateTime(m.created_at)}{m.kind === 'stage_when_tracking_began' ? ' · stage recorded when detailed tracking started' : ''}{i === items.length - 1 ? ' · current' : ''}</small></div></li>)}</ol>;
}

export function Stat({ label, value, hint, onClick }: { label: string; value: ReactNode; hint?: string; onClick?: () => void }) {
  const body = <><span>{label}</span><b>{value}</b>{hint && <small>{hint}</small>}</>;
  return onClick ? <button type="button" className="cp-stat" onClick={onClick}>{body}</button> : <div className="cp-stat">{body}</div>;
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return <nav className="cp-pager" aria-label="Pages"><button type="button" className="mgt-btn mgt-btn-ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
    <span>Page {page} of {pages}</span><button type="button" className="mgt-btn mgt-btn-ghost" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button></nav>;
}

/** Loads one API resource. `reload` re-fetches; stale responses from an earlier path are ignored. */
export function useResource<T>(path: string | null) {
  const [state, setState] = useState<{ path: string | null; data: T | null; error: string; loading: boolean }>({ path, data: null, error: '', loading: !!path });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) { setState({ path, data: null, error: '', loading: false }); return; }
    let live = true;
    // A reload of the same record keeps it on screen; a different record never shows the previous one.
    setState(s => ({ path, data: s.path === path ? s.data : null, error: '', loading: true }));
    api<T>(path).then(data => { if (live) setState({ path, data, error: '', loading: false }); })
      .catch(e => { if (live) setState({ path, data: null, error: errorText(e), loading: false }); });
    return () => { live = false; };
  }, [path, tick]);
  const reload = useCallback(() => setTick(t => t + 1), []);
  const current = state.path === path;
  return { data: current ? state.data : null, error: current ? state.error : '', loading: current ? state.loading : !!path, reload };
}

/** Runs an action, tracking busy state and turning failures into a readable message. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const run = useCallback(async (fn: () => Promise<unknown>, success?: string) => {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); if (success) setNotice(success); return true; }
    catch (e) { setError(errorText(e)); return false; }
    finally { setBusy(false); }
  }, []);
  return { busy, error, notice, setError, setNotice, run };
}

export function Feedback({ error, notice, onClear }: { error: string; notice: string; onClear?: () => void }) {
  return <>{error && <ErrorBox message={error} />}{notice && <Notice message={notice} onClose={onClear} />}</>;
}

export function DocLink({ href, children }: { href: string; children: ReactNode }) {
  return <a className="mgt-btn mgt-btn-outline cp-btn-sm" href={href} target="_blank" rel="noopener noreferrer">{children}<span className="cp-sr"> (opens in a new tab)</span></a>;
}
