/* MANVE Demo 360°: tablet UI prototype.
 *
 * Two modes:
 *   Presentation room: choose how many screens and how they're arranged,
 *     assign a real TV to each by its on-screen ID, drag media onto them.
 *   360 view: drag a 360 photo on the tablet; one TV or several follow live.
 *
 * Everything outside the UI is faked: the TV list stands in for Wi-Fi
 * discovery, and "Sending" stands in for the file transfer to the TV. In the
 * real build those become WebSocket messages to the TV app on the same
 * network.
 */
'use strict';

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const ic = (n, c = '') => `<svg class="i ${c}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const say = t => { const l = $('#live'); l.textContent = ''; setTimeout(() => (l.textContent = t), 30); };
const angDiff = (a, b) => ((b - a + 540) % 360) - 180;
const norm360 = a => ((a % 360) + 360) % 360;
const MINUS = `<svg class="i" aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12h14"/></svg>`;
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const TVC = ['#5b8cff', '#33c48d', '#f2b44d', '#e46bd6', '#4fd1e8', '#f07a6b'];

/* ---------- fake network ---------- */
const TVS = [
  { id: '7KQ482', model: 'Mi Box S', sig: 4 },
  { id: 'R2M915', model: 'Sony Bravia 55"', sig: 4 },
  { id: 'X9P031', model: 'Fire TV Stick 4K', sig: 3 },
  { id: 'B4T770', model: 'Mi Box S', sig: 4 },
  { id: 'H6W208', model: 'Android TV box', sig: 2 },
  { id: 'N3C564', model: 'OnePlus TV 43"', sig: 3 },
  { id: 'Q8L119', model: 'Mi Box S', sig: 4 },
  { id: 'D5Z846', model: 'Chromecast with Google TV', sig: 3 }
];
const fmtId = id => id.slice(0, 3) + ' ' + id.slice(3);
const normId = s => s.replace(/[^a-z0-9]/gi, '').toUpperCase();

const KIND = {
  video: { icon: 'film', label: 'Video', chip: 'Videos' },
  image: { icon: 'image', label: 'Photo', chip: 'Photos' },
  pdf: { icon: 'file', label: 'PDF', chip: 'PDFs' },
  '360': { icon: '360', label: '360', chip: '360' }
};
const MEDIA = [
  { id: 'm1', name: 'Welcome loop', kind: 'video', meta: '0:30 · 24 MB', size: 24, dur: 30, hue: 222 },
  { id: 'm2', name: 'Q4 results', kind: 'pdf', meta: '12 pages · 8 MB', size: 8, pages: 12, hue: 352 },
  { id: 'm3', name: 'Product reel', kind: 'video', meta: '1:45 · 180 MB', size: 180, dur: 105, hue: 158 },
  { id: 'm4', name: 'Case study', kind: 'pdf', meta: '6 pages · 5 MB', size: 5, pages: 6, hue: 32 },
  { id: 'm5', name: 'Brand wall', kind: 'image', meta: '4K · 3 MB', size: 3, hue: 268 },
  { id: 'm6', name: 'Team photo', kind: 'image', meta: '6 MB', size: 6, hue: 192 },
  { id: 'm7', name: 'Store opening', kind: 'video', meta: '0:58 · 64 MB', size: 64, dur: 58, hue: 12 },
  { id: 'p1', name: 'Lakeside 360', kind: '360', meta: '8K · 22 MB', size: 22, pano: 'day' },
  { id: 'p2', name: 'Dusk rooftop 360', kind: '360', meta: '8K · 19 MB', size: 19, pano: 'dusk' }
];
// A few files are already on the first TVs, so the demo shows both an
// instant switch and a first-time transfer.
MEDIA.forEach(m => (m.cachedOn = new Set(['m1', 'm2', 'm5'].includes(m.id) ? TVS.slice(0, 4).map(t => t.id) : [])));
const media = id => MEDIA.find(m => m.id === id);
const thumbCache = {};
const panoThumb = m => thumbCache[m.id] || (thumbCache[m.id] = Pano.thumb(m.pano));

/* ---------- state ---------- */
const emptySlot = () => ({ tv: null, status: 'empty', m: null, page: 1, pos: 0, paused: false, black: false, prog: 0 });
const S = {
  screen: 'home',
  theme: localStorage.getItem('pt-theme') || 'dark',
  room: { name: 'Board room', count: 4, layout: 'sides', slots: [] },
  v: { photo: 'p1', multi: false, count: 3, style: 'surround', slots: [], yaw: 0, pitch: 0, fov: 90, vel: 0, velP: 0, auto: false, freeze: false, shown: [], frozen: [] },
  filter: 'all', q: '', sel: null,
  coach: localStorage.getItem('pt-coach') === 'done' ? -1 : 0,
  scanned: false
};

/* ---------- illustrations ---------- */
const ART_ROOM = `<svg class="art" viewBox="0 0 400 200" role="img" aria-label="Media flying from the tablet to TVs on both sides">
  <defs>
    <linearGradient id="ga" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5b8cff"/><stop offset="1" stop-color="#7d5cff"/></linearGradient>
    <linearGradient id="gb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#33c48d"/><stop offset="1" stop-color="#1f8fb3"/></linearGradient>
  </defs>
  ${[[35, 32], [35, 112], [269, 32], [269, 112]].map(([x, y]) => `<rect class="t-body" x="${x}" y="${y}" width="96" height="58" rx="7"/><rect class="t-screen" x="${x + 4}" y="${y + 4}" width="88" height="50" rx="4"/>`).join('')}
  <rect class="glow-a" x="39" y="36" width="88" height="50" rx="4" fill="url(#ga)"/>
  <rect class="glow-b" x="273" y="116" width="88" height="50" rx="4" fill="url(#gb)"/>
  <rect class="t-body" x="150" y="28" width="100" height="144" rx="13"/>
  <rect class="t-faint" x="160" y="37" width="44" height="5" rx="2.5"/>
  ${[160, 202].map(x => [48, 82, 116].map(y => `<rect class="t-tile" x="${x}" y="${y}" width="38" height="26" rx="5"/>`).join('')).join('')}
  <rect class="fly" x="160" y="82" width="38" height="26" rx="5" fill="url(#ga)"/>
  <rect class="fly b" x="202" y="116" width="38" height="26" rx="5" fill="url(#gb)"/>
</svg>`;

const MOUNTAINS = `<path d="M0 70 L30 48 L55 62 L85 34 L118 60 L140 50 L170 66 L200 40 L232 62 L262 46 L290 64 L320 36 L352 60 L380 48 L410 66 L440 40 L472 62 L500 50 L530 66 L560 40 L600 62 L600 110 L0 110 Z" fill="#3b5a8c"/>
  <path d="M0 84 L40 70 L80 80 L120 66 L160 82 L200 70 L240 84 L280 68 L320 82 L360 70 L400 84 L440 68 L480 82 L520 70 L560 84 L600 72 L600 110 L0 110 Z" fill="#2c4a3a"/>`;
const ART_360 = `<svg class="art" viewBox="0 0 400 200" role="img" aria-label="Dragging on the tablet turns the view on the TV">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b3f78"/><stop offset="1" stop-color="#e59a74"/></linearGradient>
    <clipPath id="tvclip"><rect x="184" y="34" width="180" height="104" rx="5"/></clipPath>
    <clipPath id="tabclip"><rect x="46" y="60" width="96" height="70" rx="5"/></clipPath>
  </defs>
  <rect class="t-body" x="178" y="28" width="192" height="116" rx="9"/>
  <rect x="184" y="34" width="180" height="104" rx="5" fill="url(#sky)"/>
  <g clip-path="url(#tvclip)"><g class="pan" style="transform:translateX(-30px)"><g transform="translate(184 34) scale(1 .945)"><circle cx="300" cy="34" r="9" fill="#ffe3a8"/>${MOUNTAINS}</g></g></g>
  <path d="M250 158h48M274 144v14" stroke="var(--line-2)" stroke-width="3" stroke-linecap="round"/>
  <rect class="t-body" x="38" y="44" width="112" height="112" rx="13"/>
  <rect x="46" y="60" width="96" height="70" rx="5" fill="url(#sky)"/>
  <g clip-path="url(#tabclip)"><g class="pan" style="transform:translateX(-30px)"><g transform="translate(46 60) scale(.53 .64)"><circle cx="300" cy="34" r="9" fill="#ffe3a8"/>${MOUNTAINS}</g></g></g>
  <rect class="t-faint" x="46" y="138" width="40" height="5" rx="2.5"/>
  <g class="finger"><circle cx="94" cy="96" r="11" fill="#fff" opacity=".22"/><circle cx="94" cy="96" r="6" fill="#fff" opacity=".9"/></g>
  <path class="dash-flow" d="M152 96 C 165 96, 166 86, 176 86" fill="none" stroke="var(--accent)" stroke-width="2"/>
</svg>`;

const STEP_TV = `<svg class="art" viewBox="0 0 150 92" role="img" aria-label="A TV showing its ID">
  <rect class="t-body" x="15" y="6" width="120" height="70" rx="7"/><rect class="t-screen" x="20" y="11" width="110" height="60" rx="4"/>
  <text x="75" y="33" text-anchor="middle" font-size="8" fill="#7c86a0" font-family="sans-serif">MANVE · TV ID</text>
  <text x="75" y="53" text-anchor="middle" font-size="17" font-weight="700" fill="#9db6ff" font-family="ui-monospace, monospace" letter-spacing="1.5">7KQ 482</text>
  <path d="M60 86h30M75 76v10" stroke="var(--line-2)" stroke-width="2.5" stroke-linecap="round"/>
</svg>`;
const STEP_PICK = `<svg class="art" viewBox="0 0 150 92" role="img" aria-label="Choosing a TV from a list on the tablet">
  <rect class="t-body" x="38" y="4" width="74" height="84" rx="9"/>
  ${[18, 38, 58].map(y => `<rect class="t-tile" x="45" y="${y}" width="60" height="15" rx="4"/><rect class="t-faint" x="51" y="${y + 5}" width="26" height="5" rx="2"/>`).join('')}
  <rect class="row-hl" x="45" y="38" width="60" height="15" rx="4" fill="var(--accent)" opacity="0"/>
  <circle class="tap" cx="92" cy="45.5" r="6" fill="none" stroke="var(--accent)" stroke-width="2"/>
</svg>`;
const STEP_SEND = `<svg class="art" viewBox="0 0 150 92" role="img" aria-label="Media going from the tablet to a TV">
  <rect class="t-body" x="8" y="30" width="42" height="54" rx="7"/><rect x="14" y="38" width="30" height="20" rx="3" fill="var(--accent)"/>
  <rect class="t-body" x="78" y="16" width="66" height="42" rx="5"/><rect class="t-screen" x="82" y="20" width="58" height="34" rx="3"/>
  <rect class="glow-a" x="82" y="20" width="58" height="34" rx="3" fill="var(--accent)"/>
  <path class="dash-flow" d="M50 50 C 62 50, 64 37, 76 37" fill="none" stroke="var(--accent)" stroke-width="2"/>
</svg>`;

