import { contact } from '../contact';
import { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { Icon } from './Illustrations';
import type { PublicRoute } from './routes';
import type { PublicService, PublicZone } from './catalogue';
import { servicePath } from './catalogue';

// ------------------------------------------------------------------ client-side navigation
export const NavContext = createContext<(path: string) => void>(() => undefined);
export function Link({ to, children, className, onClick, ...rest }: { to: string; children: ReactNode; className?: string; onClick?: () => void; 'aria-current'?: 'page' | undefined; role?: string }) {
  const navigate = useContext(NavContext);
  const handle = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); onClick?.(); navigate(to);
  };
  return <a href={to} className={className} onClick={handle} {...rest}>{children}</a>;
}

// ------------------------------------------------------------------ brand
/** The existing MGT lockup (mark + wordmark) carried over unchanged from the application shell. */
export function BrandLockup({ inverse = false }: { inverse?: boolean }) {
  return <span className={`mgt-lockup ${inverse ? 'is-inverse' : ''}`}>
    <span className="mgt-lockup-mark" aria-hidden="true">M<span>.</span></span>
    <span className="mgt-lockup-text"><b>MGT</b><small>DROP &amp; DASH LAUNDRY</small></span>
  </span>;
}

// ------------------------------------------------------------------ header
type Account = { label: string; to: string } | null;
type HeaderProps = { route: PublicRoute; services: PublicService[]; account: Account; onSignOut?: () => void; workspace?: ReactNode };

function Dropdown({ label, active, children, id }: { label: string; active: boolean; children: (close: () => void) => ReactNode; id: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: Event) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); ref.current?.querySelector<HTMLButtonElement>('button')?.focus(); } };
    document.addEventListener('mousedown', onDoc); document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);
  return <li ref={ref} className={`mgt-nav-item has-menu ${open ? 'is-open' : ''}`}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
    <button type="button" className={`mgt-nav-link ${active ? 'is-active' : ''}`} aria-expanded={open} aria-controls={id} onClick={() => setOpen(v => !v)}>
      {label}<span className="mgt-nav-caret"><Icon.chevron /></span>
    </button>
    <div className="mgt-nav-menu" id={id} hidden={!open}>{children(() => setOpen(false))}</div>
  </li>;
}

export function SiteHeader({ route, services, account, onSignOut, workspace }: HeaderProps) {
  const [drawer, setDrawer] = useState(false);
  const menuId = useId();
  const laundry = services.filter(s => s.service_family === 'laundry');
  const cleaning = services.filter(s => s.service_family === 'cleaning');
  const close = () => setDrawer(false);
  useEffect(() => { setDrawer(false); }, [route]);
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawer(false); };
    document.addEventListener('keydown', onKey); document.body.classList.add('mgt-no-scroll');
    return () => { document.removeEventListener('keydown', onKey); document.body.classList.remove('mgt-no-scroll'); };
  }, [drawer]);
  const is = (...pages: string[]) => pages.includes(route.page);
  const isFamily = (family: string) => route.page === family || (route.page === 'service' && route.family === family);
  const current = (yes: boolean) => (yes ? 'page' as const : undefined);

  return <header className="mgt-site-header">
    <div className="mgt-site-header-inner">
      <Link to="/" className="mgt-brand-link" aria-current={current(is('home'))}><BrandLockup /><span className="mgt-sr">MGT Drop and Dash Laundry home</span></Link>
      <button type="button" className="mgt-drawer-toggle" aria-expanded={drawer} aria-controls={menuId} onClick={() => setDrawer(v => !v)}>
        {drawer ? <Icon.close /> : <Icon.menu />}<span className="mgt-sr">{drawer ? 'Close menu' : 'Open menu'}</span>
      </button>
      <nav id={menuId} className={`mgt-site-nav ${drawer ? 'is-open' : ''}`} aria-label="Main navigation">
        <ul className="mgt-nav-list">
          <li className="mgt-nav-item"><Link to="/" className={`mgt-nav-link ${is('home') ? 'is-active' : ''}`} aria-current={current(is('home'))} onClick={close}>Home</Link></li>
          <Dropdown label="Laundry" active={isFamily('laundry')} id={`${menuId}-laundry`}>{done => <ul>
            <li><Link to="/laundry" className="mgt-menu-lead" onClick={() => { done(); close(); }}>All laundry services <Icon.arrow /></Link></li>
            {laundry.map(s => <li key={s.id}><Link to={servicePath(s)} onClick={() => { done(); close(); }}>{s.name}</Link></li>)}
            {!laundry.length && <li className="mgt-menu-note">Services appear here once they are published.</li>}
          </ul>}</Dropdown>
          <Dropdown label="Cleaning" active={isFamily('cleaning') || is('residential')} id={`${menuId}-cleaning`}>{done => <ul>
            <li><Link to="/cleaning" className="mgt-menu-lead" onClick={() => { done(); close(); }}>All cleaning services <Icon.arrow /></Link></li>
            <li><Link to="/residential" onClick={() => { done(); close(); }}>For homes</Link></li>
            <li><Link to="/commercial" onClick={() => { done(); close(); }}>For businesses</Link></li>
            {cleaning.map(s => <li key={s.id}><Link to={servicePath(s)} onClick={() => { done(); close(); }}>{s.name}</Link></li>)}
          </ul>}</Dropdown>
          <li className="mgt-nav-item"><Link to="/commercial" className={`mgt-nav-link ${is('commercial') ? 'is-active' : ''}`} aria-current={current(is('commercial'))} onClick={close}>Commercial</Link></li>
          <li className="mgt-nav-item"><Link to="/how-it-works" className={`mgt-nav-link ${is('how') ? 'is-active' : ''}`} aria-current={current(is('how'))} onClick={close}>How It Works</Link></li>
          <li className="mgt-nav-item"><Link to="/contact" className={`mgt-nav-link ${is('contact') ? 'is-active' : ''}`} aria-current={current(is('contact'))} onClick={close}>Contact</Link></li>
        </ul>
        <div className="mgt-nav-actions">
          {workspace}
          {account ? <Link to={account.to} className="mgt-nav-account" onClick={close}><Icon.account />{account.label}</Link>
            : <Link to="/sign-in" className="mgt-nav-account" onClick={close}><Icon.account />Sign in</Link>}
          {account && onSignOut && <button type="button" className="mgt-nav-signout" onClick={() => { close(); onSignOut(); }}>Sign out</button>}
          <Link to="/book" className="mgt-btn mgt-btn-primary mgt-nav-cta" onClick={close}>Book a Service</Link>
        </div>
      </nav>
    </div>
  </header>;
}

