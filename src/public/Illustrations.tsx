// Phase 5 public website illustrations.
//
// No approved MGT photography exists in the project, and the brief forbids inventing images of
// MGT branches, staff or facilities. These are original, generic vector illustrations drawn for this
// site in the MGT palette (inline SVG: no network requests, no licensing exposure, crisp at any size).
// An administrator can replace any service image with approved photography through the service's
// public content (image_url), which ServiceImage prefers when present.
import type { ReactNode } from 'react';
import type { PublicService } from './catalogue';
import { servicePhoto } from '../images';

const C = { navy: '#0d2b45', navy2: '#16405f', teal: '#12a5a0', tealDark: '#0b7f7b', mint: '#bfe9e6', soft: '#e6f6f5', white: '#ffffff', line: '#d6e4ea', sun: '#f3c969', grey: '#eef3f6' };

function Frame({ children, label, bg = C.soft }: { children: ReactNode; label: string; bg?: string }) {
  return <svg viewBox="0 0 480 360" role="img" aria-label={label} preserveAspectRatio="xMidYMid slice" className="mgt-illustration">
    <rect width="480" height="360" fill={bg} />
    {children}
  </svg>;
}
const Sparkle = ({ x, y, s = 1, c = C.teal }: { x: number; y: number; s?: number; c?: string }) =>
  <path transform={`translate(${x} ${y}) scale(${s})`} d="M0-14C2-4 4-2 14 0 4 2 2 4 0 14-2 4-4 2-14 0-4-2-2-4 0-14Z" fill={c} />;
const Bubbles = ({ x, y }: { x: number; y: number }) => <g fill="none" stroke={C.teal} strokeWidth="3" opacity=".55">
  <circle cx={x} cy={y} r="9" /><circle cx={x + 22} cy={y - 18} r="6" /><circle cx={x + 8} cy={y - 34} r="4" />
</g>;

function Washer({ x, y }: { x: number; y: number }) {
  return <g transform={`translate(${x} ${y})`}>
    <rect width="150" height="180" rx="16" fill={C.white} stroke={C.line} strokeWidth="3" />
    <rect x="0" y="0" width="150" height="38" rx="16" fill={C.grey} />
    <circle cx="28" cy="19" r="7" fill={C.teal} /><rect x="50" y="14" width="56" height="10" rx="5" fill={C.line} />
    <circle cx="75" cy="108" r="52" fill={C.navy} /><circle cx="75" cy="108" r="40" fill={C.mint} />
    <path d="M38 112c14-12 26 10 40-2s24 8 36-2v28a40 40 0 0 1-76 0Z" fill={C.teal} opacity=".8" />
    <circle cx="60" cy="92" r="6" fill={C.white} opacity=".8" />
  </g>;
}
function FoldedStack({ x, y, colors = [C.teal, C.white, C.navy2, C.mint] }: { x: number; y: number; colors?: string[] }) {
  return <g transform={`translate(${x} ${y})`}>
    {colors.map((c, i) => <g key={i} transform={`translate(${i % 2 ? 6 : 0} ${-i * 24})`}>
      <rect width="120" height="24" rx="7" fill={c} stroke={c === C.white ? C.line : 'none'} strokeWidth="2" />
      <rect x="10" y="9" width="100" height="3" rx="1.5" fill={c === C.navy2 ? '#2d5878' : c === C.white ? C.grey : 'rgba(255,255,255,.45)'} />
    </g>)}
  </g>;
}
function Basket({ x, y }: { x: number; y: number }) {
  return <g transform={`translate(${x} ${y})`}>
    <path d="M10 30c20-30 40-6 60-26 18 20 40-2 60 22Z" fill={C.mint} />
    <path d="M0 30h140l-14 84a12 12 0 0 1-12 10H26a12 12 0 0 1-12-10Z" fill={C.navy} />
    {[24, 50, 76, 102].map(v => <rect key={v} x={v} y="44" width="12" height="62" rx="6" fill={C.navy2} />)}
  </g>;
}
function Bottle({ x, y }: { x: number; y: number }) {
  return <g transform={`translate(${x} ${y})`}>
    <rect x="16" y="0" width="22" height="16" rx="4" fill={C.navy} /><path d="M38 6h22l-6 8H38Z" fill={C.navy} />
    <path d="M8 22h38l6 18v70a10 10 0 0 1-10 10H12a10 10 0 0 1-10-10V40Z" fill={C.teal} />
    <rect x="10" y="52" width="34" height="36" rx="6" fill={C.white} opacity=".9" /><rect x="16" y="62" width="22" height="4" rx="2" fill={C.teal} /><rect x="16" y="72" width="16" height="4" rx="2" fill={C.line} />
  </g>;
}