const COACH = [
  { t: 'Add your TVs', p: 'Tap an empty screen, then pick the TV whose ID matches the one on its display.', svg: `<svg class="art" viewBox="0 0 268 110"><rect x="84" y="12" width="100" height="86" rx="12" fill="none" stroke="var(--line-2)" stroke-width="1.5" stroke-dasharray="5 5"/><circle cx="134" cy="55" r="16" fill="var(--accent-soft)"/><path d="M134 47v16M126 55h16" stroke="var(--accent)" stroke-width="2.2" stroke-linecap="round"/><circle class="tap" cx="134" cy="55" r="12" fill="none" stroke="var(--accent)" stroke-width="2"/></svg>` },
  { t: 'Drag media onto a screen', p: 'Hold a file and drop it on any TV. Or tap the file, then tap the TV.', svg: `<svg class="art" viewBox="0 0 268 110"><rect class="t-body" x="160" y="22" width="86" height="56" rx="7"/><rect class="t-screen" x="165" y="27" width="76" height="46" rx="4"/><rect class="coach-glow" x="165" y="27" width="76" height="46" rx="4" fill="var(--accent)"/><g class="coach-drag"><rect x="26" y="38" width="56" height="36" rx="6" fill="var(--accent)"/><circle cx="62" cy="62" r="8" fill="#fff" opacity=".9"/></g></svg>` },
  { t: 'Control each screen', p: 'Pause, flip PDF pages, black out or stop any TV from its card. Undo is always one tap away.', svg: `<svg class="art" viewBox="0 0 268 110"><rect class="t-body" x="74" y="10" width="120" height="66" rx="8"/><rect x="80" y="16" width="108" height="54" rx="4" fill="var(--accent)" opacity=".85"/>${[0, 1, 2, 3].map(k => `<rect class="t-tile" x="${82 + k * 28}" y="84" width="22" height="18" rx="5"/>`).join('')}<rect class="blink" x="89.5" y="88" width="3" height="10" fill="var(--text-2)"/><rect class="blink" x="95.5" y="88" width="3" height="10" fill="var(--text-2)"/></svg>` }
];

const RADAR = `<svg viewBox="0 0 170 170" aria-hidden="true">
  <defs><linearGradient id="sw" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="var(--accent)" stop-opacity="0"/><stop offset="1" stop-color="var(--accent)" stop-opacity=".45"/></linearGradient></defs>
  ${[28, 52, 76].map(r => `<circle cx="85" cy="85" r="${r}" fill="none" stroke="var(--line-2)"/>`).join('')}
  <circle class="radar-ring" cx="85" cy="85" r="80" stroke-width="2"/><circle class="radar-ring b" cx="85" cy="85" r="80" stroke-width="2"/><circle class="radar-ring c" cx="85" cy="85" r="80" stroke-width="2"/>
  <path class="sweep" d="M85 85 L85 9 A76 76 0 0 1 150 47 Z" fill="url(#sw)"/>
  ${[[52, 50, 0], [124, 66, .5], [62, 124, 1], [118, 118, 1.5]].map(([x, y, d]) => `<rect class="blip" x="${x - 7}" y="${y - 5}" width="14" height="10" rx="2" fill="var(--ok)" style="animation-delay:${d}s"/>`).join('')}
  <circle cx="85" cy="85" r="6" fill="var(--accent)"/>
</svg>`;

/* ---------- shell ---------- */
let teardown = null;
const DEPTH = { home: 0, roomSetup: 1, vSetup: 1, room: 2, v360: 2 };

function go(name) {
  const dir = DEPTH[name] >= DEPTH[S.screen] ? 1 : -1;
  if (teardown) { teardown(); teardown = null; }
  closeSheet(true);
  cancelSelect();
  S.screen = name;
  const sec = document.createElement('section');
  sec.className = 'screen';
  sec.innerHTML = SCREENS[name].html();
  $('#view').replaceChildren(sec);
  window.scrollTo(0, 0);
  sec.animate([{ opacity: 0, transform: `translateX(${22 * dir}px)` }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' });
  teardown = SCREENS[name].mount(sec) || null;
  renderCrumbs();
}

function renderCrumbs() {
  const label = { home: '', roomSetup: 'New room', vSetup: 'New 360 view', room: esc(S.room.name), v360: esc(media(S.v.photo)?.name || '360') }[S.screen];
  $('#crumbs').innerHTML = label ? `<span>/</span><b>${label}</b>` : '';
}

function setTheme(t) {
  S.theme = t;
  document.documentElement.dataset.theme = t;
  localStorage.setItem('pt-theme', t);
  $('#themeBtn').innerHTML = ic(t === 'dark' ? 'sun' : 'moon');
  $('meta[name="theme-color"]').content = t === 'dark' ? '#0a0c11' : '#f3f4f8';
}

document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]');
  if (g) go(g.dataset.go);
});
$('#themeBtn').addEventListener('click', () => setTheme(S.theme === 'dark' ? 'light' : 'dark'));
$('#fsBtn').addEventListener('click', () => {
  const d = document;
  if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
  else { const el = d.documentElement; (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el); }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (drag) return cancelDrag();
  if ($('#sheetRoot').children.length) return closeSheet();
  cancelSelect();
});

/* ---------- toasts ---------- */
function toast(msg, { undo, icon = 'check', ms = 4500 } = {}) {
  const box = $('#toasts');
  while (box.children.length > 2) box.firstElementChild.remove();
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = `${ic(icon)}<span>${msg}</span>${undo ? `<button>${ic('undo', 'sm')} Undo</button>` : ''}<i class="bar" style="animation-duration:${ms}ms"></i>`;
  const kill = () => { if (!t.isConnected) return; t.classList.add('out'); setTimeout(() => t.remove(), 260); };
  if (undo) t.querySelector('button').onclick = () => { undo(); kill(); say('Undone'); };
  box.appendChild(t);
  setTimeout(kill, ms);
}

/* ================= HOME ================= */
const Home = {
  html() {
    const h = new Date().getHours();
    const hi = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
    return `
    <div class="hero">
      <div><h1>${hi}</h1><p class="sub">Choose how you want to present. Everything runs on this Wi-Fi, no internet needed.</p></div>
      <div class="net-card">
        <span class="net-ico">${ic('wifi')}</span>
        <div><b>${TVS.length} TVs ready on Office Wi-Fi</b><small>Each one shows its ID on screen</small></div>
      </div>
    </div>
    <div class="modes">
      <button class="mode" data-go="roomSetup">
        <div class="mode-art">${ART_ROOM}</div>
        <div class="mode-body"><h2>Presentation room</h2><p>Arrange screens around you, then drag videos, photos and PDFs onto any of them.</p><span class="mode-cta">Set up a room ${ic('arrow', 'sm')}</span></div>
      </button>
      <button class="mode" data-go="vSetup">
        <div class="mode-art">${ART_360}</div>
        <div class="mode-body"><h2>360 view</h2><p>Open a 360 photo and look around from the tablet. Show it on one TV, or several around the room.</p><span class="mode-cta">Start a 360 view ${ic('arrow', 'sm')}</span></div>
      </button>
    </div>
    <div class="home-row">
      <div class="panel">
        <h3>How it works</h3>
        <div class="steps">
          <div class="step">${STEP_TV}<b><span class="step-n">1</span>Open the app on each TV</b><small>It shows a short TV ID</small></div>
          <div class="step">${STEP_PICK}<b><span class="step-n">2</span>Pick the TVs here</b><small>Match the IDs, no typing IPs</small></div>
          <div class="step">${STEP_SEND}<b><span class="step-n">3</span>Drag and present</b><small>Changes show up instantly</small></div>
        </div>
      </div>
      <div class="panel">
        <h3>Recent</h3>
        <div class="recent-list">
          <button class="recent" data-recent="board"><span class="recent-ico">${ic('columns')}</span><span style="flex:1"><b>Board room</b><small>4 screens · Left and right</small></span>${ic('next', 'sm')}</button>
          <button class="recent" data-recent="showroom"><span class="recent-ico">${ic('360')}</span><span style="flex:1"><b>Dusk rooftop 360</b><small>3 screens · Surround</small></span>${ic('next', 'sm')}</button>
        </div>
      </div>
    </div>`;
  },
  mount(sec) {
    sec.addEventListener('click', e => {
      const r = e.target.closest('[data-recent]');
      if (!r) return;
      if (r.dataset.recent === 'board') {
        S.room = { name: 'Board room', count: 4, layout: 'sides', slots: Array.from({ length: 4 }, emptySlot) };
        go('room');
        TVS.slice(0, 4).forEach((t, i) => setTimeout(() => assign('r', i, t.id, true), 150 + i * 160));
      } else {
        Object.assign(S.v, { photo: 'p2', multi: true, count: 3, style: 'surround', fov: 90, yaw: 0, pitch: 0, slots: Array.from({ length: 3 }, emptySlot) });
        go('v360');
        TVS.slice(4, 7).forEach((t, i) => setTimeout(() => assign('v', i, t.id, true), 150 + i * 160));
      }
    });
  }
};

