/* ============================================================
   STUCK WITH YOU — a tiny pixel-art love story
   Everything is drawn procedurally on ONE low-resolution canvas
   that the browser scales up with crisp nearest-neighbour pixels,
   so every element shares the same pixel density.
   ============================================================ */
(() => {
'use strict';

/* ---------------- things you may want to edit ---------------- */
const CONFIG = {
  moonMessages: [
    "Out of every star in the sky, I'd still pick you.",
    "Stuck with you? Honestly, my favourite place to be.",
    "The moon is the sky's night-light. You're mine.",
    "Wherever you are is home, even up here.",
    "I'd wait a thousand nights just to sit next to you again."
  ]
};

/* ---------------- tiny utilities ---------------- */
const $ = s => document.querySelector(s);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[(Math.random() * a.length) | 0];
const TAU = Math.PI * 2;
const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// 4x4 ordered-dither matrix -> that classic retro gradient look
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16);
const bayer = (x, y) => BAYER[((y & 3) << 2) | (x & 3)];

// value noise / fbm for the moon surface and sky mist
function hash2(x, y, s) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, s, oct = 4) { let a = 0, amp = 0.5, f = 1; for (let i = 0; i < oct; i++) { a += amp * vnoise(x * f, y * f, s + i); f *= 2; amp *= 0.5; } return a; }

/* ---------------- pixel drawing helpers (integer grid) ---------------- */
function rect(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); }
function ell(g, cx, cy, rx, ry, c) {
  g.fillStyle = c;
  for (let y = Math.floor(cy - ry); y < Math.ceil(cy + ry); y++) {
    const dy = (y + 0.5 - cy) / ry, k = 1 - dy * dy; if (k <= 0) continue;
    const hw = rx * Math.sqrt(k), x0 = Math.round(cx - hw), x1 = Math.round(cx + hw);
    if (x1 > x0) g.fillRect(x0, y, x1 - x0, 1);
  }
}
function tri(g, ax, ay, bx, by, cx, cy, c) {
  g.fillStyle = c;
  const E = [[ax, ay, bx, by], [bx, by, cx, cy], [cx, cy, ax, ay]];
  const top = Math.floor(Math.min(ay, by, cy)), bot = Math.ceil(Math.max(ay, by, cy));
  for (let y = top; y < bot; y++) {
    const sy = y + 0.5; let lo = 1e9, hi = -1e9;
    for (const [x1, y1, x2, y2] of E) {
      if ((sy >= y1 && sy < y2) || (sy >= y2 && sy < y1)) {
        const x = x1 + (sy - y1) * (x2 - x1) / (y2 - y1); if (x < lo) lo = x; if (x > hi) hi = x;
      }
    }
    if (hi < lo) continue;
    const a = Math.round(lo), b = Math.max(a + 1, Math.round(hi)); g.fillRect(a, y, b - a, 1);
  }
}
function line(g, x0, y0, x1, y1, c) {
  g.fillStyle = c; x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) { g.fillRect(x0, y0, 1, 1); if (x0 === x1 && y0 === y1) break; const e2 = 2 * err; if (e2 >= dy) { err += dy; x0 += sx; } if (e2 <= dx) { err += dx; y0 += sy; } }
}
function sprite(rows, map) {
  const c = mk(rows[0].length, rows.length), g = c.getContext('2d');
  rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) { const col = map[r[x]]; if (col) { g.fillStyle = col; g.fillRect(x, y, 1, 1); } } });
  return c;
}
const CS = 1.4;                                   // cat scale (geometry is scaled BEFORE rasterising, so pixels stay uniform)
const sc = v => Math.round(v * CS);
const R_ = (g, x, y, w, h, c) => rect(g, sc(x), sc(y), Math.max(1, sc(w)), Math.max(1, sc(h)), c);
const E_ = (g, cx, cy, rx, ry, c, dx = 0, dy = 0) => ell(g, cx * CS + dx, cy * CS + dy, rx * CS, ry * CS, c);
const T_ = (g, ax, ay, bx, by, cx, cy, c, dx = 0, dy = 0) => tri(g, ax * CS + dx, ay * CS + dy, bx * CS + dx, by * CS + dy, cx * CS + dx, cy * CS + dy, c);
const L_ = (g, x0, y0, x1, y1, c) => line(g, x0 * CS, y0 * CS, x1 * CS, y1 * CS, c);
const OUT8 = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];

/* ---------------- canvas + global state ---------------- */
const canvas = $('#scene');
const ctx = canvas.getContext('2d', { alpha: false });
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

let W = 0, H = 0, PX = 4;                       // logical size + pixel scale
let AX = 10, AY = 5;                            // parallax amplitude (logical px)
let sky, moonSpr, moonBright, moonGlow, moonR = 0, moonTop = 0, moonG = 0, moonPad = 5;
let moonDraw = { x: 0, y: 0 };
let moonBoost = 0;
let far = [], mid = [], bigStars = [], glitter = [];
let titleRects = [], titleLetters = 0, titleBox = { x: 0, y: 0, w: 0, h: 0 };
const mouse = { nx: 0, ny: 0, lx: -999, ly: -999, last: -1e9 };
const par = { x: 0, y: 0 };
const parts = [];                                // hearts, sparks, bursts
const shoots = [];
let wishes = 0;

/* ============================================================
   SIZE / LAYOUT
   ============================================================ */
function computeSize() {
  const vw = innerWidth, vh = innerHeight;
  PX = Math.max(2, Math.round(Math.min(vw / 220, vh / 190)));
  W = Math.ceil(vw / PX); H = Math.ceil(vh / PX);
  canvas.width = W; canvas.height = H;
  canvas.style.width = W * PX + 'px'; canvas.style.height = H * PX + 'px';
  document.documentElement.style.setProperty('--scan', Math.max(3, PX) + 'px');
  AX = W * 0.03; AY = H * 0.02;
  moonR = Math.round(Math.max(W * 0.58, H * 0.42));
  moonTop = Math.round(H * 0.33);
}

/* ============================================================
   SKY — dithered midnight gradient with faint lavender mist
   ============================================================ */
function buildSky() {
  sky = mk(W, H); const g = sky.getContext('2d');
  const img = g.createImageData(W, H), d = img.data;
  const pal = ['#03030b', '#060816', '#0a0e2a', '#10143e', '#181956', '#262072', '#34288a'].map(hex);
  const mcx = W / 2, mcy = moonTop + moonR;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = (y / H) * 0.40;
    const dist = Math.hypot(x - mcx, y - mcy);
    v += clamp(1 - (dist - moonR) / (moonR * 0.5), 0, 1) * 0.5;
    v += (fbm(x * 0.03, y * 0.03, 5, 3) - 0.44) * 0.34;
    v = clamp(v, 0, 0.999) * (pal.length - 1);
    let i = Math.floor(v); if (v - i > bayer(x, y)) i++; i = Math.min(i, pal.length - 1);
    const o = (y * W + x) * 4, c = pal[i];
    d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}

/* ============================================================
   MOON — procedural pixel-art: noise albedo, maria, craters, rays,
   ordered dithering and a thin lavender rim
   ============================================================ */