// ------------------------------------------------------------------ footer
export function SiteFooter({ services, zones }: { services: PublicService[]; zones: PublicZone[] }) {
  const laundry = services.filter(s => s.service_family === 'laundry').slice(0, 6);
  const cleaning = services.filter(s => s.service_family === 'cleaning').slice(0, 6);
  return <footer className="mgt-site-footer">
    <div className="mgt-footer-grid">
      <div className="mgt-footer-brand">
        <BrandLockup inverse />
        <p>Laundry and cleaning services for homes and businesses. Choose a service, book online and follow every request from your MGT account.</p>
        <p><a href={contact.phoneHref}>{contact.phone}</a><br /><a href={contact.emailHref}>{contact.email}</a></p>
        <Link to="/book" className="mgt-btn mgt-btn-light">Book a Service</Link>
      </div>
      <nav aria-label="Laundry services"><h2>Laundry</h2><ul>
        <li><Link to="/laundry">All laundry services</Link></li>
        {laundry.map(s => <li key={s.id}><Link to={servicePath(s)}>{s.name}</Link></li>)}
      </ul></nav>
      <nav aria-label="Cleaning services"><h2>Cleaning</h2><ul>
        <li><Link to="/cleaning">All cleaning services</Link></li>
        {cleaning.map(s => <li key={s.id}><Link to={servicePath(s)}>{s.name}</Link></li>)}
      </ul></nav>
      <nav aria-label="Customers"><h2>Customers</h2><ul>
        <li><Link to="/residential">Residential services</Link></li>
        <li><Link to="/commercial">Commercial services</Link></li>
        <li><Link to="/pricing">Pricing</Link></li>
        <li><Link to="/account">My account</Link></li>
      </ul></nav>
      <nav aria-label="Company"><h2>Company</h2><ul>
        <li><Link to="/about">About</Link></li>
        <li><Link to="/how-it-works">How It Works</Link></li>
        <li><Link to="/contact">Contact</Link></li>
      </ul></nav>
      <div className="mgt-footer-areas"><h2>Service areas</h2>
        {zones.length ? <ul>{zones.map(z => <li key={z.id}><Icon.pin />{z.name}</li>)}</ul>
          : <p>Coverage is checked for your address when you book.</p>}
      </div>
    </div>
    <div className="mgt-footer-base">
      <span>© {new Date().getFullYear()} MGT Drop &amp; Dash Laundry. All rights reserved.</span>
      <span className="mgt-footer-legal"><Link to="/privacy">Privacy Policy</Link><Link to="/terms">Terms of Service</Link></span>
    </div>
  </footer>;
}