/* ================= ROOM SETUP ================= */
function previewLayout(n, layout) {
  const tvs = [];
  let md;
  if (layout === 'sides') {
    const L = Math.ceil(n / 2), R = n - L;
    for (let i = 0; i < L; i++) tvs.push([12, (i + 1) * 100 / (L + 1)]);
    for (let i = 0; i < R; i++) tvs.push([88, (i + 1) * 100 / (R + 1)]);
    md = { x: 50, y: 50, w: 50, h: 74 };
  } else if (layout === 'grid') {
    const cols = Math.min(n, 4), rows = Math.ceil(n / cols);
    for (let i = 0; i < n; i++) tvs.push([8 + ((i % cols) + .5) * 84 / cols, 15 + Math.floor(i / cols) * 23]);
    md = rows === 1 ? { x: 50, y: 64, w: 84, h: 50 } : { x: 50, y: 74, w: 84, h: 34 };
  } else {
    for (let i = 0; i < n; i++) { const a = (-90 + i * 360 / n) * Math.PI / 180; tvs.push([50 + 37 * Math.cos(a), 50 + 38 * Math.sin(a)]); }
    md = { x: 50, y: 50, w: 32, h: 30 };
  }
  return { tvs, md };
}
const LAYOUTS = { sides: ['columns', 'Left and right', 'Screens on both sides, media in the middle'], grid: ['grid', 'Grid', 'Screens in rows, media below'], circle: ['circle', 'Circle', 'Screens around the media'] };