function buildMoon() {
  const R = moonR, pad = moonPad, D = 2 * (R + pad) + 1, c = R + pad;
  const val = new Float32Array(D * D), maria = new Float32Array(D * D);
  const inMoon = (x, y) => (x - c) * (x - c) + (y - c) * (y - c) <= R * R;

  for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) {
    const dx = x - c, dy = y - c, d = Math.hypot(dx, dy); if (d > R) continue;
    const i = y * D + x;
    const n1 = fbm(x * 0.016, y * 0.016, 11, 4), n2 = fbm(x * 0.07, y * 0.07, 23, 3);
    const m = smooth(0.5, 0.63, n1);
    maria[i] = m;
    let v = 0.66 + (n2 - 0.44) * 0.4 - m * 0.17;
    v += (-(dx + dy) / R) * 0.035;             // light from the upper left
    v -= Math.pow(d / R, 5) * 0.15;            // limb darkening
    val[i] = v;
  }

  const rng = mulberry32(42), craters = [];
  for (let i = 0; i < 12; i++) { const a = rng() * TAU, rr = Math.sqrt(rng()) * R * 0.92; craters.push({ x: c + Math.cos(a) * rr, y: c + Math.sin(a) * rr, r: R * (0.035 + rng() * 0.06), depth: 1 }); }
  for (let i = 0; i < 80; i++) { const a = rng() * TAU, rr = Math.sqrt(rng()) * R * 0.95; craters.push({ x: c + Math.cos(a) * rr, y: c + Math.sin(a) * rr, r: Math.max(1.7, R * (0.008 + rng() * 0.017)), depth: 0.7 }); }
  const rayCraters = [
    { x: c - 0.30 * R, y: c - 0.62 * R, r: Math.max(3, R * 0.05), ray: R * 0.22 },
    { x: c + 0.52 * R, y: c - 0.60 * R, r: Math.max(2.5, R * 0.035), ray: R * 0.15 },
    { x: c - 0.55 * R, y: c - 0.12 * R, r: Math.max(2.5, R * 0.03), ray: R * 0.12 }
  ];
  rayCraters.forEach(r => { r.depth = 1; });
  craters.push(...rayCraters);

  for (const cr of craters) {
    const ext = cr.r * 1.3;
    for (let y = Math.max(0, Math.floor(cr.y - ext)); y <= Math.min(D - 1, Math.ceil(cr.y + ext)); y++)
      for (let x = Math.max(0, Math.floor(cr.x - ext)); x <= Math.min(D - 1, Math.ceil(cr.x + ext)); x++) {
        if (!inMoon(x, y)) continue;
        const nx = (x - cr.x) / cr.r, ny = (y - cr.y) / cr.r, d = Math.hypot(nx, ny), i = y * D + x;
        if (d > 1.3) continue;
        if (d < 0.82) { val[i] -= 0.1 * cr.depth; val[i] += (nx + ny) * 0.07; }
        else if (d < 1.06) val[i] += -(nx + ny) * 0.09 + 0.03;
        else val[i] += 0.02 * (1.3 - d) / 0.24;
      }
  }
  for (const rc of rayCraters) {
    const ext = rc.ray;
    for (let y = Math.max(0, Math.floor(rc.y - ext)); y <= Math.min(D - 1, Math.ceil(rc.y + ext)); y++)
      for (let x = Math.max(0, Math.floor(rc.x - ext)); x <= Math.min(D - 1, Math.ceil(rc.x + ext)); x++) {
        if (!inMoon(x, y)) continue;
        const rd = Math.hypot(x - rc.x, y - rc.y); if (rd > ext) continue;
        const ang = Math.atan2(y - rc.y, x - rc.x), rays = vnoise(ang * 5 + 3, 0.5, 77);
        const k = Math.pow(1 - rd / ext, 1.3);
        val[y * D + x] += k * (0.05 + rays * 0.24) + (rd < rc.r ? 0.2 : 0);
      }
  }

  const warm = ['#5f4d63', '#7f6a78', '#a18a89', '#bca29a', '#d2b8ae', '#e5cfc4', '#f4e3d8'].map(hex);
  const cool = ['#47446a', '#605b84', '#7b7597', '#968da8', '#ada2b5', '#c4b6c0', '#d8cacb'].map(hex);
  const rimLight = hex('#e2d6ff'), rimDark = hex('#2b2252');

  const mk2 = () => { const cv = mk(D, D); const g = cv.getContext('2d'); return { cv, g, img: g.createImageData(D, D) }; };
  const A = mk2(), B = mk2();
  for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) {
    const dx = x - c, dy = y - c, d = Math.hypot(dx, dy), o = (y * D + x) * 4;
    let col = null;
    if (d <= R) {
      const i = y * D + x;
      const useCool = maria[i] > 0.5 + (bayer(x, y) - 0.5) * 0.35;
      const ramp = useCool ? cool : warm;
      const f = clamp(val[i], 0, 1) * (ramp.length - 1);
      let k = Math.floor(f); if (f - k > 0.12 + 0.76 * bayer(x + 1, y)) k++;
      col = ramp[Math.min(k, ramp.length - 1)];
    } else if (d <= R + 1.2) col = rimLight;
    else if (d <= R + 3.4) col = rimDark;
    if (!col) continue;
    A.img.data.set([col[0], col[1], col[2], 255], o);
    const mix = d <= R ? 0.34 : 0.0;
    B.img.data.set([col[0] + (255 - col[0]) * mix, col[1] + (240 - col[1]) * mix, col[2] + (250 - col[2]) * mix, d <= R + 1.2 ? 255 : 0], o);
  }
  A.g.putImageData(A.img, 0, 0); B.g.putImageData(B.img, 0, 0);
  moonSpr = A.cv; moonBright = B.cv;

  // dithered lavender glow ring around the moon
  moonG = Math.round(Math.max(16, R * 0.16));
  const GD = 2 * (R + pad + moonG) + 1, gc = R + pad + moonG, gl = mk(GD, GD), gg = gl.getContext('2d');
  const gi = gg.createImageData(GD, GD);
  for (let y = 0; y < GD; y++) for (let x = 0; x < GD; x++) {
    const d = Math.hypot(x - gc, y - gc); if (d <= R + 3.4 || d > R + 3.4 + moonG) continue;
    const t = (d - R - 3.4) / moonG, a = Math.pow(1 - t, 2.2);
    const f = a * 6; let lv = Math.floor(f); if (f - lv > bayer(x, y)) lv++;
    if (lv <= 0) continue;
    gi.data.set([190, 170, 255, Math.round(lv / 6 * 0.62 * 255)], (y * GD + x) * 4);
  }
  gg.putImageData(gi, 0, 0); moonGlow = gl;
}

/* ============================================================
   STARS
   ============================================================ */
const STAR_LEVELS = ['#2b2e62', '#575ca8', '#a7aaf0', '#ffffff'];
const BIG = sprite([
  '....#....', '....#....', '...###...', '#########', '.#######.', '..#####..', '..#####..', '.##l.l##.', '.#l...l#.'
], { '#': '#ffffff', l: '#d9ccff' });
const BIG_DIM = sprite([
  '....#....', '....#....', '...###...', '#########', '.#######.', '..#####..', '..#####..', '.##l.l##.', '.#l...l#.'
], { '#': '#e4daff', l: '#b6a6f0' });
const SMALL = sprite(['..#..', '.###.', '#####', '.#l#.', '.l.l.'], { '#': '#ffffff', l: '#d9ccff' });

