import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, TouchEvent } from 'react';
import { Link } from './SiteChrome';

import type { ReactNode } from 'react';
export type Slide = { src: string; alt: string; title: ReactNode; text: string; primary: [string, string]; secondary: [string, string] };

export function HeroSlider({ slides }: { slides: Slide[] }) {
  const items = slides;
  const count = items.length;
  const [active, setActive] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const touchX = useRef<number | null>(null);
  const go = (next: number) => setActive((next + count) % count);

  useEffect(() => {
    if (paused || hovered || focused) return;
    const timer = window.setTimeout(() => setActive(i => (i + 1) % count), 6000);
    return () => window.clearTimeout(timer);
  }, [active, paused, hovered, focused, count]);

  const onKey = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft') go(active - 1); if (e.key === 'ArrowRight') go(active + 1); };
  const onTouchEnd = (e: TouchEvent) => {
    const delta = touchX.current === null ? 0 : e.changedTouches[0].clientX - touchX.current;
    touchX.current = null;
    if (Math.abs(delta) > 40) go(active + (delta < 0 ? 1 : -1));
  };

  return <section className="mgt-hs" aria-roledescription="carousel" aria-label="MGT services" onKeyDown={onKey}
    onPointerEnter={e => e.pointerType === 'mouse' && setHovered(true)} onPointerLeave={() => setHovered(false)}
    onFocus={e => setFocused(e.target.matches(':focus-visible'))} onBlur={() => setFocused(false)}
    onTouchStart={e => { touchX.current = e.touches[0].clientX; }} onTouchEnd={onTouchEnd}>
    <div className="mgt-hs-stage">
      {items.map((s, i) => {
        const Title = i === 0 ? 'h1' : 'h2';
        return <div key={s.src} className={`mgt-hs-slide ${i === active ? 'is-active' : ''}`} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${count}`}>
          <div className="mgt-hs-copy">
            <Title>{s.title}</Title><p>{s.text}</p>
            <div className="mgt-hs-ctas">
              <Link to={s.primary[1]} className="mgt-btn mgt-btn-primary mgt-btn-lg">{s.primary[0]}</Link>
              <Link to={s.secondary[1]} className="mgt-btn mgt-btn-light mgt-btn-lg">{s.secondary[0]}</Link>
            </div>
          </div>
          <img className="mgt-hs-bg" src={s.src} alt="" aria-hidden="true" />
          <img className="mgt-hs-photo" src={s.src} alt={s.alt} loading={i === 0 ? 'eager' : 'lazy'} />
        </div>;
      })}
    </div>
    <div className="mgt-hs-controls">
      <button type="button" onClick={() => go(active - 1)} aria-label="Previous slide">‹</button>
      {items.map((s, i) => <button key={s.src} type="button" className="mgt-hs-dot" aria-label={`Go to slide ${i + 1}`} aria-current={i === active} onClick={() => go(i)} />)}
      <button type="button" onClick={() => go(active + 1)} aria-label="Next slide">›</button>
      <button type="button" className="mgt-hs-pause" aria-label={paused ? 'Play slideshow' : 'Pause slideshow'} onClick={() => setPaused(v => !v)}>{paused ? '▶' : '❚❚'}</button>
    </div>
  </section>;
}