const RoomSetup = {
  html() {
    const r = S.room;
    return `
    <div class="page-head">
      <button class="icon-btn" data-go="home" aria-label="Back">${ic('back')}</button>
      <div><h1>New presentation room</h1><p class="sub">Choose how many screens and how they're arranged. You'll pick the actual TVs next.</p></div>
    </div>
    <div class="setup">
      <div class="setup-form">
        <label class="field"><span>Room name</span><input class="input" id="rname" value="${esc(r.name)}" maxlength="40" autocomplete="off"></label>
        <div class="field"><span class="field-label">Screens</span>
          <div class="stepper">
            <button class="icon-btn" data-step="-1" aria-label="Fewer screens">${MINUS}</button>
            <span class="val" id="cnt" aria-live="polite">${r.count}</span>
            <button class="icon-btn" data-step="1" aria-label="More screens">${ic('plus')}</button>
            <div class="quick">${[2, 4, 6, 8].map(n => `<button data-n="${n}" class="${n === r.count ? 'on' : ''}">${n}</button>`).join('')}</div>
          </div>
        </div>
        <div class="field"><span class="field-label">Arrangement</span>
          <div class="options" role="radiogroup">${Object.entries(LAYOUTS).map(([k, [i, t, s]]) => `<button class="opt ${r.layout === k ? 'on' : ''}" data-layout="${k}" role="radio" aria-checked="${r.layout === k}">${ic(i, 'lg')}<b>${t}</b><small>${s}</small></button>`).join('')}</div>
        </div>
        <div><button class="btn primary lg" data-act="create">Create room ${ic('arrow', 'sm')}</button></div>
      </div>
      <div class="panel preview-card">
        <div class="pv-stage" id="pv"><div class="pv-media" id="pvm">${ic('image')}</div>${Array.from({ length: 8 }, (_, i) => `<div class="pv-tv" data-pv="${i}">${i + 1}</div>`).join('')}</div>
        <p class="pv-cap" id="pvcap"></p>
      </div>
    </div>`;
  },
  mount(sec) {
    const update = (bump) => {
      const r = S.room;
      const cnt = $('#cnt', sec);
      cnt.textContent = r.count;
      if (bump) { cnt.classList.remove('bump'); void cnt.offsetWidth; cnt.classList.add('bump'); }
      $$('.quick button', sec).forEach(b => b.classList.toggle('on', +b.dataset.n === r.count));
      $$('.opt', sec).forEach(b => { const on = b.dataset.layout === r.layout; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
      const { tvs, md } = previewLayout(r.count, r.layout);
      const pm = $('#pvm', sec);
      Object.assign(pm.style, { left: md.x + '%', top: md.y + '%', width: md.w + '%', height: md.h + '%' });
      $$('.pv-tv', sec).forEach((el, i) => {
        const p = tvs[i];
        el.classList.toggle('off', !p);
        if (p) { el.style.left = p[0] + '%'; el.style.top = p[1] + '%'; }
      });
      $('#pvcap', sec).textContent = `${r.count} ${r.count === 1 ? 'screen' : 'screens'} · ${LAYOUTS[r.layout][1]}`;
    };
    update();
    sec.addEventListener('click', e => {
      const b = e.target.closest('[data-step],[data-n],[data-layout],[data-act]');
      if (!b) return;
      const r = S.room;
      if (b.dataset.step) { r.count = clamp(r.count + +b.dataset.step, 1, 8); update(true); }
      if (b.dataset.n) { r.count = +b.dataset.n; update(true); }
      if (b.dataset.layout) { r.layout = b.dataset.layout; update(); }
      if (b.dataset.act === 'create') {
        r.name = $('#rname', sec).value.trim() || 'Presentation room';
        r.slots = Array.from({ length: r.count }, (_, i) => r.slots[i] || emptySlot());
        go('room');
      }
    });
  }
};

/* ================= ROOM ================= */
const rSlots = () => S.room.slots;

function libHTML() {
  return `
  <div class="lib" id="lib">
    <div class="lib-head"><h2 style="font-size:16px">Media</h2>
      <label class="search">${ic('search', 'sm')}<input id="libq" placeholder="Search" value="${esc(S.q)}" aria-label="Search media"></label>
    </div>
    <div class="chips" role="tablist">${['all', 'video', 'image', 'pdf', '360'].map(k => `<button role="tab" data-filter="${k}" class="${S.filter === k ? 'on' : ''}" aria-selected="${S.filter === k}">${k === 'all' ? 'All' : KIND[k].chip}</button>`).join('')}</div>
    <div class="lib-grid" id="libGrid"></div>
    <div class="lib-foot"><label class="btn" style="width:100%">${ic('upload', 'sm')} Add from tablet<input type="file" id="upl" multiple accept="image/*,video/*,application/pdf"></label></div>
  </div>`;
}

function thumbStyle(m) {
  if (m.kind === '360') return `background-image:url(${panoThumb(m)})`;
  if (m.url) return `background-image:url(${m.url})`;
  const h = m.hue || 220;
  return `background-image:radial-gradient(120% 90% at 20% 10%, hsl(${h} 85% 66% / .9), transparent 60%), linear-gradient(135deg, hsl(${h} 70% 50%), hsl(${h + 40} 60% 28%))`;
}

function renderLib() {
  const g = $('#libGrid');
  if (!g) return;
  const q = S.q.trim().toLowerCase();
  const list = MEDIA.filter(m => (S.filter === 'all' || m.kind === S.filter) && (!q || m.name.toLowerCase().includes(q)));
  g.innerHTML = list.length ? list.map((m, k) => `
    <button class="tile ${S.sel === m.id ? 'sel' : ''}" data-m="${m.id}" style="--d:${k}" aria-label="${esc(m.name)}, ${KIND[m.kind].label}. Drag onto a screen, or press Enter then choose a screen">
      <div class="thumb" style="${thumbStyle(m)}">${m.kind === '360' || m.url ? '' : ic(KIND[m.kind].icon)}
        <span class="badge">${ic(KIND[m.kind].icon, 'sm')}${KIND[m.kind].label}</span></div>
      <div class="tile-name">${esc(m.name)}</div><div class="tile-meta">${esc(m.meta)}</div>
    </button>`).join('') : `<div class="empty-lib">Nothing matches "${esc(S.q)}"</div>`;
}

function faceHTML(m, s, i) {
  const k = m.kind;
  let inner = '';
  if (k === 'pdf') inner = `<div class="pdf-page" style="--h:${m.hue}"><i></i><i></i><i></i><i></i></div><span class="page-pill">${s.page} / ${m.pages}</span>`;
  else if (!(k === '360' || m.url)) inner = ic(KIND[k].icon);
  return `<div class="media-face ${k}" style="${thumbStyle(m)}">${inner}</div>
    <span class="media-label">${esc(m.name)}</span>
    ${k === 'video' ? `<div class="vbar" data-vbar="${i}"></div>` : ''}
    ${s.paused ? `<div class="paused-ov">${ic('pause')}</div>` : ''}`;
}

function slotInner(ctx, i) {
  const s = (ctx === 'r' ? S.room.slots : S.v.slots)[i];
  const label = `Screen ${i + 1}`;
  if (!s.tv) return `<button class="slot-empty" data-add="${i}"><span class="plus-ring">${ic('plus')}</span><b>Add a TV</b><small>${label}</small></button>`;
  const m = s.m && media(s.m);
  let screen;
  if (s.status === 'connecting') screen = `<div class="idle"><span class="spin"></span><span>Connecting to TV…</span></div>`;
  else if (ctx === 'v') screen = `<canvas data-vc="${i}"></canvas>${S.v.freeze ? '<span class="frozen-tag">Frozen</span>' : ''}`;
  else if (s.status === 'sending') screen = `<div class="ring-prog"><svg viewBox="0 0 44 44"><circle class="bg" cx="22" cy="22" r="18"/><circle class="fg" cx="22" cy="22" r="18" stroke-dasharray="113.1" stroke-dashoffset="${113.1 * (1 - s.prog)}"/></svg><span class="pct">Sending ${Math.round(s.prog * 100)}%</span></div>`;
  else if (m) screen = faceHTML(m, s, i);
  else screen = `<div class="idle">${ic('tv', 'lg')}<span>Ready<br>Drop media here</span></div>`;
  if (s.black) screen += `<div class="black-out">Blacked out</div>`;
  if (ctx === 'r') screen += `<div class="drop-hint">Drop to play</div>`;

  let ctl = '';
  if (ctx === 'v') {
    const o = vOffset(i);
    ctl = `<span class="hint">${s.status === 'connecting' ? '' : !S.v.multi || S.v.style === 'mirror' ? 'Shows the tablet view' : o === 0 ? 'Looks straight ahead' : `Looks ${Math.abs(Math.round(o))}° ${o < 0 ? 'left' : 'right'}`}</span>`;
  } else if (s.status === 'playing' && m) {
    if (m.kind === 'video') ctl += `<button class="icon-btn sm" data-ctl="pause" data-i="${i}" aria-label="${s.paused ? 'Play' : 'Pause'}">${ic(s.paused ? 'play' : 'pause', 'sm')}</button>`;
    if (m.kind === 'pdf') ctl += `<button class="icon-btn sm" data-ctl="prev" data-i="${i}" aria-label="Previous page">${ic('back', 'sm')}</button><span class="pg">${s.page}/${m.pages}</span><button class="icon-btn sm" data-ctl="next" data-i="${i}" aria-label="Next page">${ic('next', 'sm')}</button>`;
    ctl += `<span class="spacer"></span><button class="icon-btn sm ${s.black ? 'on' : ''}" data-ctl="black" data-i="${i}" aria-label="${s.black ? 'Show screen' : 'Black out screen'}" title="${s.black ? 'Show' : 'Black out'}">${ic(s.black ? 'eye' : 'eye-off', 'sm')}</button><button class="icon-btn sm" data-ctl="stop" data-i="${i}" aria-label="Stop" title="Stop">${ic('stop', 'sm')}</button>`;
  } else ctl = `<span class="hint">${s.status === 'sending' ? `Sending ${esc(m?.name || '')} to the TV` : s.status === 'connecting' ? '' : 'Nothing playing'}</span>`;

  const dotCls = s.status === 'playing' && !s.black ? 'playing' : s.status;
  return `<div class="slot-head">${ctx === 'v' ? `<span class="tv-color" style="background:${TVC[i % TVC.length]}"></span>` : `<span class="sdot ${dotCls}"></span>`}
      <div class="slot-name"><b>${label}</b><small>TV ${fmtId(s.tv)}</small></div>
      <button class="icon-btn sm flat" data-add="${i}" aria-label="Change TV for ${label}" title="Change TV">${ic('swap', 'sm')}</button></div>
    <div class="slot-screen">${screen}</div>
    <div class="slot-ctl">${ctl}</div>`;
}

function paintSlot(ctx, i, fx) {
  const sel = ctx === 'r' ? `#roomStage .slot[data-i="${i}"]` : `#vtvs .slot[data-i="${i}"]`;
  const el = $(sel);
  if (!el) return;
  const s = (ctx === 'r' ? S.room.slots : S.v.slots)[i];
  el.classList.toggle('has-tv', !!s.tv);
  el.classList.toggle('empty', !s.tv);
  el.classList.remove('hot');
  el.tabIndex = s.tv && ctx === 'r' ? 0 : -1;
  el.innerHTML = slotInner(ctx, i);
  if (fx === 'land') { el.classList.remove('just-landed'); void el.offsetWidth; el.classList.add('just-landed'); }
  if (fx === 'connected') {
    const b = document.createElement('div');
    b.className = 'connected-burst';
    b.innerHTML = `<span>${ic('check')}</span>`;
    el.querySelector('.slot-screen').appendChild(b);
    setTimeout(() => b.remove(), 1100);
  }
  if (ctx === 'v') sizeVCanvases();
  if (ctx === 'r') updateRoomChip();
}

function updateRoomChip() {
  const el = $('#connCount');
  if (!el) return;
  const sl = rSlots();
  const n = sl.filter(s => s.tv && s.status !== 'connecting').length;
  el.textContent = `${n} of ${sl.length}`;
  const blk = $('[data-act="blackAll"]');
  if (blk) {
    const allBlack = sl.some(s => s.tv) && sl.filter(s => s.tv).every(s => s.black);
    blk.innerHTML = allBlack ? `${ic('eye', 'sm')} Show all` : `${ic('eye-off', 'sm')} Black out all`;
  }
}

const Room = {
  html() {
    const r = S.room, n = r.count;
    const slot = (i, style = '') => `<div class="slot" data-i="${i}" style="${style}"></div>`;
    let stage;
    if (r.layout === 'sides') {
      const L = Math.ceil(n / 2);
      stage = `<div class="col">${Array.from({ length: L }, (_, i) => slot(i)).join('')}</div>${libHTML()}<div class="col">${Array.from({ length: n - L }, (_, i) => slot(i + L)).join('')}</div>`;
    } else if (r.layout === 'grid') {
      stage = `<div class="slots-grid" style="--cols:${Math.min(n, 4)}">${Array.from({ length: n }, (_, i) => slot(i)).join('')}</div>${libHTML()}`;
    } else {
      // Flatter than the setup preview's ellipse, so the top and bottom
      // screens clear the media panel in the middle.
      stage = `<div class="orbit"></div>${Array.from({ length: n }, (_, i) => {
        const a = (-90 + i * 360 / n) * Math.PI / 180;
        return slot(i, `left:${50 + 37 * Math.cos(a)}%;top:${50 + 37 * Math.sin(a)}%`);
      }).join('')}${libHTML()}`;
    }
    return `
    <div class="room room--${r.layout}">
      <div class="room-bar">
        <button class="icon-btn" data-go="roomSetup" aria-label="Back to room setup">${ic('back')}</button>
        <div class="room-title"><h1>${esc(r.name)}</h1><span class="chip live"><span class="pulse"></span><b id="connCount">0 of ${n}</b>&nbsp;connected</span></div>
        <div class="spacer"></div>
        <button class="btn ghost" data-act="blackAll"></button>
        <button class="btn ghost" data-act="stopAll">${ic('stop', 'sm')} Stop all</button>
      </div>
      <div class="room-stage" id="roomStage">${stage}</div>
    </div>`;
  },
  mount(sec) {
    rSlots().forEach((_, i) => paintSlot('r', i));
    renderLib();
    updateRoomChip();

    sec.addEventListener('click', e => {
      const t = e.target;
      const add = t.closest('[data-add]');
      if (add) return openPicker('r', +add.dataset.add);
      const c = t.closest('[data-ctl]');
      if (c) return control(+c.dataset.i, c.dataset.ctl);
      const f = t.closest('[data-filter]');
      if (f) { S.filter = f.dataset.filter; $$('.chips button', sec).forEach(b => { b.classList.toggle('on', b === f); b.setAttribute('aria-selected', b === f); }); return renderLib(); }
      const a = t.closest('[data-act]');
      if (a?.dataset.act === 'blackAll') return blackAll();
      if (a?.dataset.act === 'stopAll') return stopAll();
      const tile = t.closest('.tile');
      if (tile && e.detail === 0) return toggleSelect(media(tile.dataset.m)); // keyboard
      const slot = t.closest('.slot.has-tv');
      if (slot && S.sel) { sendTo(+slot.dataset.i, media(S.sel)); cancelSelect(); }
    });
    sec.addEventListener('keydown', e => {
      const slot = e.target.closest?.('.slot.has-tv');
      if (slot && S.sel && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); sendTo(+slot.dataset.i, media(S.sel)); cancelSelect(); }
    });
    $('#libq', sec).addEventListener('input', e => { S.q = e.target.value; renderLib(); });
    $('#upl', sec).addEventListener('change', e => { addUploads([...e.target.files]); e.target.value = ''; });
    sec.addEventListener('pointerdown', onTileDown);

    if (S.coach >= 0) showCoach();
    return () => { hideCoach(); };
  }
};

function addUploads(files) {
  files.forEach(f => {
    const kind = f.type === 'application/pdf' ? 'pdf' : f.type.startsWith('video/') ? 'video' : 'image';
    const mb = Math.max(1, Math.round(f.size / 1e6));
    const m = { id: 'u' + Math.random().toString(36).slice(2, 8), name: f.name.replace(/\.[^.]+$/, ''), kind, meta: `${mb} MB · from tablet`, size: mb, hue: 200, pages: kind === 'pdf' ? 8 : undefined, dur: kind === 'video' ? 60 : undefined, cachedOn: new Set() };
    if (kind === 'image') {
      m.url = URL.createObjectURL(f);
      const img = new Image();
      img.onload = () => {
        // A 2:1 photo is almost always an equirectangular 360 shot.
        if (Math.abs(img.width / img.height - 2) < .02) {
          m.kind = '360'; m.pano = m.id; Pano.add(m.id, img); delete m.url;
          toast(`${esc(m.name)} looks like a 360 photo`, { icon: '360' });
        }
        renderLib();
      };
      img.src = m.url;
    }
    MEDIA.unshift(m);
  });
  renderLib();
  toast(`${files.length} ${files.length === 1 ? 'file' : 'files'} added`, { icon: 'upload' });
}

/* ---------- send + controls ---------- */
const transferMs = m => clamp(500 + m.size * 16, 700, 3800);

function sendTo(i, m) {
  const s = rSlots()[i];
  if (!s.tv || !m) return;
  const before = { ...s };
  Object.assign(s, { m: m.id, page: 1, pos: 0, paused: false, black: false });
  if (m.cachedOn.has(s.tv)) { s.status = 'playing'; paintSlot('r', i, 'land'); }
  else { s.status = 'sending'; s.prog = 0; s.t0 = performance.now(); s.dur = transferMs(m); paintSlot('r', i); }
  toast(`<b>${esc(m.name)}</b> → Screen ${i + 1}`, { undo: () => { Object.assign(rSlots()[i], before); paintSlot('r', i); } });
  say(`${m.name} sent to screen ${i + 1}`);
  coachStep(1);
}

function control(i, what) {
  const s = rSlots()[i], m = media(s.m);
  if (what === 'pause') s.paused = !s.paused;
  if (what === 'prev') s.page = Math.max(1, s.page - 1);
  if (what === 'next') s.page = Math.min(m.pages, s.page + 1);
  if (what === 'black') s.black = !s.black;
  if (what === 'stop') {
    const before = { ...s };
    Object.assign(s, { m: null, status: 'ready', paused: false, black: false });
    toast(`Stopped Screen ${i + 1}`, { icon: 'stop', undo: () => { Object.assign(rSlots()[i], before); paintSlot('r', i); } });
  }
  paintSlot('r', i);
  coachStep(2);
}

function blackAll() {
  const live = rSlots().filter(s => s.tv);
  if (!live.length) return toast('Add a TV to a screen first', { icon: 'tv' });
  const to = !live.every(s => s.black);
  live.forEach(s => (s.black = to));
  rSlots().forEach((_, i) => paintSlot('r', i));
  toast(to ? 'All screens blacked out' : 'All screens showing again', { icon: to ? 'eye-off' : 'eye' });
}

function stopAll() {
  const snap = rSlots().map(s => ({ ...s }));
  if (!snap.some(s => s.m)) return toast('Nothing is playing', { icon: 'stop' });
  rSlots().forEach((s, i) => { if (s.m) Object.assign(s, { m: null, status: 'ready', paused: false, black: false }); paintSlot('r', i); });
  toast('Stopped all screens', { icon: 'stop', undo: () => { snap.forEach((v, i) => Object.assign(rSlots()[i], v)); rSlots().forEach((_, i) => paintSlot('r', i)); } });
}

/* ---------- tap-to-send ---------- */
function toggleSelect(m) {
  if (S.sel === m.id) return cancelSelect();
  if (!rSlots().some(s => s.tv)) return toast('Add a TV to a screen first', { icon: 'tv' });
  S.sel = m.id;
  $$('.tile').forEach(t => t.classList.toggle('sel', t.dataset.m === m.id));
  document.body.classList.add('targeting');
  const b = $('#sendBanner');
  b.innerHTML = `${ic('hand')}<span>Tap a screen to play <b>${esc(m.name)}</b></span><button data-act="cancelSel">Cancel</button>`;
  b.classList.add('show');
  b.querySelector('button').onclick = cancelSelect;
  say(`${m.name} selected. Choose a screen.`);
}
function cancelSelect() {
  S.sel = null;
  $$('.tile.sel').forEach(t => t.classList.remove('sel'));
  if (!drag) document.body.classList.remove('targeting');
  $('#sendBanner').classList.remove('show');
}

/* ---------- drag and drop ----------
 * Pointer events, so one path handles mouse, pen and touch. On touch the
 * tile must be held briefly before it lifts; otherwise a swipe through the
 * library would grab tiles instead of scrolling. */
let drag = null;

function onTileDown(e) {
  const t = e.target.closest('.tile');
  if (!t || e.button > 0) return;
  drag = { t, m: media(t.dataset.m), id: e.pointerId, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, active: false, touch: e.pointerType !== 'mouse', hot: null, timer: 0 };
  if (drag.touch) {
    t.classList.add('pressing');
    drag.timer = setTimeout(() => { if (drag && !drag.active) { startDrag(); navigator.vibrate?.(12); } }, 220);
  }
  window.addEventListener('pointermove', onDragMove);
  window.addEventListener('pointerup', onDragUp);
  window.addEventListener('pointercancel', cancelDrag);
}

function startDrag() {
  const d = drag;
  d.active = true;
  d.t.classList.remove('pressing');
  const r = d.t.getBoundingClientRect();
  d.w = r.width; d.h = r.height;
  const g = d.t.cloneNode(true);
  g.classList.add('drag-ghost');
  g.classList.remove('sel', 'lifted');
  g.style.width = r.width + 'px';
  document.body.appendChild(g);
  d.g = g;
  d.t.classList.add('lifted');
  cancelSelect();
  document.body.classList.add('targeting', 'dragging');
  moveGhost();
  g.animate([{ scale: '1' }, { scale: '1.06' }], { duration: 180, easing: 'ease-out', fill: 'forwards' });
  say(`Picked up ${d.m.name}`);
}

function moveGhost() {
  const d = drag;
  d.g.style.transform = `translate(${d.x - d.w / 2}px, ${d.y - d.h * .6}px) rotate(-2.5deg)`;
  const under = document.elementFromPoint(d.x, d.y);
  const slot = under?.closest('#roomStage .slot.has-tv') || null;
  if (slot !== d.hot) {
    d.hot?.classList.remove('hot');
    slot?.classList.add('hot');
    d.hot = slot;
  }
}

function onDragMove(e) {
  const d = drag;
  if (!d || e.pointerId !== d.id) return;
  d.x = e.clientX; d.y = e.clientY;
  const dist = Math.hypot(d.x - d.sx, d.y - d.sy);
  if (!d.active) {
    if (d.touch) { if (dist > 10) cancelDrag(); return; }
    if (dist < 6) return;
    startDrag();
  }
  moveGhost();
}

function onDragUp(e) {
  const d = drag;
  if (!d || e.pointerId !== d.id) return;
  if (!d.active) { const m = d.m; endDrag(); toggleSelect(m); return; }
  if (d.hot) {
    const i = +d.hot.dataset.i;
    const scr = d.hot.querySelector('.slot-screen').getBoundingClientRect();
    const g = d.g, m = d.m;
    g.getAnimations().forEach(a => a.cancel());
    g.animate([
      { transform: g.style.transform, opacity: 1 },
      { transform: `translate(${scr.left}px, ${scr.top}px) scale(${scr.width / d.w})`, opacity: .15 }
    ], { duration: 280, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' }).onfinish = () => g.remove();
    d.g = null;
    endDrag();
    sendTo(i, m);
  } else {
    flyBack();
  }
}

function flyBack() {
  const d = drag;
  if (!d) return;
  if (d.g) {
    const r = d.t.getBoundingClientRect(), g = d.g, t = d.t;
    g.getAnimations().forEach(a => a.cancel());
    g.animate([{ transform: g.style.transform }, { transform: `translate(${r.left}px, ${r.top}px)` }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' })
      .onfinish = () => { g.remove(); t.classList.remove('lifted'); };
    d.g = null;
  }
  endDrag(true);
}

function cancelDrag() { if (drag?.active) flyBack(); else endDrag(); }

function endDrag(keepLift) {
  const d = drag;
  if (!d) return;
  clearTimeout(d.timer);
  d.t.classList.remove('pressing');
  if (!keepLift) d.t.classList.remove('lifted');
  d.hot?.classList.remove('hot');
  d.g?.remove();
  document.body.classList.remove('dragging');
  if (!S.sel) document.body.classList.remove('targeting');
  window.removeEventListener('pointermove', onDragMove);
  window.removeEventListener('pointerup', onDragUp);
  window.removeEventListener('pointercancel', cancelDrag);
  drag = null;
}
// Once a touch drag is live, stop the page from scrolling under the finger.
document.addEventListener('touchmove', e => { if (drag?.active) e.preventDefault(); }, { passive: false });

/* ---------- coach marks ---------- */
function showCoach() {
  hideCoach(true);
  if (S.coach < 0 || S.screen !== 'room') return;
  const c = COACH[S.coach];
  const el = document.createElement('div');
  el.className = 'coach';
  el.id = 'coach';
  el.setAttribute('role', 'note');
  el.innerHTML = `${c.svg}<div class="coach-text"><b>${c.t}</b><p>${c.p}</p></div>
    <div class="coach-foot"><div class="coach-dots">${COACH.map((_, k) => `<i class="${k === S.coach ? 'on' : ''}"></i>`).join('')}</div>
    <div style="display:flex;gap:6px"><button class="btn sm ghost" data-cx="skip">Skip tips</button>${S.coach === COACH.length - 1 ? '<button class="btn sm primary" data-cx="skip">Got it</button>' : ''}</div></div>`;
  el.addEventListener('click', e => { if (e.target.closest('[data-cx]')) { S.coach = -1; localStorage.setItem('pt-coach', 'done'); hideCoach(); } });
  $('#roomStage')?.before(el);
}
function hideCoach(now) {
  const el = $('#coach');
  if (!el) return;
  if (now) return el.remove();
  el.classList.add('out');
  setTimeout(() => el.remove(), 260);
}
function coachStep(done) {
  if (S.coach !== done) return;
  S.coach++;
  if (S.coach >= COACH.length) { S.coach = -1; localStorage.setItem('pt-coach', 'done'); hideCoach(); return; }
  setTimeout(showCoach, 500);
}

/* ================= TV PICKER ================= */
let picker = null;

function openPicker(ctx, i) {
  cancelSelect();
  picker = { ctx, i, q: '', scanning: true };
  const root = $('#sheetRoot');
  root.innerHTML = `<div class="scrim" data-close></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheetT">
      <div class="grab"></div>
      <div class="sheet-head"><div><h2 id="sheetT">Choose a TV for Screen ${i + 1}</h2><p class="sub">Open MANVE on the TV. Its ID is shown in large letters.</p></div>
        <button class="icon-btn flat" data-close aria-label="Close">${ic('x')}</button></div>
      <div class="sheet-search"><label class="search big">${ic('search', 'sm')}<input id="tvq" placeholder="Type the ID on the TV, like 7KQ 482" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="TV ID"></label></div>
      <div class="sheet-body" id="sheetBody"></div>
      <div class="sheet-foot"><span class="sub">Not listed? Make sure the TV is on Office Wi-Fi with the app open.</span>
        <button class="btn ghost" data-rescan>${ic('rotate', 'sm')} Scan again</button>
        ${slotsOf(ctx)[i].tv ? `<button class="btn ghost danger" data-remove>Remove TV</button>` : ''}</div>
    </div>`;
  root.addEventListener('click', onSheetClick);
  $('#tvq').addEventListener('input', e => { picker.q = e.target.value; renderPickerList(); });
  $('#tvq').addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const hit = TVS.find(t => t.id === normId(picker.q));
    if (hit) pick(hit.id);
  });
  scan();
}

const slotsOf = ctx => (ctx === 'r' ? S.room.slots : S.v.slots);

function scan() {
  picker.scanning = true;
  renderPickerList();
  const ms = S.scanned ? 600 : 1300;
  S.scanned = true;
  setTimeout(() => { if (!picker) return; picker.scanning = false; renderPickerList(); }, ms);
}

function renderPickerList() {
  const body = $('#sheetBody');
  if (!body || !picker) return;
  if (picker.scanning) { body.innerHTML = `<div class="scan">${RADAR}<span>Looking for TVs on Office Wi-Fi…</span></div>`; return; }
  const slots = slotsOf(picker.ctx), cur = slots[picker.i].tv, q = normId(picker.q);
  const list = TVS.filter(t => !q || t.id.includes(q));
  if (!list.length) { body.innerHTML = `<div class="no-match">No TV with an ID like <b class="mono">${esc(picker.q)}</b>.<br>Check the letters on the TV, or scan again.</div>`; return; }
  body.innerHTML = `<ul class="tv-list">${list.map((t, k) => {
    const w = slots.findIndex(s => s.tv === t.id);
    const tag = t.id === cur ? `<span class="tag this">This screen</span>` : w >= 0 ? `<span class="tag used">On screen ${w + 1}</span>` : `<span class="tag free">Available</span>`;
    const bars = [1, 2, 3, 4].map(b => `<i class="${b <= t.sig ? 'on' : ''}" style="height:${b * 3 + 2}px"></i>`).join('');
    return `<li class="tv-row ${t.id === cur ? 'current' : ''}" style="--d:${k}">
      <button class="tv-pick" data-pick="${t.id}"><span class="tv-ico"><span class="mono">${t.id.slice(0, 3)}</span></span>
        <span class="tv-main"><b class="mono">${fmtId(t.id)}</b><small><span class="sig" title="Wi-Fi signal">${bars}</span>${esc(t.model)}${w >= 0 && t.id !== cur ? ' · tap to move here' : ''}</small></span>${tag}</button>
      <button class="btn sm ghost ident" data-ident="${t.id}">${ic('eye', 'sm')} Identify</button></li>`;
  }).join('')}</ul>`;
}

function onSheetClick(e) {
  const t = e.target;
  if (t.closest('[data-close]')) return closeSheet();
  if (t.closest('[data-rescan]')) return scan();
  if (t.closest('[data-remove]')) {
    const { ctx, i } = picker;
    slotsOf(ctx)[i] = emptySlot();
    closeSheet();
    paintSlot(ctx, i);
    return toast(`Screen ${i + 1} is empty again`, { icon: 'tv' });
  }
  const id = t.closest('[data-ident]');
  if (id) {
    const b = id;
    b.classList.add('on');
    b.innerHTML = `${ic('eye', 'sm')} On TV now`;
    toast(`TV <b class="mono">${fmtId(b.dataset.ident)}</b> is flashing its ID full screen`, { icon: 'tv', ms: 3000 });
    setTimeout(() => { if (b.isConnected) { b.classList.remove('on'); b.innerHTML = `${ic('eye', 'sm')} Identify`; } }, 3000);
    return;
  }
  const p = t.closest('[data-pick]');
  if (p) pick(p.dataset.pick);
}

function pick(id) {
  const { ctx, i } = picker;
  closeSheet();
  assign(ctx, i, id);
}

function assign(ctx, i, id, quiet) {
  const slots = slotsOf(ctx);
  if (!slots[i]) return;
  const from = slots.findIndex(s => s.tv === id);
  if (from === i) return;
  if (from >= 0) { slots[from] = emptySlot(); paintSlot(ctx, from); if (!quiet) toast(`Moved TV ${fmtId(id)} from Screen ${from + 1}`, { icon: 'swap' }); }
  Object.assign(slots[i], emptySlot(), { tv: id, status: 'connecting' });
  if (ctx === 'v') { S.v.shown[i] = { yaw: S.v.yaw + vOffset(i) - 40, pitch: 0 }; }
  paintSlot(ctx, i);
  setTimeout(() => {
    const s = slotsOf(ctx)[i];
    if (s.tv !== id) return;
    s.status = 'ready';
    paintSlot(ctx, i, 'connected');
    say(`TV ${fmtId(id)} connected to screen ${i + 1}`);
  }, 650 + Math.random() * 300);
  if (ctx === 'r') coachStep(0);
}

function closeSheet(instant) {
  const root = $('#sheetRoot');
  if (!root.children.length) return;
  root.removeEventListener('click', onSheetClick);
  picker = null;
  if (instant) { root.innerHTML = ''; return; }
  $('.scrim', root)?.classList.add('out');
  $('.sheet', root)?.classList.add('out');
  setTimeout(() => { if (!picker) root.innerHTML = ''; }, 280);
}

/* ================= 360 SETUP ================= */
function vOffset(i) {
  const v = S.v;
  if (!v.multi || v.style === 'mirror') return 0;
  return (i - (v.count - 1) / 2) * v.fov;
}
const maxFov = () => (S.v.multi && S.v.style === 'surround' ? Math.min(110, 360 / S.v.count) : 110);

function wedge(cx, cy, r, a1, a2) {
  const p = a => [cx + r * Math.sin(a * Math.PI / 180), cy - r * Math.cos(a * Math.PI / 180)];
  const [x1, y1] = p(a1), [x2, y2] = p(a2);
  return `M${cx} ${cy}L${x1.toFixed(1)} ${y1.toFixed(1)}A${r} ${r} 0 ${a2 - a1 > 180 ? 1 : 0} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}Z`;
}

function diagramSVG() {
  const v = S.v, n = v.multi ? v.count : 1, fov = Math.min(90, maxFov());
  // When surround TVs reach behind you, centre the viewer so the screens at
  // your back stay inside the drawing.
  const full = v.multi && v.style === 'surround' && n * fov > 200;
  const cx = 200, cy = full ? 150 : 190, H = full ? 300 : 240, wr = full ? 98 : 118, tr = full ? 122 : 140;
  let parts = '';
  if (v.multi && v.style === 'mirror') {
    parts += `<path class="wedge" d="${wedge(cx, cy, 120, -fov / 2, fov / 2)}" fill="var(--accent)" opacity=".18"/>`;
    for (let k = 0; k < n; k++) {
      const x = cx + (k - (n - 1) / 2) * 62;
      parts += `<rect x="${x - 26}" y="38" width="52" height="30" rx="4" fill="var(--screen)" stroke="${TVC[k]}" stroke-width="2"/><path d="M${x - 14} 48 l10 -6 l9 8 l9 -4" stroke="${TVC[k]}" fill="none" stroke-width="1.6"/>`;
    }
    parts += `<text x="${cx}" y="98" text-anchor="middle" font-size="12" fill="var(--text-2)">Every screen shows the same view</text>`;
  } else {
    for (let k = 0; k < n; k++) {
      const o = (k - (n - 1) / 2) * fov;
      parts += `<path class="wedge" d="${wedge(cx, cy, wr, o - fov / 2 + 1, o + fov / 2 - 1)}" fill="${TVC[k]}" opacity=".2" stroke="${TVC[k]}" stroke-opacity=".5"/>`;
      const a = o * Math.PI / 180, tx = cx + tr * Math.sin(a), ty = cy - tr * Math.cos(a);
      parts += `<g transform="translate(${tx.toFixed(1)} ${ty.toFixed(1)}) rotate(${o})"><rect x="-28" y="-9" width="56" height="16" rx="3" fill="var(--screen)" stroke="${TVC[k]}" stroke-width="2"/><text y="3" text-anchor="middle" font-size="10" font-weight="700" fill="${TVC[k]}">${k + 1}</text></g>`;
    }
  }
  return `<svg class="diagram" viewBox="0 0 400 ${H}" role="img" aria-label="Top-down view of where each screen looks">
    <circle cx="${cx}" cy="${cy}" r="${tr + 10}" fill="none" stroke="var(--line)" stroke-dasharray="3 5"/>${parts}
    <circle cx="${cx}" cy="${cy}" r="14" fill="var(--accent)"/>
    ${full ? '' : `<text x="${cx}" y="${cy + 32}" text-anchor="middle" font-size="12" fill="var(--text-2)">You, with the tablet</text>`}</svg>`;
}

function diagramCaption() {
  const v = S.v;
  if (!v.multi) return 'One TV shows exactly what the tablet shows.';
  if (v.style === 'mirror') return `All ${v.count} TVs show the same angle as the tablet.`;
  const span = Math.round(Math.min(360, v.count * Math.min(90, maxFov())));
  return `${v.count} TVs side by side, together covering ${span}° around the room.`;
}

const VSetup = {
  html() {
    const v = S.v;
    const picks = MEDIA.filter(m => m.kind === '360');
    return `
    <div class="page-head">
      <button class="icon-btn" data-go="home" aria-label="Back">${ic('back')}</button>
      <div><h1>New 360 view</h1><p class="sub">Pick a 360 photo and how many TVs should show it. You'll steer the view from the tablet.</p></div>
    </div>
    <div class="setup">
      <div class="setup-form">
        <div class="field"><span class="field-label">Photo</span>
          <div class="pano-picks">${picks.map(m => `<button class="pano-pick ${v.photo === m.id ? 'on' : ''}" data-photo="${m.id}"><img src="${panoThumb(m)}" alt=""><span>${esc(m.name)}</span></button>`).join('')}
            <label class="pano-pick"><span class="ph">${ic('upload', 'lg')}</span><span>Upload 360 photo</span><input type="file" id="vupl" accept="image/*"></label></div>
        </div>
        <div class="field"><span class="field-label">Screens</span>
          <div class="options">
            <button class="opt ${!v.multi ? 'on' : ''}" data-multi="0">${ic('tv', 'lg')}<b>One screen</b><small>The TV shows what the tablet shows</small></button>
            <button class="opt ${v.multi ? 'on' : ''}" data-multi="1">${ic('surround', 'lg')}<b>Several screens</b><small>Two to six TVs at once</small></button>
          </div>
        </div>
        <div id="multiBox">${VSetup.multiHTML()}</div>
        <div><button class="btn primary lg" data-act="start">Start 360 view ${ic('arrow', 'sm')}</button></div>
      </div>
      <div class="panel preview-card"><div id="diag">${diagramSVG()}</div><p class="pv-cap" id="diagCap">${diagramCaption()}</p></div>
    </div>`;
  },
  multiHTML() {
    const v = S.v;
    if (!v.multi) return '';
    return `<div class="setup-form" style="animation:rise .4s var(--ease)">
      <div class="field"><span class="field-label">How many</span>
        <div class="stepper"><button class="icon-btn" data-vstep="-1" aria-label="Fewer">${MINUS}</button><span class="val" id="vcnt">${v.count}</span><button class="icon-btn" data-vstep="1" aria-label="More">${ic('plus')}</button></div></div>
      <div class="field"><span class="field-label">What they show</span>
        <div class="options">
          <button class="opt ${v.style === 'surround' ? 'on' : ''}" data-style="surround">${ic('surround', 'lg')}<b>Surround</b><small>Each TV looks a different way, like windows around the room</small></button>
          <button class="opt ${v.style === 'mirror' ? 'on' : ''}" data-style="mirror">${ic('copy', 'lg')}<b>Same view</b><small>Every TV shows the tablet's angle</small></button>
        </div></div></div>`;
  },
  mount(sec) {
    const refresh = (multi) => {
      if (multi) $('#multiBox', sec).innerHTML = VSetup.multiHTML();
      $$('[data-multi]', sec).forEach(b => b.classList.toggle('on', (b.dataset.multi === '1') === S.v.multi));
      $$('[data-style]', sec).forEach(b => b.classList.toggle('on', b.dataset.style === S.v.style));
      $$('[data-photo]', sec).forEach(b => b.classList.toggle('on', b.dataset.photo === S.v.photo));
      const d = $('#diag', sec);
      d.innerHTML = diagramSVG();
      d.firstElementChild.animate([{ opacity: .4 }, { opacity: 1 }], { duration: 300 });
      $('#diagCap', sec).textContent = diagramCaption();
    };
    sec.addEventListener('click', e => {
      const b = e.target.closest('[data-photo],[data-multi],[data-style],[data-vstep],[data-act]');
      if (!b) return;
      const v = S.v;
      if (b.dataset.photo) { v.photo = b.dataset.photo; refresh(); }
      if (b.dataset.multi) { v.multi = b.dataset.multi === '1'; refresh(true); }
      if (b.dataset.style) { v.style = b.dataset.style; refresh(); }
      if (b.dataset.vstep) {
        v.count = clamp(v.count + +b.dataset.vstep, 2, 6);
        const c = $('#vcnt', sec); c.textContent = v.count; c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump');
        refresh();
      }
      if (b.dataset.act === 'start') {
        const n = v.multi ? v.count : 1;
        v.slots = Array.from({ length: n }, (_, i) => v.slots[i] || emptySlot());
        v.fov = Math.min(v.fov, maxFov());
        v.yaw = 0; v.pitch = 0;
        go('v360');
      }
    });
    $('#vupl', sec).addEventListener('change', e => {
      const f = e.target.files[0];
      if (!f) return;
      const img = new Image();
      img.onload = () => {
        const m = { id: 'u' + Math.random().toString(36).slice(2, 8), name: f.name.replace(/\.[^.]+$/, ''), kind: '360', meta: 'From tablet', size: Math.round(f.size / 1e6), cachedOn: new Set() };
        m.pano = m.id;
        Pano.add(m.id, img);
        MEDIA.unshift(m);
        S.v.photo = m.id;
        if (Math.abs(img.width / img.height - 2) > .05) toast('This photo isn\'t 2:1, so it may look stretched', { icon: '360' });
        go('vSetup');
      };
      img.src = URL.createObjectURL(f);
    });
  }
};

/* ================= 360 VIEW ================= */
const V360 = {
  html() {
    const v = S.v, m = media(v.photo);
    const pics = MEDIA.filter(x => x.kind === '360');
    return `
    <div class="room-bar">
      <button class="icon-btn" data-go="vSetup" aria-label="Back to 360 setup">${ic('back')}</button>
      <div class="room-title"><h1>${esc(m.name)}</h1><span class="chip live"><span class="pulse"></span>Live</span></div>
      <div class="spacer"></div>
      <div class="chips">${pics.map(p => `<button data-photo="${p.id}" class="${p.id === v.photo ? 'on' : ''}">${esc(p.name)}</button>`).join('')}</div>
    </div>
    <div class="v-main">
      <div style="min-width:0">
      <div class="viewport" id="vp" aria-label="360 view. Drag to look around." role="application">
        <canvas id="vpc"></canvas>
        <div class="hud tl">${ic('target', 'sm')} Facing <b id="hdg">N 0°</b></div>
        <div class="hud tr">Tablet view</div>
        <svg class="crosshair" viewBox="0 0 22 22" aria-hidden="true"><path d="M11 3v5M11 14v5M3 11h5M14 11h5" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></svg>
        <div class="vp-coach ${v.dragged ? 'gone' : ''}" id="vpCoach"><div>
          <svg width="120" height="56" viewBox="0 0 120 56" aria-hidden="true"><path d="M20 28h80" stroke="rgba(255,255,255,.35)" stroke-width="2" stroke-dasharray="3 5"/><path d="M14 28l8-6v12zM106 28l-8-6v12z" fill="rgba(255,255,255,.6)"/><g class="finger" style="animation-duration:2.4s"><circle cx="60" cy="28" r="14" fill="#fff" opacity=".2"/><circle cx="60" cy="28" r="8" fill="#fff"/></g></svg>
          Drag to look around</div></div>
      </div>
      <div class="v-tvs" id="vtvs">${v.slots.map((_, i) => `<div class="slot" data-i="${i}"></div>`).join('')}</div>
      </div>
      <aside class="v-side">
        <div class="panel"><h3>Where each TV looks</h3><svg class="compass" id="compass" viewBox="0 0 200 200" style="margin-top:10px"></svg></div>
        <div class="panel">
          <div class="ctl-row"><button class="icon-btn sm flat" data-zoom="1" aria-label="Zoom out">${ic('zoom-out', 'sm')}</button><input class="range" id="fov" type="range" min="40" max="${Math.round(maxFov())}" step="1" value="${Math.round(150 - v.fov)}" aria-label="Zoom" style="direction:ltr"><button class="icon-btn sm flat" data-zoom="-1" aria-label="Zoom in">${ic('zoom-in', 'sm')}</button></div>
          <div class="ctl-row"><span class="ctl-label">Auto spin<small>Slowly turns on its own</small></span><button class="switch ${v.auto ? 'on' : ''}" data-sw="auto" role="switch" aria-checked="${v.auto}" aria-label="Auto spin"></button></div>
          <div class="ctl-row"><span class="ctl-label">Freeze TVs<small>Line up a shot, then send it</small></span><button class="switch ${v.freeze ? 'on' : ''}" data-sw="freeze" role="switch" aria-checked="${v.freeze}" aria-label="Freeze TVs"></button></div>
          <div class="ctl-row"><button class="btn sm" data-reset style="width:100%">${ic('target', 'sm')} Reset view</button></div>
        </div>
      </aside>
    </div>`;
  },
  mount(sec) {
    const v = S.v;
    v.shown = v.slots.map((_, i) => v.shown[i] || { yaw: v.yaw + vOffset(i), pitch: v.pitch });
    v.slots.forEach((_, i) => paintSlot('v', i));
    const vp = $('#vp', sec), cv = $('#vpc', sec);
    const fovInput = $('#fov', sec);
    // Slider is "zoom": right = closer = smaller field of view.
    const setFov = f => { v.fov = clamp(f, 40, maxFov()); fovInput.value = Math.round(150 - v.fov); };
    fovInput.min = Math.round(150 - maxFov()); fovInput.max = 110;
    setFov(v.fov);
    fovInput.addEventListener('input', () => setFov(150 - +fovInput.value));

    const pts = new Map();
    let last = null, pinch = null;
    vp.addEventListener('pointerdown', e => {
      vp.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      v.vel = 0; v.velP = 0;
      vp.classList.add('grabbing');
      if (!v.dragged) { v.dragged = true; $('#vpCoach', sec)?.classList.add('gone'); }
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), fov: v.fov }; last = null; }
      else last = { x: e.clientX, y: e.clientY, t: performance.now() };
    });
    vp.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pinch && pts.size === 2) { const [a, b] = [...pts.values()]; setFov(pinch.fov * pinch.d / Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1]))); return; }
      if (!last) return;
      const k = v.fov / vp.clientWidth, now = performance.now(), dt = Math.max(8, now - last.t);
      const dx = e.clientX - last.x, dy = e.clientY - last.y;
      v.yaw -= dx * k;
      v.pitch = clamp(v.pitch + dy * k, -75, 75);
      v.vel = -dx * k / dt * 16; v.velP = dy * k / dt * 16;
      last = { x: e.clientX, y: e.clientY, t: now };
    });
    const up = e => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (!pts.size) { vp.classList.remove('grabbing'); last = null; }
      if (last && performance.now() - last.t > 80) { v.vel = 0; v.velP = 0; }
    };
    vp.addEventListener('pointerup', up);
    vp.addEventListener('pointercancel', up);
    vp.addEventListener('wheel', e => { e.preventDefault(); setFov(v.fov + e.deltaY * .05); }, { passive: false });

    sec.addEventListener('click', e => {
      const t = e.target;
      const add = t.closest('[data-add]');
      if (add) return openPicker('v', +add.dataset.add);
      const sw = t.closest('[data-sw]');
      if (sw) {
        const k = sw.dataset.sw;
        v[k] = !v[k];
        sw.classList.toggle('on', v[k]);
        sw.setAttribute('aria-checked', v[k]);
        if (k === 'freeze') {
          v.frozen = v.shown.map(s => ({ ...s }));
          v.slots.forEach((_, i) => paintSlot('v', i));
          toast(v.freeze ? 'TVs frozen. Move freely, then unfreeze to send this view.' : 'TVs following the tablet again', { icon: v.freeze ? 'snow' : 'check' });
        }
        return;
      }
      if (t.closest('[data-reset]')) { v.vel = v.velP = 0; v.yaw = 0; v.pitch = 0; return; }
      const z = t.closest('[data-zoom]');
      if (z) return setFov(v.fov + +z.dataset.zoom * 10);
      const ph = t.closest('[data-photo]');
      if (ph) {
        v.photo = ph.dataset.photo;
        $$('.chips button', sec).forEach(b => b.classList.toggle('on', b === ph));
        $('h1', sec).textContent = media(v.photo).name;
        renderCrumbs();
        toast(`Showing ${esc(media(v.photo).name)} on every TV`, { icon: '360' });
      }
    });

    const ro = new ResizeObserver(() => sizeCanvas(cv));
    ro.observe(vp);
    sizeCanvas(cv);
    return () => ro.disconnect();
  }
};

