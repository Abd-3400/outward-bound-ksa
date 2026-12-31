/** رسومات SVG أصلية مكتوبة لهذا المشروع. الرسوم تعبيرية وليست توثيقًا معماريًا. */
import type { ReactNode } from "react";

const C = { rose: "#b4285a", petal: "#e8779a", blush: "#f6bccd", green: "#2c6447", leaf: "#5b9470", mint: "#a9cdb0", gold: "#c4933c", sun: "#f3c669", cream: "#fff6e8", sand: "#e9cf9f", clay: "#b8794f", dark: "#1d4732", mauve: "#c98ba6", stone: "#a99a94" };

export function Rose({ x = 0, y = 0, s = 1, c = C.petal, d = C.rose }: { x?: number; y?: number; s?: number; c?: string; d?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {[0, 72, 144, 216, 288].map((a) => <path key={a} transform={`rotate(${a})`} d="M0 2C-13-3-14-20-4-23 0-24 4-24 7-22 15-17 11-2 0 2Z" fill={c} stroke={d} strokeWidth=".8" />)}
      {[36, 108, 180, 252, 324].map((a) => <path key={a} transform={`rotate(${a}) scale(.68)`} d="M0 2C-13-3-14-20-4-23 0-24 4-24 7-22 15-17 11-2 0 2Z" fill="#f29ab5" stroke={d} strokeWidth=".9" />)}
      <circle r="6.5" fill={d} /><path d="M-3.5 0a3.5 3.5 0 1 1 3.5 3.5M-1 0a1.6 1.6 0 1 1 1.6 1.6" fill="none" stroke="#f6bccd" strokeWidth="1.3" strokeLinecap="round" />
    </g>
  );
}
const Leaf = ({ x, y, r = 0, s = 1, c = C.leaf }: { x: number; y: number; r?: number; s?: number; c?: string }) => (
  <path transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`} d="M0 0C6-12 20-14 30-8 22 4 10 7 0 0Zm3-1 20-6" fill={c} stroke={C.dark} strokeWidth=".8" />
);
const Bush = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-20 8C-26-6-12-16-4-12 2-22 18-16 17-6 26-4 24 8 18 8Z" fill={C.green} />
    {[[-12, -2], [-2, -7], [9, -6], [4, 2], [14, 2], [-6, 4]].map(([a, b]) => <circle key={`${a}${b}`} cx={a} cy={b} r="3.4" fill={C.petal} stroke={C.rose} strokeWidth=".7" />)}
  </g>
);
const Tree = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}><path d="M-2 0h4v-20h-4Z" fill={C.clay} /><path d="M0-58 15-30H8l11 16H-19L-8-30h-7Z" fill={C.green} /></g>
);
const Window = ({ x, y, w = 9, h = 15, f = C.clay }: { x: number; y: number; w?: number; h?: number; f?: string }) => <path d={`M${x} ${y + h}v-${h - w / 2}a${w / 2} ${w / 2} 0 0 1 ${w} 0v${h - w / 2}Z`} fill={f} />;

const SKY: Record<string, string> = { rose: "#fbe3e8", gold: "#fdeccb", mint: "#e2f0e6" };
function Scene({ sky, sun = [250, 48], hills = true, children }: { sky: keyof typeof SKY; sun?: [number, number]; hills?: boolean; children: ReactNode }) {
  return (
    <svg className="art" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path d="M0 0h320v200H0Z" fill={SKY[sky]} /><circle cx={sun[0]} cy={sun[1]} r="22" fill={C.sun} />
      {hills && <><path d="M0 132 48 92l30 22 52-48 44 44 38-28 54 40 54-34v112H0Z" fill="#eab9c8" /><path d="M0 154 60 122l50 20 62-30 60 32 88-28v84H0Z" fill={C.mint} /></>}
      {children}
    </svg>
  );
}

const ART: Record<string, ReactNode> = {
  palace: (
    <Scene sky="rose" sun={[272, 40]}>
      <path d="M0 168h320v32H0Z" fill={C.leaf} /><path d="M64 60h192v112H64Z" fill="#fffdf9" stroke={C.stone} strokeWidth="1.5" /><path d="M126 42h68v130h-68Z" fill="#fff" stroke={C.stone} strokeWidth="1.5" />
      <path d="M60 56h70v6H60Zm130 0h70v6h-70ZM122 36h76v7h-76Z" fill={C.gold} />
      {[74, 92, 110, 202, 220, 238].flatMap((x) => [70, 96, 122].map((y) => <Window key={`${x}-${y}`} x={x} y={y} />))}
      {[134, 155.5, 177].flatMap((x) => [52, 78, 104].map((y) => <Window key={`${x}-${y}`} x={x} y={y} f={C.green} />))}
      <path d="M150 172v-22a10 10 0 0 1 20 0v22Z" fill={C.clay} /><path d="M140 172h40l8 28h-56Z" fill={C.sand} />
      <Bush x={40} y={176} /><Bush x={284} y={176} /><Bush x={92} y={184} s={0.8} /><Bush x={228} y={184} s={0.8} />
    </Scene>
  ),
  mosque: (
    <Scene sky="gold" sun={[62, 48]}>
      <path d="M0 170h320v30H0Z" fill={C.sand} /><path d="M84 112h152v60H84Z" fill={C.cream} stroke={C.stone} strokeWidth="1.4" />
      <path d="M124 112c0-22 16-32 36-46 20 14 36 24 36 46Z" fill={C.green} /><path d="M160 66V54" stroke={C.gold} strokeWidth="3" /><path d="M164 44a7 7 0 1 0 0 11 8 8 0 0 1 0-11Z" fill={C.gold} />
      {[60, 244].map((x) => <g key={x}><path d={`M${x} 172V64h16v108Z`} fill={C.cream} stroke={C.stone} strokeWidth="1.4" /><path d={`M${x - 5} 92h26v7h-26Z`} fill={C.gold} /><path d={`M${x} 64l8-26 8 26Z`} fill={C.green} /></g>)}
      {[94, 116, 190, 212].map((x) => <Window key={x} x={x} y={126} w={14} h={30} f={C.leaf} />)}<Window x={147} y={124} w={26} h={48} />
    </Scene>
  ),
  tents: (
    <Scene sky="gold" sun={[160, 58]} hills={false}>
      <path d="M0 126c60-24 110 6 170-10 56-14 96-10 150 4v80H0Z" fill={C.sand} /><path d="M0 158c80-20 180 14 320-8v50H0Z" fill="#dcb880" />
      {[[70, C.rose, 1], [246, C.green, 1], [158, C.gold, 1.15]].map(([x, c, s]) => (
        <g key={String(x)} transform={`translate(${x} 168) scale(${s})`}><path d="M0-66-48-16v16h96v-16Z" fill={String(c)} /><path d="M0-66-20 0h40Z" fill={C.cream} /><path d="M0-66-7 0H7Z" fill={C.dark} opacity=".75" /><path d="M0-66v-14l16 5-16 5" fill={C.petal} stroke={C.clay} strokeWidth="1.6" /></g>
      ))}
      <path d="M20 184h36M264 186h36" stroke={C.clay} strokeWidth="5" strokeLinecap="round" />
    </Scene>
  ),
  cablecar: (
    <Scene sky="mint" sun={[54, 46]}>
      <path d="M320 40 236 96l-30 60-26 44h140Z" fill={C.green} /><path d="M0 178c50-14 120-6 200 22H0Z" fill={C.leaf} />
      <path d="M0 128 320 30" stroke={C.dark} strokeWidth="2.5" /><path d="M278 44v48" stroke={C.dark} strokeWidth="5" />
      {[[112, 94, C.rose], [212, 63, C.gold]].map(([x, y, c]) => (
        <g key={String(x)} transform={`translate(${x} ${y})`}><path d="M0 0v18" stroke={C.dark} strokeWidth="3" /><rect x="-25" y="16" width="50" height="38" rx="11" fill={String(c)} /><rect x="-19" y="22" width="17" height="15" rx="3" fill={C.cream} /><rect x="2" y="22" width="17" height="15" rx="3" fill={C.cream} /></g>
      ))}
    </Scene>
  ),
  waterpark: (
    <Scene sky="mint">
      <path d="M0 158c40-12 70 10 110 0s70 10 110 0 60 6 100 0v42H0Z" fill="#7fb9c4" /><path d="M66 46h36v108H66Z" fill={C.cream} stroke={C.stone} strokeWidth="1.4" /><path d="M58 46 84 24l26 22Z" fill={C.rose} />
      <path d="M102 62c70 0 20 44 78 44s16 44 74 50" fill="none" stroke={C.petal} strokeWidth="17" strokeLinecap="round" /><path d="M102 62c70 0 20 44 78 44s16 44 74 50" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
      <circle cx="52" cy="172" r="14" fill="none" stroke={C.gold} strokeWidth="8" /><path d="M210 180c18-8 26 6 44 0" stroke="#fff" strokeWidth="3" fill="none" /><Window x={78} y={74} w={12} h={22} /><Window x={78} y={110} w={12} h={22} />
    </Scene>
  ),
  viewpoint: (
    <Scene sky="rose" sun={[122, 84]}>
      <path d="M320 74 254 92l-28 34-36 14-16 60h146Z" fill={C.clay} /><path d="M320 74 254 92l-10 12 76-12Z" fill={C.leaf} /><Tree x={296} y={80} s={0.8} />
      <path d="M196 138V116m18 12v-22m18 14V98m18 8V84M196 118l54-32" stroke={C.dark} strokeWidth="3" strokeLinecap="round" />
      <circle cx="268" cy="62" r="6" fill={C.dark} /><path d="M261 88V74a7 7 0 0 1 14 0v14Z" fill={C.rose} /><path d="M22 52q8-8 14 0 6-8 14 0M60 36q6-6 11 0 5-6 11 0" stroke={C.dark} strokeWidth="2" fill="none" />
    </Scene>
  ),
  mountain: (
    <Scene sky="mint" sun={[58, 42]}>
      <path d="M70 200 178 38l122 162Z" fill={C.green} /><path d="M178 38 152 78l14 8 12-10 14 12 14-10Z" fill={C.cream} />
      {[116, 138, 160, 182].map((y, i) => <path key={y} d={`M${126 - i * 14} ${y}q52 ${12} ${112 + i * 30} 0`} stroke={C.mint} strokeWidth="5" fill="none" />)}
      <g fill="#fff"><ellipse cx="86" cy="92" rx="36" ry="10" /><ellipse cx="66" cy="84" rx="20" ry="10" /><ellipse cx="262" cy="108" rx="40" ry="10" /><ellipse cx="282" cy="99" rx="20" ry="10" /></g><Tree x={40} y={194} /><Tree x={286} y={196} s={0.9} />
    </Scene>
  ),
  still: (
    <Scene sky="rose" hills={false} sun={[286, 34]}>
      <path d="M0 158h320v42H0Z" fill={C.sand} /><path d="M34 158h100v-26H34Z" fill={C.clay} /><path d="M66 158q18-24 36 0Z" fill={C.sun} />
      <path d="M44 132c-10-40 14-56 40-56s50 16 40 56Z" fill={C.gold} stroke={C.gold} strokeWidth="2" /><path d="M66 78c0-20 8-28 18-28s18 8 18 28Z" fill="#dcae59" />
      <path d="M92 56c50-20 78 10 92 58" fill="none" stroke={C.gold} strokeWidth="8" strokeLinecap="round" /><path d="M160 158v-34c0-6 8-8 8-14v-6h32v6c0 6 8 8 8 14v34Z" fill="#fff" stroke={C.stone} strokeWidth="1.5" /><path d="M162 156v-22h44v22Z" fill={C.blush} />
      <Rose x={244} y={138} s={1.1} /><Rose x={284} y={146} s={0.85} /><Rose x={262} y={112} s={0.7} /><Rose x={16} y={148} s={0.7} />
    </Scene>
  ),
  rosefarm: (
    <Scene sky="gold" sun={[74, 44]}>
      <path d="M0 146c90-22 210 12 320-12v66H0Z" fill={C.leaf} />{[158, 178, 198].map((y, r) => Array.from({ length: 7 }, (_, i) => <Bush key={`${y}${i}`} x={i * 54 + (r % 2 ? 24 : 0)} y={y} s={0.8 + r * 0.2} />))}
      <Rose x={254} y={78} s={1.5} /><path d="M254 112v34" stroke={C.green} strokeWidth="5" /><Leaf x={256} y={134} r={-14} s={0.9} />
    </Scene>
  ),
  park: (
    <Scene sky="mint"><path d="M0 150c80-20 200 20 320-6v56H0Z" fill={C.leaf} /><path d="M128 200c8-34 60-30 44-60" stroke={C.cream} strokeWidth="20" fill="none" /><Tree x={48} y={166} s={1.3} /><Tree x={86} y={172} s={0.9} /><Tree x={274} y={166} s={1.3} />
      <path d="M190 164c4-26 34-30 46 0Z" fill={C.stone} /><path d="M206 180h52M212 180v12m40-12v12M206 172h52" stroke={C.clay} strokeWidth="4" /><Rose x={108} y={188} s={0.5} /><Rose x={22} y={188} s={0.55} /></Scene>
  ),
  park2: (
    <Scene sky="gold"><path d="M0 152c80-14 200 14 320-4v52H0Z" fill="#cdbb7c" /><path d="M66 176h60v-34M96 176v-50" stroke={C.clay} strokeWidth="6" fill="none" /><path d="M36 128c10-30 44-34 60-26 24-14 58-2 62 26Z" fill={C.green} />
      <path d="M184 178h92l12 12H176Z" fill={C.rose} /><path d="M216 176v-16h20v16Z" fill={C.gold} /><path d="M236 164h8v6h-8M222 160v-5h8v5" stroke={C.gold} strokeWidth="2.5" fill="none" /><Tree x={296} y={160} s={0.8} /></Scene>
  ),
  market: (
    <Scene sky="rose" hills={false} sun={[160, 34]}>
      <path d="M0 66h96v134H0Zm224 0h96v134h-96Z" fill={C.cream} /><path d="M96 80h128v120H96Z" fill="#f3dcc0" /><path d="M126 200v-64a34 34 0 0 1 68 0v64Z" fill={C.dark} opacity=".8" />
      {[4, 230].map((x) => <g key={x}>{[0, 1, 2, 3].map((i) => <path key={i} d={`M${x + i * 21} 98h21v18a10.5 10.5 0 0 1-21 0Z`} fill={i % 2 ? "#fff" : C.rose} />)}<path d={`M${x + 4} 158h76v34H${x + 4}Z`} fill={C.clay} />{[0, 1, 2].map((i) => <circle key={i} cx={x + 18 + i * 24} cy="154" r="11" fill={[C.gold, C.petal, C.leaf][i]} />)}</g>)}
      <path d="M96 84c40 26 88 26 128 0" stroke={C.clay} strokeWidth="2" fill="none" />{[122, 160, 198].map((x, i) => <path key={x} d={`M${x - 7} ${i === 1 ? 104 : 98}h14l-3 16h-8Z`} fill={C.sun} />)}
    </Scene>
  ),
  museum: (
    <Scene sky="gold" hills={false} sun={[282, 34]}>
      <path d="M0 160h320v40H0Z" fill={C.clay} /><path d="M26 24h268v136H26Z" fill={C.cream} /><path d="M26 24h268v10H26Z" fill={C.gold} />
      <path d="M50 160v-58a26 26 0 0 1 52 0v58Zm84 0v-58a26 26 0 0 1 52 0v58Zm84 0v-58a26 26 0 0 1 52 0v58Z" fill="#f3dcc0" /><path d="M64 160c-10-22 4-26 4-38h16c0 12 14 16 4 38Z" fill={C.rose} />
      <path d="M144 156c0-16 32-16 32 0Zm16-14v-10m-14 14c-10-2-10-12-2-14" stroke={C.gold} strokeWidth="4" fill={C.gold} /><path d="M232 154 254 108m2 46-24-44" stroke={C.stone} strokeWidth="5" strokeLinecap="round" /><circle cx="244" cy="132" r="11" fill={C.green} />
    </Scene>
  ),
  dam: (
    <Scene sky="gold" sun={[60, 42]}><path d="M0 200V92l66 44v64Zm320 0V84l-64 50v66Z" fill={C.clay} /><path d="M52 126h216v66H52Z" fill="#cbb49a" />
      {[126, 143, 160, 177].flatMap((y, r) => Array.from({ length: 8 }, (_, i) => <rect key={`${y}${i}`} x={53 + i * 27 - (r % 2 ? 0 : 0)} y={y + 1} width={r % 2 ? 23 : 25} height="14" rx="3" fill={(i + r) % 3 ? "#bba386" : "#a88f74"} />))}
      <path d="M0 190h320v10H0Z" fill={C.leaf} /><Bush x={34} y={192} s={0.8} /></Scene>
  ),
  dam2: (
    <Scene sky="mint" sun={[262, 44]}><path d="M0 200V96l70 38v66Zm320 0V96l-70 38v66Z" fill={C.green} /><path d="M58 118h204v18H58Z" fill="#7fb9c4" /><path d="M58 134q102 26 204 0v44q-102 22-204 0Z" fill={C.cream} stroke={C.stone} strokeWidth="1.5" />
      <path d="M144 148h32v36h-32Z" fill="#7fb9c4" /><path d="M0 184h320v16H0Z" fill={C.leaf} /><Tree x={30} y={190} s={0.8} /><Tree x={290} y={190} s={0.8} /></Scene>
  ),
};
export const PlaceArt = ({ art }: { art: string }) => <>{ART[art] ?? ART.mountain}</>;

export const Logo = ({ size = 34 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="-26 -26 52 52" aria-hidden="true"><Rose /></svg>
);

export function HeroArt() {
  return (
    <svg className="hero-art" viewBox="0 0 390 680" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <path d="M-1400-900H1800V680H-1400Z" fill="#fdeef0" /><circle cx="286" cy="318" r="52" fill="#fbdf9f" /><circle cx="286" cy="318" r="38" fill={C.sun} />
      <g className="drift" fill="#fff"><ellipse cx="76" cy="304" rx="58" ry="11" /><ellipse cx="54" cy="295" rx="28" ry="12" /><ellipse cx="348" cy="372" rx="48" ry="9" /></g>
      <path d="M-1400 400-1200 350-1000 410-800 350-600 420-420 340-300 400-160 310-40 380 20 346 86 398 148 332 206 376 266 336 342 394 432 342 582 402 790 342 950 396 1150 350 1400 400 1800 360V680H-1400Z" fill="#f3cbd6" />
      <path d="M-1400 470-1150 410-900 480-600 470-380 400-230 460-80 390 10 434 80 394 154 438 232 368 320 434 410 384 590 454 790 394 1000 460 1250 400 1800 470V680H-1400Z" fill={C.mauve} />
      <path d="M-1400 500C-1100 470-850 540-600 520c200-60 420 20 590-46 90 40 150-34 214-20 70 14 110 40 186 10 190 40 380-40 600 10C1250 510 1500 460 1800 490V680H-1400Z" fill={C.leaf} />
      <path d="M1200 42-600 813" stroke={C.dark} strokeWidth="1.8" />
      <g className="cable"><g transform="translate(330 415)"><path d="M0 0v13" stroke={C.dark} strokeWidth="2.4" /><rect x="-19" y="12" width="38" height="28" rx="9" fill={C.rose} /><rect x="-14" y="17" width="12" height="11" rx="2.5" fill={C.cream} /><rect x="2" y="17" width="12" height="11" rx="2.5" fill={C.cream} /></g></g>
      <path d="M-1400 590C-1100 560-850 600-600 580c240-40 460 10 640-30 130-28 220 30 350 4 200-30 400 20 600-10C1250 530 1500 570 1800 545V680H-1400Z" fill={C.green} />
      <path d="M210 548c-60 14-70 24-14 34s40 26-34 36-50 30 10 62" fill="none" stroke={C.cream} strokeWidth="13" strokeLinecap="round" /><path d="M210 548c-60 14-70 24-14 34s40 26-34 36-50 30 10 62" fill="none" stroke={C.gold} strokeWidth="1.6" strokeDasharray="7 7" />
      {[[-150, 604], [-90, 588], [-40, 612], [40, 584], [84, 604], [270, 580], [318, 594], [366, 578], [430, 600], [500, 586], [560, 610], [250, 626], [300, 636]].map(([x, y]) => <Bush key={`${x}${y}`} x={x} y={y} s={1.05} />)}
      {[[-190, 40, 1.5], [0, -128, 1], [310, -96, 1], [520, 30, 1.6], [-420, 60, 1.3], [760, 60, 1.4]].map(([x, y, k], i) => (
        <g key={x} transform={`translate(${x} ${y})`}><g className="sway" style={{ animationDelay: `${-i * 1.7}s` }}>
          <path d={`M44 860c-6-120 4-190 0-264M44 650c-14-10-26-14-40-12M46 636c12-14 24-18 40-18`} fill="none" stroke={C.dark} strokeWidth="4.5" strokeLinecap="round" />
          <Leaf x={48} y={654} r={-10} s={1.2} /><Leaf x={40} y={672} r={195} s={1.1} /><Rose x={44} y={584} s={1.55 * k} /><Rose x={88} y={618} s={0.85 * k} /><Rose x={4} y={634} s={0.95 * k} />
        </g></g>
      ))}
    </svg>
  );
}

export const StepArt = ({ n }: { n: 1 | 2 | 3 }) => (
  <svg viewBox="0 0 320 170" aria-hidden="true">
    <path d="M0 0h320v170H0Z" fill={["#fbe3e8", "#e2f0e6", "#fdeccb"][n - 1]} />
    {n === 1 && <>
      <circle cx="104" cy="84" r="46" fill="#fff" stroke={C.rose} strokeWidth="6" /><path d="M104 56v28l20 13" stroke={C.dark} strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round" />{[0, 90, 180, 270].map((a) => <path key={a} transform={`rotate(${a} 104 84)`} d="M104 46v6" stroke={C.gold} strokeWidth="4" />)}
      <path d="M172 66h96a10 10 0 0 1 10 10v52a10 10 0 0 1-10 10h-96a10 10 0 0 1-10-10V76a10 10 0 0 1 10-10Z" fill={C.green} /><path d="M170 66 246 40l8 26Z" fill={C.leaf} /><path d="M246 90h36v24h-36a12 12 0 0 1 0-24Z" fill={C.gold} /><circle cx="250" cy="102" r="4.5" fill={C.cream} /><Rose x={186} y={110} s={0.62} />
    </>}
    {n === 2 && <>
      <rect x="92" y="14" width="136" height="146" rx="16" fill="#fff" stroke={C.stone} strokeWidth="1.5" /><path d="M204 44v84" stroke={C.petal} strokeWidth="4" strokeDasharray="1 9" strokeLinecap="round" />
      {[40, 86, 132].map((y, i) => <g key={y}><circle cx="204" cy={y} r="12" fill={[C.rose, C.green, C.gold][i]} /><path d={`M120 ${y - 5}h64`} stroke={C.dark} strokeWidth="6" strokeLinecap="round" /><path d={`M144 ${y + 9}h40`} stroke={C.blush} strokeWidth="5" strokeLinecap="round" /></g>)}
      <Tree x={50} y={156} s={1.1} /><Bush x={274} y={150} s={1.3} />
    </>}
    {n === 3 && <>
      <path d="M176 60h104v86H176Z" fill="#fffdf9" stroke={C.stone} strokeWidth="1.5" /><path d="M170 54h116v8H170Z" fill={C.gold} />{[188, 220, 252].flatMap((x) => [72, 104].map((y) => <Window key={`${x}${y}`} x={x} y={y} w={14} h={22} />))}<path d="M0 146h320v24H0Z" fill={C.leaf} />
      <rect x="54" y="26" width="76" height="126" rx="14" fill={C.dark} /><rect x="61" y="36" width="62" height="98" rx="5" fill="#fbe3e8" /><path d="M72 76h40v36H72Z" fill="#fff" stroke={C.stone} /><path d="M69 72h46v5H69Z" fill={C.gold} />{[77, 88, 99].map((x) => <Window key={x} x={x} y={84} w={7} h={13} />)}
      <path d="M66 54v-12h12m28 0h12v12m0 62v12h-12m-28 0H66v-12" stroke={C.rose} strokeWidth="3" fill="none" /><circle cx="92" cy="143" r="4.5" fill={C.cream} /><path d="M140 72q10 14 0 28m10-38q18 24 0 48" stroke={C.rose} strokeWidth="4" fill="none" strokeLinecap="round" />
    </>}
  </svg>
);