function buildStars() {
  const rng = mulberry32(1234);
  far = []; const n = Math.round(W * H / 105);
  for (let i = 0; i < n; i++) {
    const r = rng(), b = r < 0.35 ? 0 : r < 0.7 ? 1 : r < 0.92 ? 2 : 3;
    far.push({ x: Math.floor(rng() * (W + 40) - 20), y: Math.floor(rng() * (H + 20) - 10), b, tw: rng() < 0.4, ph: rng() * TAU, sp: 0.6 + rng() * 1.6 });
  }
  mid = []; const m = Math.round(W * H / 1800);
  for (let i = 0; i < m; i++) mid.push({ x: Math.floor(rng() * (W + 30) - 15), y: Math.floor(rng() * H * 0.78), ph: rng() * TAU, sp: 0.5 + rng() * 1.3, col: pick(['#ffffff', '#d9ccff', '#ffd0e6']) });
  const portrait = W / H < 0.8;
  const set = portrait
    ? [[0.12, 0.075, 'big'], [0.88, 0.105, 'big'], [0.08, 0.28, 'big'], [0.9, 0.27, 'small'], [0.86, 0.5, 'big'], [0.16, 0.52, 'small']]
    : [[0.24, 0.20, 'big'], [0.79, 0.21, 'big'], [0.09, 0.43, 'big'], [0.325, 0.44, 'small'], [0.14, 0.745, 'small'], [0.886, 0.70, 'big'], [0.917, 0.25, 'small']];
  bigStars = set.map(([nx, ny, k]) => ({ x: Math.round(W * nx), y: Math.round(H * ny), k, ph: rng() * TAU }));
  glitter = [];
  for (let i = 0; i < Math.round(W * H / 1500); i++) glitter.push({ x: rng() * W, y: rng() * H, vy: 2 + rng() * 6, ph: rng() * TAU, c: pick(['#ffd6ea', '#e5d9ff', '#ffffff', '#bfe8ff']) });
}

/* ============================================================
   TITLE — hand-made 5x7 pixel font, drawn on the canvas so it
   has exactly the same pixel density as everything else
   ============================================================ */
const FONT = {
  S: ['.###.', '#...#', '#....', '.###.', '....#', '#...#', '.###.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  I: ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..']
};
function layoutTitle() {
  const text = CONFIG.heading, portrait = W / H < 0.8;
  let units = 0; for (const ch of text) units += (ch === ' ' ? 3 : 6); units -= 1;
  const want = (portrait ? 0.7 : 0.3) * innerWidth;
  const s = clamp(Math.round(want / (units * PX)), 1, 3);
  const ox = Math.round((W - units * s) / 2), oy = Math.round(H * (portrait ? 0.15 : 0.18) - 3.5 * s);
  titleRects = []; titleLetters = 0; let cx = 0;
  for (const ch of text) {
    if (ch === ' ') { cx += 3; continue; }
    const rows = FONT[ch];
    for (let r = 0; r < 7; r++) for (let q = 0; q < 5; q++) if (rows[r][q] === '#') titleRects.push({ x: ox + (cx + q) * s, y: oy + r * s, w: s, h: s, row: r, i: titleLetters });
    cx += 6; titleLetters++;
  }
  titleBox = { x: ox, y: oy, w: units * s, h: 7 * s, s };
}
function drawTitle(t) {
  const s = titleBox.s, bob = Math.round(Math.sin(t * 1.1) * 0.6 * Math.min(s, 2));
  const glow = 0.13 + 0.08 * Math.sin(t * 1.8);
  const wave = (t % 8) * 9 - 3;
  ctx.fillStyle = '#b9a7ff';
  ctx.globalAlpha = glow * 0.35;
  for (const r of titleRects) ctx.fillRect(r.x - s * 2, r.y - s * 2 + bob, r.w + s * 4, r.h + s * 4);
  ctx.globalAlpha = glow * 0.8;
  for (const r of titleRects) ctx.fillRect(r.x - s, r.y - s + bob, r.w + s * 2, r.h + s * 2);
  ctx.globalAlpha = 0.9; ctx.fillStyle = '#9b6fd0';
  for (const r of titleRects) ctx.fillRect(r.x + s, r.y + s + bob + (Math.abs(r.i - wave) < 1.2 ? -s : 0), r.w, r.h);
  ctx.globalAlpha = 1;
  for (const r of titleRects) {
    ctx.fillStyle = r.row < 4 ? '#ffffff' : '#e7dcff';
    ctx.fillRect(r.x, r.y + bob + (Math.abs(r.i - wave) < 1.2 ? -s : 0), r.w, r.h);
  }
}

/* ============================================================
   PARTICLES — hearts, sparks, sparkle bursts
   ============================================================ */