const DPR = () => Math.min(window.devicePixelRatio || 1, 1.75);
function sizeCanvas(c) {
  if (!c) return;
  const w = Math.round(c.clientWidth * DPR()), h = Math.round(c.clientHeight * DPR());
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; c._stale = true; }
}
function sizeVCanvases() { $$('#vtvs canvas').forEach(c => { sizeCanvas(c); c._stale = true; }); }

function drawCompass() {
  const svg = $('#compass');
  if (!svg) return;
  const v = S.v, cx = 100, cy = 100;
  let s = `<circle cx="${cx}" cy="${cy}" r="92" fill="var(--panel-2)" stroke="var(--line-2)"/>`;
  for (let a = 0; a < 360; a += 30) {
    const r1 = a % 90 ? 86 : 82, x = Math.sin(a * Math.PI / 180), y = -Math.cos(a * Math.PI / 180);
    s += `<line x1="${cx + x * r1}" y1="${cy + y * r1}" x2="${cx + x * 91}" y2="${cy + y * 91}" stroke="var(--line-2)" stroke-width="1.5"/>`;
  }
  v.slots.forEach((sl, i) => {
    if (!sl.tv || sl.status === 'connecting') return;
    const y = v.shown[i]?.yaw ?? 0;
    s += `<path d="${wedge(cx, cy, 70, y - v.fov / 2, y + v.fov / 2)}" fill="${TVC[i % TVC.length]}" fill-opacity=".22" stroke="${TVC[i % TVC.length]}" stroke-opacity=".7" stroke-width="1.2"/>`;
  });
  s += `<path d="${wedge(cx, cy, 74, v.yaw - v.fov / 2, v.yaw + v.fov / 2)}" fill="none" stroke="var(--text)" stroke-width="1.6" stroke-dasharray="4 3"/>`;
  s += [['N', 0], ['E', 90], ['S', 180], ['W', 270]].map(([t, a]) => `<text class="${t === 'N' ? 'n' : ''}" x="${cx + 76 * Math.sin(a * Math.PI / 180) * 1.0}" y="${cy - 76 * Math.cos(a * Math.PI / 180)}">${t}</text>`).join('');
  s += `<circle cx="${cx}" cy="${cy}" r="6" fill="var(--accent)"/>`;
  svg.innerHTML = s;
}