export function HeroIllustration() {
  return <svg viewBox="0 0 560 460" role="img" aria-label="Illustration of fresh laundry, a washing machine and cleaning supplies" className="mgt-illustration mgt-hero-illustration">
    <circle cx="300" cy="230" r="205" fill={C.soft} /><circle cx="300" cy="230" r="150" fill={C.mint} opacity=".55" />
    <rect x="68" y="384" width="440" height="10" rx="5" fill={C.line} />
    <Washer x={110} y={206} />
    <Basket x={300} y={262} />
    <FoldedStack x={318} y={238} colors={[C.white, C.teal, C.navy2]} />
    <Bottle x={452} y={266} />
    <Sparkle x={448} y={120} s={1.4} /><Sparkle x={120} y={150} s={1} c={C.sun} /><Sparkle x={500} y={214} s={.8} c={C.navy2} />
    <Bubbles x={262} y={170} />
  </svg>;
}

const scenes: Record<string, () => JSX.Element> = {
  laundry: () => <Frame label="Illustration of a washing machine beside neatly folded laundry"><Washer x={70} y={110} /><FoldedStack x={270} y={260} /><Bubbles x={250} y={110} /><Sparkle x={400} y={90} s={1.2} /><rect x="40" y="292" width="400" height="8" rx="4" fill={C.line} /></Frame>,
  folded: () => <Frame label="Illustration of folded clothes in a laundry basket"><Basket x={70} y={170} /><FoldedStack x={260} y={268} colors={[C.navy2, C.white, C.teal, C.mint, C.white]} /><Sparkle x={410} y={80} s={1.3} /><Sparkle x={110} y={110} c={C.sun} /></Frame>,
  ironing: () => <Frame label="Illustration of an iron pressing a shirt"><g transform="translate(110 110)">
      <path d="M40 0h100l60 40-24 30-26-14v150H30V56L4 70-20 40Z" fill={C.white} stroke={C.line} strokeWidth="3" />
      <path d="M70 0l20 26 20-26" fill="none" stroke={C.teal} strokeWidth="5" strokeLinejoin="round" />
      {[60, 90, 120, 150].map(v => <circle key={v} cx="90" cy={v} r="4" fill={C.navy2} />)}
    </g>
    <g transform="translate(250 200)"><path d="M0 70C10 20 50 0 120 0h40v70Z" fill={C.navy} /><rect x="0" y="62" width="160" height="16" rx="6" fill={C.teal} /><path d="M70 0c0-20 20-30 40-30h40v18h-36c-10 0-16 6-16 12Z" fill={C.navy2} /></g>
    <path d="M300 160c8-10-6-18 2-28M326 160c8-10-6-18 2-28" stroke={C.teal} strokeWidth="4" fill="none" strokeLinecap="round" /><Sparkle x={420} y={90} />
  </Frame>,
  garment: () => <Frame label="Illustration of a garment on a hanger with a protective cover"><g transform="translate(160 50)">
      <path d="M80 0a14 14 0 1 1 14 14v10" fill="none" stroke={C.navy} strokeWidth="5" strokeLinecap="round" />
      <path d="M94 24 0 70h188Z" fill="none" stroke={C.navy} strokeWidth="5" strokeLinejoin="round" />
      <path d="M20 70h148l12 200H8Z" fill={C.mint} opacity=".6" stroke={C.teal} strokeWidth="3" />
      <path d="M50 76h88l-8 180H58Z" fill={C.navy} /><path d="M94 76l-18 60 18 20 18-20Z" fill={C.white} /><path d="M94 96l-6 40 6 8 6-8Z" fill={C.teal} />
    </g><Sparkle x={400} y={100} s={1.3} /><Sparkle x={90} y={240} c={C.sun} /></Frame>,
  bedding: () => <Frame label="Illustration of a stack of clean duvets and pillows"><g transform="translate(90 120)">
      <rect y="150" width="300" height="50" rx="20" fill={C.navy2} /><rect x="10" y="104" width="280" height="50" rx="20" fill={C.white} stroke={C.line} strokeWidth="3" />
      <rect x="20" y="58" width="260" height="50" rx="20" fill={C.teal} /><rect x="60" y="14" width="80" height="46" rx="18" fill={C.white} stroke={C.line} strokeWidth="3" /><rect x="150" y="14" width="80" height="46" rx="18" fill={C.mint} />
      <path d="M40 128h220M50 82h200" stroke={C.grey} strokeWidth="4" strokeDasharray="10 10" opacity=".8" />
    </g><Sparkle x={410} y={80} s={1.2} /></Frame>,
  stain: () => <Frame label="Illustration of a garment being treated with a stain-care spray"><g transform="translate(90 90)">
      <path d="M40 0h100l60 40-24 30-26-14v150H30V56L4 70-20 40Z" fill={C.white} stroke={C.line} strokeWidth="3" />
      <circle cx="90" cy="120" r="22" fill={C.mint} /><circle cx="90" cy="120" r="10" fill={C.teal} opacity=".5" />
    </g><Bottle x={320} y={150} /><path d="M300 170h-20M302 184l-18 8M302 156l-18-8" stroke={C.teal} strokeWidth="4" strokeLinecap="round" /><Sparkle x={420} y={90} /></Frame>,
  home: () => <Frame label="Illustration of a bright, tidy living room with cleaning supplies"><rect x="40" y="40" width="160" height="130" rx="10" fill={C.white} stroke={C.line} strokeWidth="3" /><path d="M120 40v130M40 105h160" stroke={C.line} strokeWidth="3" /><circle cx="390" cy="80" r="26" fill={C.sun} opacity=".8" />
    <g transform="translate(150 190)"><rect y="30" width="230" height="70" rx="22" fill={C.navy} /><rect x="14" y="0" width="200" height="56" rx="20" fill={C.navy2} /><rect x="30" y="20" width="76" height="30" rx="12" fill={C.teal} /><rect x="122" y="20" width="76" height="30" rx="12" fill={C.mint} /><rect x="18" y="100" width="12" height="20" fill={C.navy} /><rect x="200" y="100" width="12" height="20" fill={C.navy} /></g>
    <g transform="translate(70 200)"><path d="M14 0h4v100h-4Z" fill={C.navy} /><rect x="-6" y="98" width="44" height="20" rx="6" fill={C.teal} /></g><Bottle x={404} y={196} /><Sparkle x={300} y={150} s={1.2} /><rect x="30" y="312" width="420" height="8" rx="4" fill={C.line} /></Frame>,
  deep: () => <Frame label="Illustration of a bucket, mop and sparkling clean floor"><g transform="translate(120 150)"><path d="M0 20h120l-12 120H12Z" fill={C.teal} /><rect x="-6" y="10" width="132" height="18" rx="8" fill={C.navy} /><path d="M10 10C20-30 100-30 110 10" fill="none" stroke={C.navy2} strokeWidth="5" /></g>
    <g transform="translate(300 40)"><rect x="18" width="8" height="220" rx="4" fill={C.navy} /><path d="M-20 220h84l10 40H-30Z" fill={C.mint} stroke={C.teal} strokeWidth="3" /></g><Bubbles x={110} y={130} /><Sparkle x={420} y={110} s={1.3} /><Sparkle x={250} y={300} c={C.sun} /><rect x="30" y="312" width="420" height="8" rx="4" fill={C.line} /></Frame>,
  move: () => <Frame label="Illustration of moving boxes in a freshly cleaned home"><rect x="60" y="60" width="140" height="110" rx="10" fill={C.white} stroke={C.line} strokeWidth="3" /><path d="M130 60v110M60 115h140" stroke={C.line} strokeWidth="3" />
    <g transform="translate(230 180)"><rect width="120" height="100" rx="8" fill="#d8b48a" /><rect x="50" width="20" height="100" fill="#c9a072" /><rect x="70" y="-70" width="110" height="74" rx="8" fill="#e5c39b" /><rect x="115" y="-70" width="18" height="74" fill="#d8b48a" /></g>
    <g transform="translate(90 190)"><rect x="14" width="8" height="90" rx="4" fill={C.navy} /><path d="M-10 90h56l6 30H-16Z" fill={C.teal} /></g><Sparkle x={410} y={80} s={1.2} /><rect x="30" y="312" width="420" height="8" rx="4" fill={C.line} /></Frame>,
  office: () => <Frame label="Illustration of a clean office workspace with a cleaning trolley" bg={C.grey}><rect x="40" y="40" width="400" height="120" rx="10" fill={C.white} stroke={C.line} strokeWidth="3" />{[0, 1, 2, 3].map(i => <rect key={i} x={60 + i * 96} y="58" width="80" height="84" rx="6" fill={C.soft} />)}
    <g transform="translate(60 200)"><rect width="200" height="14" rx="6" fill={C.navy} /><rect x="16" y="14" width="10" height="84" fill={C.navy2} /><rect x="174" y="14" width="10" height="84" fill={C.navy2} /><rect x="60" y="-56" width="84" height="56" rx="6" fill={C.navy2} /><rect x="68" y="-48" width="68" height="40" rx="4" fill={C.teal} opacity=".8" /></g>
    <g transform="translate(300 180)"><rect width="110" height="90" rx="10" fill={C.teal} /><rect x="10" y="12" width="90" height="10" rx="5" fill={C.white} opacity=".7" /><rect x="10" y="34" width="90" height="10" rx="5" fill={C.white} opacity=".7" /><circle cx="20" cy="104" r="12" fill={C.navy} /><circle cx="90" cy="104" r="12" fill={C.navy} /><rect x="96" y="-44" width="8" height="48" fill={C.navy} /></g>
    <Sparkle x={250} y={185} /><rect x="30" y="312" width="420" height="8" rx="4" fill={C.line} /></Frame>,
  building: () => <Frame label="Illustration of a commercial building with clean windows" bg={C.grey}><circle cx="400" cy="70" r="30" fill={C.sun} opacity=".7" /><rect x="110" y="40" width="260" height="280" rx="10" fill={C.navy} />
    {Array.from({ length: 15 }).map((_, i) => <rect key={i} x={132 + (i % 3) * 76} y={62 + Math.floor(i / 3) * 46} width="60" height="32" rx="4" fill={i % 4 === 0 ? C.teal : C.navy2} />)}
    <rect x="210" y="268" width="60" height="52" rx="4" fill={C.mint} /><rect x="40" y="316" width="400" height="8" rx="4" fill={C.line} /><Sparkle x={86} y={120} s={1.3} /><Sparkle x={420} y={200} c={C.white} /></Frame>,
  construction: () => <Frame label="Illustration of a newly built room ready for post-construction cleaning" bg={C.grey}><path d="M60 300V120l180-70 180 70v180Z" fill={C.white} stroke={C.line} strokeWidth="3" /><rect x="200" y="200" width="80" height="100" rx="6" fill={C.soft} />
    <g transform="translate(90 210)"><rect width="70" height="90" rx="6" fill={C.sun} /><path d="M0 30h70M0 60h70" stroke="#d9a73a" strokeWidth="4" /></g><g transform="translate(330 190)"><rect x="14" width="8" height="110" rx="4" fill={C.navy} /><path d="M-6 110h48l6 20H-12Z" fill={C.teal} /></g>
    <Sparkle x={240} y={130} s={1.3} /><rect x="30" y="312" width="420" height="8" rx="4" fill={C.line} /></Frame>,
  upholstery: () => <Frame label="Illustration of a sofa, rug and mattress after fabric cleaning"><g transform="translate(70 120)"><rect y="40" width="260" height="90" rx="26" fill={C.navy} /><rect x="20" y="0" width="220" height="70" rx="24" fill={C.navy2} /><rect x="34" y="24" width="90" height="40" rx="14" fill={C.teal} /><rect x="136" y="24" width="90" height="40" rx="14" fill={C.mint} /></g>
    <ellipse cx="220" cy="300" rx="180" ry="22" fill={C.mint} /><ellipse cx="220" cy="300" rx="130" ry="13" fill="none" stroke={C.teal} strokeWidth="3" strokeDasharray="10 8" /><Bottle x={360} y={130} /><Sparkle x={420} y={80} /></Frame>,
  cleaning: () => scenes.home(),
};