const HEART_L = sprite(['.##.##.', '#h#####', '#######', '.#####.', '..#d#..', '...d...'], { '#': '#ff8fba', h: '#ffd3e6', d: '#d85c8c' });
const HEART_S = sprite(['.h.#.', '#####', '.###.', '..d..'], { '#': '#ff9ec7', h: '#ffd3e6', d: '#d85c8c' });
function heart(x, y, small) { parts.push({ k: 'h', x, y, vx: rand(-5, 5), vy: -rand(10, 20), life: 0, max: rand(1.7, 2.5), s: !!small, ph: rand(0, TAU) }); }
function spark(x, y, vx, vy, col, max = 0.7) { parts.push({ k: 's', x, y, vx, vy, life: 0, max, col }); }
function burst(x, y, col = '#ffffff', max = 0.7) { parts.push({ k: 'b', x, y, life: 0, max, col }); }
function sparkleRing(x, y, n = 12, speed = 24) {
  for (let i = 0; i < n; i++) { const a = i / n * TAU + rand(-0.2, 0.2), v = speed * rand(0.5, 1.2); spark(x, y, Math.cos(a) * v, Math.sin(a) * v, pick(['#ffffff', '#ffd6ea', '#d9ccff', '#bfe8ff']), rand(0.5, 0.9)); }
}
function updateParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.life += dt; if (p.life >= p.max) { parts.splice(i, 1); continue; }
    if (p.k === 'h') { p.x += (p.vx + Math.sin(p.life * 4 + p.ph) * 6) * dt; p.y += p.vy * dt; }
    else if (p.k === 's') { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; p.vy *= 0.96; p.vy += 12 * dt; }
  }
}
function drawParts() {
  for (const p of parts) {
    const a = clamp((p.max - p.life) / (p.max * 0.35), 0, 1); ctx.globalAlpha = a;
    const x = Math.round(p.x), y = Math.round(p.y);
    if (p.k === 'h') { const s = p.s ? HEART_S : HEART_L; ctx.drawImage(s, x - (s.width >> 1), y - (s.height >> 1)); }
    else if (p.k === 's') {
      ctx.fillStyle = p.col;
      if (p.life < p.max * 0.5) { ctx.fillRect(x - 1, y, 3, 1); ctx.fillRect(x, y - 1, 1, 3); } else ctx.fillRect(x, y, 1, 1);
    } else {
      const r = 1 + Math.floor(p.life / p.max * 5), q = Math.round(r * 0.7); ctx.fillStyle = p.col;
      ctx.fillRect(x - r, y, 1, 1); ctx.fillRect(x + r, y, 1, 1); ctx.fillRect(x, y - r, 1, 1); ctx.fillRect(x, y + r, 1, 1);
      ctx.fillRect(x - q, y - q, 1, 1); ctx.fillRect(x + q, y - q, 1, 1); ctx.fillRect(x - q, y + q, 1, 1); ctx.fillRect(x + q, y + q, 1, 1);
      if (p.life < p.max * 0.6) ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.globalAlpha = 1;
}

/* ---------------- shooting stars ---------------- */
let shootT = 1.6;
function spawnShoot() {
  const ang = rand(0.4, 0.62), speed = rand(60, 88);
  shoots.push({ x: rand(W * 0.35, W * 1.05), y: rand(-6, H * 0.22), vx: -Math.cos(ang) * speed, vy: Math.sin(ang) * speed, dx: -Math.cos(ang), dy: Math.sin(ang), life: 0, trailT: 0 });
}
function updateShoots(dt) {
  shootT -= dt; if (shootT <= 0) { spawnShoot(); shootT = reduced ? rand(14, 22) : rand(4.5, 9); }
  for (let i = shoots.length - 1; i >= 0; i--) {
    const s = shoots[i]; s.x += s.vx * dt; s.y += s.vy * dt; s.life += dt;
    s.trailT -= dt; if (s.trailT <= 0) { s.trailT = 0.09; spark(s.x - s.dx * 4, s.y - s.dy * 4, rand(-3, 3), rand(-3, 3), pick(['#ffd6ea', '#d9ccff', '#ffffff']), 0.6); }
    if (s.x < -30 || s.y > H + 30) shoots.splice(i, 1);
  }
}
function drawShoots(ox, oy) {
  const cols = ['#ffffff', '#f1e9ff', '#d9ccff', '#b9a7ff', '#8f7fd6', '#5d51a8'];
  for (const s of shoots) {
    const x = s.x + ox, y = s.y + oy;
    for (let k = 26; k >= 1; k--) {
      if (k > 6 && (k & 1)) continue;
      ctx.fillStyle = cols[Math.min(cols.length - 1, Math.floor(k / 5))];
      ctx.fillRect(Math.round(x - s.dx * k), Math.round(y - s.dy * k), 1, 1);
    }
    ctx.fillStyle = '#ffc6e0'; ctx.fillRect(Math.round(x) - 2, Math.round(y), 5, 1); ctx.fillRect(Math.round(x), Math.round(y) - 2, 1, 5);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3);
    s.sx = x; s.sy = y;
  }
}

/* ============================================================
   CATS — two original pixel cats. Each is assembled from parts so
   that ears, eyes, tail, head tilt and body can move independently.
   ============================================================ */
const CATS = {
  black: {
    outline: '#07040e', head: '#1e1937', shade: '#0e0a1b', body: '#1e1937', bshade: '#0e0a1b',
    paw: '#2c2549', sheen: '#5a4f9a', ear: '#7a4f93', earTip: 1.5, tail: '#1e1937', dir: -1,
    whisk: '#2a2142'
  },
  cream: {
    outline: '#43344f', head: '#f3e5d0', shade: '#d9c0a0', body: '#f1e2cc', bshade: '#d6bc9b',
    paw: '#f8eddb', ear: '#f5a9bf', earTip: 2.5, tail: '#f1e2cc', dir: 1,
    whisk: '#5a4a5c'
  }
};
const HEAD_W = Math.round(44 * CS), HEAD_H = Math.round(32 * CS), BODY_W = Math.round(48 * CS), BODY_H = Math.round(68 * CS);

class Cat {
  constructor(kind) {
    this.kind = kind; this.k = CATS[kind];
    this.hc = mk(HEAD_W, HEAD_H); this.hg = this.hc.getContext('2d');
    this.body = this.makeBody();
    this.cx = 0; this.baseY = 0; this.rect = { x0: 0, y0: 0, x1: 0, y1: 0 };
    this.ov = { look: null, tilt: null, mood: null, x: 0 };
    this.look = { x: 0, y: 0 }; this.wander = [0, 0]; this.wanderT = 0;
    this.tilt = 0; this.tiltT = 0; this.nextTilt = rand(2, 5);
    this.nextBlink = rand(1.5, 4); this.blinkLeft = 0;
    this.ear = [{ t: 0, dx: 0, dy: 0, dir: 1, next: rand(2, 6) }, { t: 0, dx: 0, dy: 0, dir: 1, next: rand(3, 7) }];
    this.mood = 'idle'; this.moodT = 0; this.queue = [];
    this.jumpT = -1; this.xOff = 0; this.tp = rand(0, 6); this.tailBoost = 0;
    this.phase = rand(0, 10); this.sparkT = rand(0.2, 1); this.heartT = rand(3, 7);
    this.breath = 0;
  }

  makeBody() {
    const c = mk(BODY_W, BODY_H), g = c.getContext('2d'), k = this.k;
    const shape = (dx, dy, col) => E_(g, 24, 47, 13, 18, col, dx, dy);
    for (const [ox, oy] of OUT8) shape(ox, oy, k.outline);
    shape(0, 0, k.bshade);
    E_(g, 24, 46, 12, 17, k.body);
    if (this.kind === 'cream') E_(g, 24, 46, 5, 9, '#fff7ec');
    else { R_(g, 16, 38, 1, 4, k.sheen); R_(g, 17, 36, 2, 1, k.sheen); }
    // paws
    for (const px of [18, 30]) {
      for (const [ox, oy] of OUT8) E_(g, px, 57, 4, 3, k.outline, ox, oy);
      E_(g, px, 57, 4, 3, k.paw);
      R_(g, px - 1, 58, 1, 2, k.bshade); R_(g, px + 1, 58, 1, 2, k.bshade);
    }
    if (this.kind === 'black') {           // lavender collar with a tiny heart tag
      R_(g, 16, 33, 16, 1, '#b89cff'); R_(g, 16, 34, 16, 1, '#8e72e6');
      R_(g, 23, 35, 1, 1, '#ff7fb0'); R_(g, 25, 35, 1, 1, '#ff7fb0'); R_(g, 23, 36, 3, 1, '#ff7fb0'); R_(g, 24, 37, 1, 1, '#ff7fb0');
    } else {                                // pink bow
      R_(g, 18, 33, 4, 1, '#f48fb1'); R_(g, 17, 34, 5, 1, '#f48fb1'); R_(g, 18, 35, 4, 1, '#f48fb1');
      R_(g, 26, 33, 4, 1, '#f48fb1'); R_(g, 26, 34, 5, 1, '#f48fb1'); R_(g, 26, 35, 4, 1, '#f48fb1');
      R_(g, 22, 33, 4, 3, '#d96a92');
    }
    return c;
  }

  react() {
    this.jumpT = 0; this.tailBoost = 1;
    this.queue = this.kind === 'cream' ? [['annoyed', 0.35], ['happy', 1.5]] : [['happy', 1.8]];
    this.mood = 'idle'; this.moodT = 0;
    this.ear[0].t = this.ear[1].t = 0.28;
    const hx = this.cx, hy = this.baseY + 14;
    for (let i = 0; i < 6; i++) heart(hx + rand(-12, 12), hy + rand(-4, 6), i % 2);
    sparkleRing(hx, hy + 4, 10, 22);
    SFX.meow(this.kind === 'black');
  }

  curMood() { return this.ov.mood || (this.moodT > 0 ? this.mood : 'idle'); }

  update(dt, t, ox) {
    // eyes follow the pointer, otherwise wander
    let tx, ty;
    if (this.ov.look) { tx = this.ov.look[0]; ty = this.ov.look[1]; }
    else if (t - mouse.last < 6) { tx = clamp((mouse.lx - (this.cx + ox)) / (W * 0.3), -1, 1); ty = clamp((mouse.ly - (this.baseY + 14)) / (H * 0.3), -1, 1); }
    else { this.wanderT -= dt; if (this.wanderT <= 0) { this.wander = [rand(-1, 1), rand(-0.6, 0.6)]; this.wanderT = rand(1.5, 4); } tx = this.wander[0]; ty = this.wander[1]; }
    const lk = 1 - Math.exp(-dt * 9); this.look.x += (tx - this.look.x) * lk; this.look.y += (ty - this.look.y) * lk;

    // blinking (with the odd double-blink)
    this.nextBlink -= dt; if (this.nextBlink <= 0) { this.blinkLeft = 0.14; this.nextBlink = Math.random() < 0.18 ? 0.3 : rand(2, 5); }
    if (this.blinkLeft > 0) this.blinkLeft -= dt;

    // ear twitches
    for (const e of this.ear) {
      e.next -= dt; if (e.next <= 0) { e.t = 0.28; e.dir = Math.random() < 0.5 ? -1 : 1; e.next = rand(3, 8); }
      if (e.t > 0) { e.t -= dt; const f = Math.sin((1 - Math.max(e.t, 0) / 0.28) * TAU); e.dx = Math.round(f * 1.6 * e.dir); e.dy = Math.round(Math.abs(f) * 2); }
      else { e.dx = 0; e.dy = 0; }
    }

    // head tilt
    this.nextTilt -= dt; if (this.nextTilt <= 0) { this.tiltT = pick([-0.8, -0.5, 0, 0.5, 0.8, 0]); this.nextTilt = rand(3, 7); }
    const goal = this.ov.tilt !== null ? this.ov.tilt : this.tiltT;
    this.tilt += (goal - this.tilt) * (1 - Math.exp(-dt * 3));

    // mood queue
    if (this.moodT > 0) this.moodT -= dt;
    if (this.moodT <= 0 && this.queue.length) { const [m, d] = this.queue.shift(); this.mood = m; this.moodT = d; }

    // jump, tail, sliding
    if (this.jumpT >= 0) { this.jumpT += dt; if (this.jumpT > 0.65) this.jumpT = -1; }
    this.tailBoost = Math.max(0, this.tailBoost - dt * 0.6);
    this.tp += dt * (1.7 + this.tailBoost * 6 + (this.curMood() === 'love' ? 2 : 0));
    this.xOff += (this.ov.x - this.xOff) * (1 - Math.exp(-dt * 7));

    // little sparkles and the occasional heart
    this.sparkT -= dt; if (this.sparkT <= 0) { this.sparkT = rand(0.5, 1.2); const a = rand(0, TAU); spark(this.cx + Math.cos(a) * 28, this.baseY + 30 + Math.sin(a) * 30, 0, -rand(2, 6), pick(['#ffffff', '#ffd6ea', '#d9ccff']), rand(0.7, 1.2)); }
    this.heartT -= dt; if (this.heartT <= 0) { this.heartT = rand(4, 9); heart(this.cx + rand(-6, 6), this.baseY + 2, true); }
  }

  hit(x, y) { const r = this.rect; return x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1; }

  /* --- head: drawn to a small offscreen canvas, then sheared for the tilt --- */
  renderHead() {
    const g = this.hg, k = this.k, mood = this.curMood(), happy = mood === 'happy' || mood === 'love', annoyed = mood === 'annoyed';
    g.clearRect(0, 0, HEAD_W, HEAD_H);
    const eP = i => { const e = this.ear[i]; return i === 0 ? [7, 16, 19, 10, 9 + e.dx, k.earTip + e.dy] : [25, 10, 37, 16, 35 + e.dx, k.earTip + e.dy]; };
    const L = eP(0), R = eP(1);
    const shapes = [
      (dx, dy, c) => T_(g, L[0], L[1], L[2], L[3], L[4], L[5], c, dx, dy),
      (dx, dy, c) => T_(g, R[0], R[1], R[2], R[3], R[4], R[5], c, dx, dy),
      (dx, dy, c) => E_(g, 22, 20, 15, 10.5, c, dx, dy)
    ];
    for (const [ox, oy] of OUT8) for (const s of shapes) s(ox, oy, k.outline);
    shapes[0](0, 0, k.head); shapes[1](0, 0, k.head);
    shapes[2](0, 0, k.shade);
    E_(g, 22, 19, 15, 9.5, k.head);
    // inner ears
    for (const P of [L, R]) {
      const cx = (P[0] + P[2] + P[4]) / 3, cy = (P[1] + P[3] + P[5]) / 3, q = (x, y) => [cx + (x - cx) * 0.5, cy + (y - cy) * 0.5 + 1.5];
      const a = q(P[0], P[1]), b = q(P[2], P[3]), c = q(P[4], P[5]);
      T_(g, a[0], a[1], b[0], b[1], c[0], c[1], k.ear);
    }

    const lx = Math.round(this.look.x * 1.6), ly = Math.round(this.look.y * 1.2), blink = this.blinkLeft > 0;
    if (this.kind === 'black') {
      R_(g, 14, 12, 4, 1, k.sheen); R_(g, 13, 13, 2, 1, k.sheen);
      for (const cx of [14, 30]) {
        if (happy) { R_(g, cx - 1, 16, 3, 1, '#f7f4ff'); R_(g, cx - 2, 17, 1, 1, '#f7f4ff'); R_(g, cx + 2, 17, 1, 1, '#f7f4ff'); R_(g, cx - 3, 18, 1, 1, '#f7f4ff'); R_(g, cx + 3, 18, 1, 1, '#f7f4ff'); }
        else if (blink) R_(g, cx - 3, 19, 7, 1, '#cfc4f5');
        else {
          E_(g, cx, 18, 4.5, 4.5, '#f7f4ff');
          E_(g, cx + lx, 18 + ly, 2, 2.5, '#0d0a16');
          R_(g, cx + lx - 1, 18 + ly - 2, 1, 1, '#ffffff');
        }
      }
      R_(g, 21, 22, 3, 1, '#ff9bc0'); R_(g, 22, 23, 1, 1, '#ff9bc0');
      R_(g, 22, 24, 1, 1, '#8a78c4'); R_(g, 20, 25, 2, 1, '#8a78c4'); R_(g, 23, 25, 2, 1, '#8a78c4');
      if (happy) { R_(g, 9, 23, 3, 1, '#ff8fba'); R_(g, 33, 23, 3, 1, '#ff8fba'); }
      L_(g, 8, 21, 1, 20, k.whisk); L_(g, 8, 23, 2, 25, k.whisk); L_(g, 36, 21, 43, 20, k.whisk); L_(g, 36, 23, 42, 25, k.whisk);
    } else {
      R_(g, 20, 11, 1, 2, '#d8b98f'); R_(g, 22, 10, 1, 3, '#d8b98f'); R_(g, 24, 11, 1, 2, '#d8b98f');
      const dark = '#2b2336', brow = '#47394f';
      for (const [i, cx] of [[0, 14], [1, 30]]) {
        if (happy) { R_(g, cx - 1, 20, 3, 1, dark); R_(g, cx - 2, 21, 1, 1, dark); R_(g, cx + 2, 21, 1, 1, dark); }
        else if (blink) R_(g, cx - 2, 22, 5, 1, dark);
        else {
          const ex = cx + Math.round(this.look.x), ey = 21 + Math.round(this.look.y * 0.6);
          E_(g, ex, ey, 2, 2, dark); R_(g, ex - 1, ey - 1, 1, 1, '#ffffff');
          R_(g, ex - 2, ey - 2, 4, 1, k.head);                          // heavy lid
        }
        const dx = i === 0 ? 1 : -1, bx0 = i === 0 ? 10 : 34, bx1 = i === 0 ? 18 : 26;
        if (happy) { L_(g, bx0 + dx, 18, bx1, 17, brow); }
        else { const steep = annoyed ? 2 : 0; L_(g, bx0, 17 - steep, bx1, 19, brow); L_(g, bx0, 16 - steep, bx1, 18, brow); }
      }
      R_(g, 21, 23, 3, 1, '#f08ea8'); R_(g, 22, 24, 1, 1, '#f08ea8');
      if (happy) { R_(g, 20, 25, 1, 1, '#8a6a70'); R_(g, 24, 25, 1, 1, '#8a6a70'); R_(g, 21, 26, 3, 1, '#8a6a70'); }
      else { R_(g, 21, 25, 3, 1, '#8a6a70'); R_(g, 20, 26, 1, 1, '#8a6a70'); R_(g, 24, 26, 1, 1, '#8a6a70'); }
      if (happy) { R_(g, 9, 24, 3, 2, '#f7a1b8'); R_(g, 33, 24, 3, 2, '#f7a1b8'); }
      L_(g, 12, 23, 1, 22, k.whisk); L_(g, 12, 25, 2, 27, k.whisk); L_(g, 32, 23, 43, 22, k.whisk); L_(g, 32, 25, 42, 27, k.whisk);
    }
  }

  drawTail(x, y) {
    const k = this.k, N = 11, seg = 3 * CS, dir = k.dir, boost = 1 + this.tailBoost * 1.2;
    let px = x + sc(24) + dir * sc(10), py = y + sc(54); const pts = [];
    for (let i = 0; i < N; i++) {
      const th = -0.1 - 0.075 * i + Math.sin(this.tp - i * 0.55) * (0.03 + 0.03 * i) * boost;
      px += dir * Math.cos(th) * seg; py += Math.sin(th) * seg;
      pts.push([Math.round(px), Math.round(py), (2.6 - 1.2 * (i / N)) * CS]);
    }
    for (const [tx, ty, r] of pts) for (const [ox, oy] of OUT8.slice(0, 4)) ell(ctx, tx + ox, ty + oy, r + 0.6, r + 0.6, k.outline);
    for (const [tx, ty, r] of pts) ell(ctx, tx, ty, r + 0.2, r + 0.2, k.tail);
  }

  draw(t, ox, oy) {
    const x = Math.round(this.cx + this.xOff + ox) - sc(24);
    let jy = 0, sq = 0;
    if (this.jumpT >= 0) { const p = this.jumpT / 0.65; jy = -Math.round(Math.sin(p * Math.PI) * 9 * CS * (1 - p * 0.3)); sq = p < 0.1 || p > 0.9 ? 1 : 0; }
    const y = Math.round(this.baseY + oy + jy);
    const br = Math.sin(t * 1.6 + this.phase) > 0.35 ? 1 : 0;
    this.drawTail(x, y);
    ctx.drawImage(this.body, 0, 0, BODY_W, BODY_H, x, y - br + sq, BODY_W, BODY_H + br - sq);
    this.renderHead();
    const hx = x + sc(2), hy = y + sc(1) - br + sq;
    for (let r = 0; r < HEAD_H; r++) {
      const off = Math.round(this.tilt * (r - HEAD_H) * 0.14);
      ctx.drawImage(this.hc, 0, r, HEAD_W, 1, hx + off, hy + r, HEAD_W, 1);
    }
    this.rect = { x0: x + sc(8), y0: y + sc(1), x1: x + sc(40), y1: y + BODY_H };
  }
}

const cats = [new Cat('black'), new Cat('cream')];
function layoutCats() {
  const sep = Math.max(Math.round(W * 0.14), sc(38));
  cats[0].cx = Math.round(W / 2 - sep / 2 - 1); cats[1].cx = Math.round(W / 2 + sep / 2 + 1);
  cats.forEach(c => { c.baseY = H - sc(60); });
}

/* ---------------- cat <-> cat interactions ---------------- */
const pair = { type: null, t: 0, dur: 0, next: rand(5, 8), fired: {} };
function startPair() {
  pair.type = pick(['glance', 'lean', 'bonk', 'lean']); pair.t = 0; pair.fired = {};
  pair.dur = { glance: 3.4, lean: 4.2, bonk: 2.2 }[pair.type];
}
function updatePair(dt) {
  if (!pair.type) { pair.next -= dt; if (pair.next <= 0) startPair(); }
  else { pair.t += dt; if (pair.t >= pair.dur) { pair.type = null; pair.next = rand(7, 13); } }
}
function applyPair(dt) {
  for (const c of cats) { c.ov.look = null; c.ov.tilt = null; c.ov.mood = null; c.ov.x = 0; }
  if (!pair.type) return;
  const p = pair.t / pair.dur, [bk, cr] = cats, midX = (bk.cx + cr.cx) / 2, midY = bk.baseY + 8;
  const once = (key, fn) => { if (!pair.fired[key]) { pair.fired[key] = 1; fn(); } };
  if (pair.type === 'glance') {
    if (p > 0.08 && p < 0.92) bk.ov.look = [1, 0.15];
    if (p < 0.38) cr.ov.look = [0.8, -0.5]; else if (p < 0.78) cr.ov.look = [-1, 0.1];
    if (p > 0.45 && p < 0.9) { cr.ov.mood = 'happy'; bk.ov.mood = 'happy'; }
    if (p > 0.45) once('h', () => { heart(midX, midY, true); heart(midX + 5, midY - 4, true); });
  } else if (pair.type === 'lean') {
    const w = smooth(0, 0.22, p) * (1 - smooth(0.78, 1, p));
    bk.ov.tilt = -0.9 * w; cr.ov.tilt = 0.9 * w; bk.ov.x = 6 * w; cr.ov.x = -6 * w;
    if (w > 0.7) { bk.ov.mood = 'love'; cr.ov.mood = 'love'; bk.ov.look = [1, 0]; cr.ov.look = [-1, 0]; }
    if (w > 0.7) { pair.fired.hearts = (pair.fired.hearts || 0) - dt; if (pair.fired.hearts <= 0) { pair.fired.hearts = 0.45; heart(midX + rand(-3, 3), midY, false); } }
  } else {
    const run = smooth(0.15, 0.42, p) * (1 - smooth(0.5, 0.8, p));
    bk.ov.x = 10 * run; cr.ov.x = 3 * run; bk.ov.look = [1, 0];
    if (p > 0.38 && p < 0.85) { cr.ov.mood = 'annoyed'; }
    if (p > 0.55) bk.ov.mood = 'happy';
    if (p > 0.42) once('b', () => { burst(midX, midY - 6, '#ffffff', 0.6); burst(midX + 3, midY - 12, '#ffd6ea', 0.7); sparkleRing(midX, midY - 6, 8, 18); heart(midX, midY - 10, true); SFX.pop(); });
    if (p > 0.75) { cr.ov.look = [-1, 0.2]; once('c', () => { cr.ov.mood = 'happy'; }); if (p > 0.8) cr.ov.mood = 'happy'; }
  }
}

/* ============================================================
   MOON / TITLE / MESSAGE
   ============================================================ */
const msgEl = $('#message'), msgText = $('#messageText');
let msgOpen = false, msgIdx = 0, typer = null, hideT = null;
function showMessage() {
  msgOpen = true; msgEl.hidden = false; msgEl.classList.remove('out', 'in'); void msgEl.offsetWidth; msgEl.classList.add('in');
  const text = CONFIG.moonMessages[msgIdx++ % CONFIG.moonMessages.length]; let i = 0;
  msgText.textContent = ''; clearInterval(typer);
  typer = setInterval(() => { i++; msgText.textContent = text.slice(0, i); if (i >= text.length) clearInterval(typer); }, 34);
  clearTimeout(hideT); hideT = setTimeout(hideMessage, 8000 + text.length * 45);
  moonBoost = 1; SFX.chime();
}
function hideMessage() {
  if (!msgOpen) return; msgOpen = false; clearInterval(typer); clearTimeout(hideT);
  msgEl.classList.add('out'); setTimeout(() => { if (!msgOpen) msgEl.hidden = true; }, 320);
}
msgEl.addEventListener('click', e => { e.stopPropagation(); hideMessage(); });
addEventListener('keydown', e => { if (e.key === 'Escape') hideMessage(); });

/* ============================================================
   AUDIO — tiny synthesized sound effects (no audio files used)
   ============================================================ */
const toastEl = $('#toast'), hintEl = $('#hint');
const state = { muted: false, vol: 0.6 };           // sound-effect volume
let AC = null, toastT = null;
function toast(msg, ms = 3600) { toastEl.textContent = msg; toastEl.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('show'), ms); }