/* ---------- frame loop ---------- */
let lastT = performance.now(), compassT = 0;
function frame(now) {
  const dt = Math.min(64, now - lastT);
  lastT = now;

  if (S.screen === 'room') {
    // Holding a tile near the top or bottom edge scrolls the page, so a
    // screen that's off view (tall circle layouts) can still be reached.
    if (drag?.active) {
      const edge = 80, y = drag.y, h = window.innerHeight;
      const v = y < edge + 64 ? -(edge + 64 - y) : y > h - edge ? y - (h - edge) : 0;
      if (v) { window.scrollBy(0, v * .25 * dt / 16); moveGhost(); }
    }
    rSlots().forEach((s, i) => {
      if (s.status === 'sending') {
        s.prog = Math.min(1, (now - s.t0) / s.dur);
        const el = $(`#roomStage .slot[data-i="${i}"]`);
        const fg = el?.querySelector('.fg'), pct = el?.querySelector('.pct');
        if (fg) fg.setAttribute('stroke-dashoffset', 113.1 * (1 - s.prog));
        if (pct) pct.textContent = `Sending ${Math.round(s.prog * 100)}%`;
        if (s.prog >= 1) { media(s.m).cachedOn.add(s.tv); s.status = 'playing'; paintSlot('r', i, 'land'); }
      } else if (s.status === 'playing' && s.m && !s.paused) {
        const m = media(s.m);
        if (m?.kind === 'video') {
          s.pos = (s.pos + dt / 1000) % m.dur;
          const bar = $(`[data-vbar="${i}"]`);
          if (bar) bar.style.width = (s.pos / m.dur * 100) + '%';
        }
      }
    });
  }

  if (S.screen === 'v360') {
    const v = S.v, f = dt / 16.67;
    if (v.auto && !document.querySelector('#vp.grabbing')) v.yaw += .08 * f;
    if (Math.abs(v.vel) > .005 || Math.abs(v.velP) > .005) {
      v.yaw += v.vel * f; v.pitch = clamp(v.pitch + v.velP * f, -75, 75);
      const decay = Math.pow(.93, f); v.vel *= decay; v.velP *= decay;
    }
    const cv = $('#vpc');
    if (cv) Pano.render(cv, media(v.photo).pano, v.yaw, v.pitch, v.fov);
    const h = $('#hdg');
    if (h) { const n = norm360(v.yaw); h.textContent = `${DIRS[Math.round(n / 45) % 8]} ${Math.round(n)}°`; }

    // Each TV eases toward its target, as the real TV will, so a hiccup in
    // Wi-Fi shows up as a slightly softer move instead of a jump.
    const k = 1 - Math.exp(-dt / 55);
    v.slots.forEach((s, i) => {
      if (!s.tv || s.status === 'connecting') return;
      const tgt = v.freeze ? v.frozen[i] || v.shown[i] : { yaw: v.yaw + vOffset(i), pitch: v.pitch };
      const sh = v.shown[i] || (v.shown[i] = { ...tgt });
      const dy = angDiff(sh.yaw, tgt.yaw), dp = tgt.pitch - sh.pitch;
      const moving = Math.abs(dy) > .01 || Math.abs(dp) > .01;
      sh.yaw += dy * k; sh.pitch += dp * k;
      const c = $(`#vtvs canvas[data-vc="${i}"]`);
      if (c && (moving || c._stale || c._fov !== v.fov || c._photo !== v.photo)) {
        Pano.render(c, media(v.photo).pano, sh.yaw, sh.pitch, v.fov);
        c._stale = false; c._fov = v.fov; c._photo = v.photo;
      }
    });
    if (now - compassT > 33) { compassT = now; drawCompass(); }
  }
  requestAnimationFrame(frame);
}