const BY_CODE: Record<string, keyof typeof scenes> = {
  'LND-WF': 'folded', 'LND-WI': 'ironing', 'LND-IO': 'ironing', 'LND-DC': 'garment', 'LND-BB': 'bedding', 'LND-ST': 'stain', 'LND-DL': 'garment', 'LND-CL': 'laundry',
  'CLN-RS': 'home', 'CLN-RD': 'deep', 'CLN-RM': 'move', 'CLN-OF': 'office', 'CLN-CP': 'building', 'CLN-PC': 'construction', 'CLN-UP': 'upholstery',
};
export type SceneName = keyof typeof scenes;
export function Scene({ name }: { name: SceneName }) { return scenes[name](); }

/** Service image: administrator-approved image_url when configured, otherwise a matching illustration. */
export function ServiceImage({ service }: { service: PublicService }) {
  const image = service.content?.image_url || servicePhoto(service);
  if (image) return <img src={image} alt={service.content?.image_alt || service.name} loading="lazy" decoding="async" width={480} height={360} />;
  const scene = BY_CODE[service.code] || (service.service_family === 'laundry' ? 'laundry' : 'cleaning');
  return scenes[scene]();
}

// Small line icons (24px grid, currentColor).
const I = ({ children, label }: { children: ReactNode; label?: string }) =>
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden={label ? undefined : true} role={label ? 'img' : undefined} aria-label={label}>{children}</svg>;
export const Icon = {
  truck: () => <I><path d="M3 6h11v10H3zM14 9h4l3 3v4h-7" /><circle cx="7" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></I>,
  homeBuilding: () => <I><path d="M3 11l5-4 5 4v9H3z" /><path d="M6.5 20v-4h3v4" /><path d="M14 20V5h7v15M16.5 8h2M16.5 11h2M16.5 14h2" /></I>,
  care: () => <I><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /><path d="M9 11.5l2 2 4-4" /></I>,
  shield: () => <I><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" /><path d="M9 12l2 2 4-4" /></I>,
  search: () => <I><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.3-4.3" /></I>,
  calendar: () => <I><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></I>,
  sparkle: () => <I><path d="M12 3c.8 4.6 2.4 6.2 7 7-4.6.8-6.2 2.4-7 7-.8-4.6-2.4-6.2-7-7 4.6-.8 6.2-2.4 7-7z" /></I>,
  list: () => <I><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" /></I>,
  chat: () => <I><path d="M4 5h16v11H9l-5 4z" /></I>,
  check: () => <I><path d="M5 12.5l4.5 4.5L19 7.5" /></I>,
  arrow: () => <I><path d="M5 12h14M13 6l6 6-6 6" /></I>,
  chevron: () => <I><path d="M7 10l5 5 5-5" /></I>,
  menu: () => <I><path d="M4 7h16M4 12h16M4 17h16" /></I>,
  close: () => <I><path d="M6 6l12 12M18 6L6 18" /></I>,
  pin: () => <I><path d="M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11z" /><circle cx="12" cy="10" r="2.2" /></I>,
  account: () => <I><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20c1.2-3.6 3.8-5.5 7-5.5s5.8 1.9 7 5.5" /></I>,
};