function audioCtx() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; } }
  if (AC && AC.state === 'suspended') AC.resume();
  return AC;
}
function tone(freq, at, dur, type = 'sine', vol = 0.08, glide) {
  if (state.muted || state.vol === 0) return; const a = audioCtx(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain(), t0 = a.currentTime + at;
  o.type = type; o.frequency.setValueAtTime(freq, t0); if (glide) o.frequency.exponentialRampToValueAtTime(glide, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * (0.3 + state.vol)), t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(a.destination); o.start(t0); o.stop(t0 + dur + 0.05);
}
const SFX = {
  meow(high) { const f = high ? 700 : 500; tone(f, 0, 0.13, 'triangle', 0.1, f * 1.4); tone(f * 1.4, 0.12, 0.18, 'triangle', 0.09, f * 0.85); },
  chime() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.11, 0.55, 'sine', 0.09)); },
  wish() { [1318, 1760, 2093, 2637].forEach((f, i) => tone(f, i * 0.06, 0.28, 'sine', 0.05)); },
  pop() { tone(880, 0, 0.08, 'square', 0.03, 1320); },
  tap() { tone(1500, 0, 0.07, 'sine', 0.03, 2200); }
};

/* ============================================================
   INPUT
   ============================================================ */
function toLogical(e) { return [e.clientX / PX, e.clientY / PX]; }
function hitTest(lx, ly) {
  for (const s of shoots) if (s.sx !== undefined && Math.hypot(lx - s.sx, ly - s.sy) < 11) return { type: 'star', s };
  for (const c of cats) if (c.hit(lx, ly)) return { type: 'cat', c };
  if (Math.hypot(lx - moonDraw.x, ly - moonDraw.y) <= moonR) return { type: 'moon' };
  return null;
}
canvas.addEventListener('pointermove', e => {
  const [lx, ly] = toLogical(e), now = performance.now() / 1000;
  mouse.nx = (e.clientX / innerWidth) * 2 - 1; mouse.ny = (e.clientY / innerHeight) * 2 - 1;
  mouse.lx = lx; mouse.ly = ly; mouse.last = now;
  canvas.style.cursor = hitTest(lx, ly) ? 'pointer' : 'default';
  if (e.pointerType === 'mouse' && Math.random() < 0.1 && !reduced) spark(lx, ly, rand(-6, 6), rand(-8, 0), pick(['#ffffff', '#ffd6ea', '#d9ccff']), 0.6);
});
canvas.addEventListener('pointerleave', () => { mouse.last = -1e9; });
canvas.addEventListener('pointerdown', e => {
  audioCtx();
  const [lx, ly] = toLogical(e); mouse.lx = lx; mouse.ly = ly;
  if (e.pointerType !== 'mouse') { mouse.nx = (e.clientX / innerWidth) * 2 - 1; mouse.ny = (e.clientY / innerHeight) * 2 - 1; mouse.last = performance.now() / 1000; }
  hintEl.classList.add('gone');
  if (msgOpen) { hideMessage(); return; }
  const h = hitTest(lx, ly);
  if (!h) { burst(lx, ly, pick(['#ffffff', '#ffd6ea', '#d9ccff'])); SFX.tap(); return; }
  if (h.type === 'star') {
    const s = h.s; sparkleRing(s.sx, s.sy, 16, 34); burst(s.sx, s.sy, '#ffffff', 0.8); burst(s.sx - 6, s.sy - 6, '#ffd6ea', 0.9);
    for (let i = 0; i < 3; i++) heart(s.sx + rand(-8, 8), s.sy + rand(-6, 6), true);
    shoots.splice(shoots.indexOf(s), 1); wishes++; SFX.wish();
    toast(wishes === 1 ? 'make a wish ✦' : 'wish #' + wishes + ' sent ✦', 2200);
  } else if (h.type === 'cat') h.c.react();
  else { for (let i = 0; i < 8; i++) heart(lx + rand(-18, 18), ly + rand(-10, 10), i % 2); sparkleRing(lx, ly, 14, 30); showMessage(); }
});
addEventListener('keydown', e => {            // keyboard access: M = moon, 1/2 = cats
  if (e.target.matches && e.target.matches('input,button')) return;
  if (e.key === 'm' || e.key === 'M') showMessage();
  if (e.key === '1') cats[0].react(); if (e.key === '2') cats[1].react();
});