/* ---------- inside the Android app ---------- */
// MainActivity calls this on the hardware back button. true = handled here.
window.appBack = () => {
  if (drag) { cancelDrag(); return true; }
  if ($('#sheetRoot').children.length) { closeSheet(); return true; }
  if (S.sel) { cancelSelect(); return true; }
  const up = { roomSetup: 'home', vSetup: 'home', room: 'roomSetup', v360: 'vSetup' }[S.screen];
  if (up) { go(up); return true; }
  return false;
};
// The app is already full screen, and a WebView can't honour the button.
if (navigator.userAgent.includes('ManveDemo360App')) $('#fsBtn').remove();

/* ---------- launch splash ---------- */
function playSplash() {
  const sp = $('#splash');
  if (!sp) return;
  const done = () => sp.parentNode && sp.parentNode.removeChild(sp);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return done();
  const arc = $('.arc', sp), deg = $('#splashDeg'), logo = $('#splashLogo');
  const ease = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const t0 = performance.now() + 150, SWEEP = 1100;

  // In the Android app, the system splash has just shown this same logo at
  // the same size, dead centre. Start there instead of popping in, then glide
  // up to make room for the name, so the hand-off reads as one motion.
  if (navigator.userAgent.includes('ManveDemo360App')) {
    const mark = $('.splash-mark', sp), r = mark.getBoundingClientRect();
    const off = innerHeight / 2 - (r.top + r.height / 2);
    logo.style.animation = 'none';
    mark.animate([{ transform: `translateY(${off}px)` }, { transform: 'none' }],
      { duration: 650, delay: 250, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'backwards' });
  }

  // The ring and the counter are one motion: the arc's length in degrees is
  // the number shown, so the sweep reads as "360°".
  const tick = now => {
    const p = clamp((now - t0) / SWEEP, 0, 1), d = ease(p) * 360;
    arc.style.strokeDashoffset = 360 - d;
    deg.textContent = Math.round(d);
    if (p < 1) return requestAnimationFrame(tick);
    logo.classList.add('done');
    setTimeout(leave, 380);
  };
  requestAnimationFrame(tick);

  // The splash logo flies into the top-bar logo's spot while everything else
  // fades, so the app appears to grow out of the splash.
  function leave() {
    const to = $('.topbar .brand-mark').getBoundingClientRect(), from = logo.getBoundingClientRect();
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    $$('.splash-ring, .splash-name, .splash-sub', sp).forEach(el => el.classList.add('splash-leave'));
    sp.classList.add('splash-bg-out');
    logo.animate([{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(${to.width / from.width})` }],
      { duration: 520, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'forwards' }).onfinish = done;
  }
}

/* ---------- boot ---------- */
const SCREENS = { home: Home, roomSetup: RoomSetup, room: Room, vSetup: VSetup, v360: V360 };
setTheme(S.theme);
// A reload should open on the home screen, not wherever it was scrolled.
history.scrollRestoration = 'manual';
playSplash();
$('#netCount').textContent = `${TVS.length} TVs`;
go('home');
requestAnimationFrame(frame);