/* ============================================================
   MAIN LOOP
   ============================================================ */
let ambientT = 1, titleT = 2, last = performance.now() / 1000;
function update(dt, t) {
  const idle = t - mouse.last > 3.5;
  let tx = 0, ty = 0;
  if (!reduced) { if (idle) { tx = Math.sin(t * 0.25) * 0.45; ty = Math.cos(t * 0.19) * 0.25; } else { tx = mouse.nx; ty = mouse.ny; } }
  const k = 1 - Math.exp(-dt * 3); par.x += (tx - par.x) * k; par.y += (ty - par.y) * k;
  moonBoost = Math.max(0, moonBoost - dt * 0.35);

  updatePair(dt); applyPair(dt);
  const cox = Math.round(-par.x * AX * 1.0);
  cats.forEach(c => c.update(dt, t, cox));
  updateParts(dt); updateShoots(dt);

  for (const g of glitter) { g.y -= g.vy * dt; g.x += Math.sin(t + g.ph) * 2 * dt; if (g.y < -4) { g.y = H + 4; g.x = Math.random() * W; } }
  ambientT -= dt; if (ambientT <= 0) { ambientT = rand(0.7, 2); burst(rand(8, W - 8), rand(6, H * 0.62), pick(['#ffffff', '#d9ccff', '#ffd6ea']), rand(0.6, 0.9)); }
  titleT -= dt; if (titleT <= 0 && titleRects.length) { titleT = rand(1.8, 4); const r = pick(titleRects); burst(r.x, r.y, '#ffffff', 0.7); }
}

const L = d => ({ x: Math.round(-par.x * AX * d), y: Math.round(-par.y * AY * d) });
const buckets = [[], [], [], []];
function render(t) {
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sky, 0, 0);

  // --- background stars (slowest layer)
  let o = L(0.12); buckets.forEach(b => b.length = 0);
  for (let i = 0; i < far.length; i++) {
    const s = far[i]; let lv = s.b; if (s.tw) lv = clamp(Math.round(s.b + Math.sin(t * s.sp + s.ph) * 1.25), 0, 3); buckets[lv].push(i);
  }
  for (let lv = 0; lv < 4; lv++) { ctx.fillStyle = STAR_LEVELS[lv]; for (const i of buckets[lv]) ctx.fillRect(far[i].x + o.x, far[i].y + o.y, 1, 1); }

  // --- mid stars (little 4-point sparkles, react to the pointer)
  o = L(0.3);
  for (const s of mid) {
    const x = s.x + o.x, y = s.y + o.y;
    let a = (Math.sin(t * s.sp + s.ph) + 1) / 2; if (Math.hypot(x - mouse.lx, y - mouse.ly) < 14 && t - mouse.last < 3) a = 1;
    ctx.fillStyle = s.col;
    ctx.globalAlpha = 0.4 + 0.6 * a; ctx.fillRect(x, y, 1, 1);
    if (a > 0.3) { ctx.globalAlpha = 0.55 * a; ctx.fillRect(x - 1, y, 3, 1); ctx.fillRect(x, y - 1, 1, 3); }
    if (a > 0.85) { ctx.globalAlpha = 0.7; ctx.fillRect(x - 2, y, 1, 1); ctx.fillRect(x + 2, y, 1, 1); ctx.fillRect(x, y - 2, 1, 1); ctx.fillRect(x, y + 2, 1, 1); }
  }
  ctx.globalAlpha = 1;

  // --- the moon: slow drift + float + breathing glow
  o = L(0.45);
  const drift = reduced ? 0 : Math.sin(t * TAU / 120) * W * 0.08, floatY = reduced ? 0 : Math.sin(t * TAU / 9) * 2.4;
  const mcx = Math.round(W / 2 + drift + o.x), mcy = Math.round(moonTop + moonR + floatY + o.y);
  moonDraw = { x: mcx, y: mcy };
  const pulse = 0.5 + 0.5 * Math.sin(t * 0.9), pulse2 = 0.5 + 0.5 * Math.sin(t * 0.37 + 1);
  const gs = moonGlow.width >> 1;
  ctx.globalAlpha = clamp(0.55 + 0.3 * pulse2 + moonBoost * 0.4, 0, 1); ctx.drawImage(moonGlow, mcx - gs, mcy - gs);
  const ms = moonSpr.width >> 1;
  ctx.globalAlpha = 1; ctx.drawImage(moonSpr, mcx - ms, mcy - ms);
  ctx.globalAlpha = clamp(0.05 + 0.2 * pulse + moonBoost * 0.45, 0, 1); ctx.drawImage(moonBright, mcx - ms, mcy - ms);
  ctx.globalAlpha = 1;

  // --- foreground stars
  o = L(1.1);
  for (const s of bigStars) {
    const bob = Math.round(Math.sin(t * 0.9 + s.ph) * 1), tw = Math.sin(t * 1.7 + s.ph);
    const spr = s.k === 'big' ? (tw > 0.55 ? BIG_DIM : BIG) : SMALL, hw = spr.width >> 1, hh = spr.height >> 1;
    const x = s.x + o.x, y = s.y + o.y + bob;
    ctx.fillStyle = '#d9ccff'; ctx.globalAlpha = 0.14 + 0.1 * (tw + 1) / 2;
    const arm = s.k === 'big' ? 8 : 5; ctx.fillRect(x - arm, y, arm * 2 + 1, 1); ctx.fillRect(x, y - arm, 1, arm * 2 + 1);
    ctx.globalAlpha = 1; ctx.drawImage(spr, x - hw, y - hh);
  }

  // --- cats (nearest layer: biggest parallax)
  o = L(1.0);
  cats.forEach(c => c.draw(t, o.x, o.y));

  // --- glitter + shooting stars + hearts/sparks (foreground)
  o = L(1.6);
  for (const g of glitter) {
    if (Math.sin(t * 3 + g.ph) < -0.2) continue;
    ctx.fillStyle = g.c; ctx.globalAlpha = 0.55 + 0.45 * Math.sin(t * 2 + g.ph); ctx.fillRect(Math.round(g.x + o.x), Math.round(g.y + o.y), 1, 1);
  }
  ctx.globalAlpha = 1;
  drawShoots(L(0.8).x, L(0.8).y);
  drawParts();
}

function frame(now) {
  requestAnimationFrame(frame);
  const t = now / 1000, dt = Math.min(0.05, Math.max(0, t - last)); last = t;
  update(dt, t); render(t);
}

/* ---------------- boot + resize ---------------- */
function build() {
  computeSize(); buildMoon(); buildSky(); buildStars(); layoutCats();
}
let rzT = null;
addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(build, 140); });
addEventListener('orientationchange', () => { clearTimeout(rzT); rzT = setTimeout(build, 250); });

build();
setTimeout(() => hintEl.classList.add('gone'), 12000);
requestAnimationFrame(frame);

// tiny hook so the scene can be inspected/tested from the console
window.__scene = { cats, pair, showMessage, get shoots() { return shoots; }, spawnShoot };
})();
