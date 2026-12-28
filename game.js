/* PRAH TO ALL — пиксельная dark-fantasy сцена и мини-игра.
   Открывается по клику на название в шапке. */
(() => {
'use strict';

/* ============ НАСТРОЙКИ ============ */
const CFG = {
  music: 'zalyshky-liudstva.mp3', title: 'ZALYSHKY LIUDSTVA',
  duration: 237.7,            // длина трека в секундах (при замене трека впишите новую)
  tries: 3,                   // попыток до блокировки
  lockSec: 10,                // секунд ожидания после трёх попыток
  cross: 1.5,                 // секунд, чтобы пробежать всё поле
  tapGap: .28, holdGap: .42,  // перезарядка: по нажатию / при удержании FIRE
  rocketTime: .7,             // секунд полёта ракеты до верха
  // [начало этапа, конец этапа]: время падения бомбы и пауза между бомбами
  stages: [
    { fall: [4.9, 3.9], gap: [1.42, 1.02], sway: 0,   heavy: 0,   twin: 0 },
    { fall: [3.8, 3.3], gap: [1.0, .84],   sway: .2,  heavy: .05, twin: 0 },
    { fall: [3.3, 2.85], gap: [.84, .69],  sway: .28, heavy: .12, twin: .07 }
  ],
  msgDead: ['YOU ARE DEAD.', "IT'S ALL OVER."],
  question: 'DO YOU WANT TO CONTINUE THE GAME?',   // череп спрашивает
  farewell: 'EVERYTHING COMES TO AN END.',          // ответ на NO
  askSpeech: 'Do you want to continue the game?',
  noSpeech: 'Ha, ha, ha, ha, ha! Everything comes to an end.'
};

/* ============ ЛОГИКА ИГРЫ (без графики) ============ */
const lerp = (a, b, u) => a + (b - a) * u;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

function newGame(field, D, rand = Math.random) {
  return { f: field, D, rand, t: 0, x: field.x0 + field.w / 2, hold: 0, since: 9, queued: 0,
    bombs: [], rockets: [], next: 3.6, lastX: field.x0 + field.w / 2, twinDone: false, stage: 0, dead: null, won: false, kills: 0 };
}

function spawn(G, stage, u) {
  const S = CFG.stages[stage], f = G.f, R = G.rand;
  const fall = lerp(S.fall[0], S.fall[1], u), gap = lerp(S.gap[0], S.gap[1], u);
  const twin = !G.twinDone && R() < S.twin;
  const jump = f.w * clamp(gap / CFG.cross, .25, .75);
  const lo = f.x0 + 12, hi = f.x0 + f.w - 12;
  let nx = G.lastX + (R() * 2 - 1) * (twin ? f.w * .2 : jump);
  nx = nx < lo ? 2 * lo - nx : nx > hi ? 2 * hi - nx : nx;          // отскок от краёв, чтобы бомбы не липли к стенкам
  const x = clamp(nx, lo, hi);
  const heavy = !twin && R() < S.heavy;
  const sway = !heavy && R() < S.sway ? f.w * .055 : 0;
  G.bombs.push({ x, bx: x, y: -8, vy: (f.gy + 8) / (heavy ? fall * 1.12 : fall), hp: heavy ? 2 : 1, heavy, sway, ph: R() * 6.28, age: 0, flash: 0 });
  G.lastX = x; G.twinDone = twin;
  G.next = G.t + (twin ? .38 : G.twinDoneBefore ? gap * 1.45 : gap);
  G.twinDoneBefore = twin;
}

/* inp: {left,right,fireDown,fireHeld}; возвращает список событий для графики и звука */
function step(G, inp, dt) {
  const ev = [], f = G.f;
  if (G.dead || G.won) return ev;
  G.t += dt;
  const third = G.D / 3, stage = Math.min(2, Math.floor(G.t / third));
  if (stage !== G.stage) { G.stage = stage; G.next = Math.max(G.next, G.t + 2.2); ev.push({ e: 'stage', stage }); }
  const toEnd = G.D - G.t;
  const toStageEnd = stage < 2 ? (stage + 1) * third - G.t : 1e9;
  if (G.t >= G.next && toEnd > 3.5 && toStageEnd > 1.2) spawn(G, stage, clamp((G.t - stage * third) / third, 0, 1));

  const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
  G.hold = dir ? G.hold + dt : 0;
  if (dir) G.x = clamp(G.x + dir * f.w / CFG.cross * (.55 + .45 * Math.min(1, G.hold / .14)) * dt, f.x0 + 8, f.x0 + f.w - 8);

  G.since += dt; G.queued -= dt;
  if (inp.fireDown) G.queued = .16;
  if ((G.queued > 0 && G.since >= CFG.tapGap) || (inp.fireHeld && G.since >= CFG.holdGap)) {
    G.rockets.push({ x: G.x, y: f.gy - 26, py: f.gy, fresh: true });
    G.since = 0; G.queued = 0; ev.push({ e: 'fire' });
  }

  const rv = f.gy / CFG.rocketTime;
  for (const r of G.rockets) { r.py = r.fresh ? r.py : r.y; r.fresh = false; r.y -= rv * dt; }
  for (const b of G.bombs) {
    b.age += dt; b.flash -= dt; b.py = b.y; b.y += b.vy * dt;
    if (b.sway) b.x = clamp(b.bx + Math.sin(b.age * 2.1 + b.ph) * b.sway, f.x0 + 6, f.x0 + f.w - 6);
  }
  for (let i = G.rockets.length - 1; i >= 0; i--) {
    const r = G.rockets[i];
    let hit = null;
    for (const b of G.bombs) {
      const br = b.heavy ? 9 : 7;
      if (b.hp > 0 && Math.abs(r.x - b.x) <= br + 2.5 && r.py >= b.py - br && r.y <= b.y + br && (!hit || b.y > hit.y)) hit = b;
    }
    if (hit) {
      G.rockets.splice(i, 1); hit.hp--; hit.flash = .12;
      if (hit.hp <= 0) { G.kills++; ev.push({ e: 'boom', x: hit.x, y: hit.y, big: hit.heavy }); }
      else ev.push({ e: 'hit', x: hit.x, y: hit.y });
    } else if (r.y < -12) G.rockets.splice(i, 1);
  }
  G.bombs = G.bombs.filter(b => b.hp > 0);
  for (const b of G.bombs) if (b.y + 5 >= f.gy) { G.dead = { x: b.x }; ev.push({ e: 'dead', x: b.x }); return ev; }
  if (G.t >= G.D) { G.won = true; ev.push({ e: 'won' }); }
  return ev;
}

if (typeof module !== 'undefined' && module.exports) { module.exports = { CFG, newGame, step }; }
if (typeof document === 'undefined') return;

/* ============ ЭЛЕМЕНТЫ ============ */
const dlg = document.getElementById('prah');
const opener = document.querySelector('h1 button');
const cv = dlg.querySelector('canvas'), g = cv.getContext('2d');
const $ = s => dlg.querySelector(s);
const ui = { x: $('.x'), skip: $('.skip'), l: $('.l'), r: $('.r'), fire: $('.fire'), yes: $('.yes'), no: $('.no'), snd: $('.snd') };

/* ============ ПИКСЕЛЬНЫЕ ПРИМИТИВЫ ============ */
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
const ctx2 = c => c.getContext('2d', { willReadFrequently: true });
const hash = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

function Pen(c, ox = 0, oy = 0, k = 1) {
  const X = v => ox + v * k, Y = v => oy + v * k;
  const R = (x, y, w, h, col) => { c.fillStyle = col; const a = Math.round(X(x)), b = Math.round(Y(y)); c.fillRect(a, b, Math.max(1, Math.round(X(x + w)) - a), Math.max(1, Math.round(Y(y + h)) - b)); };
  const poly = (pts, col) => {
    c.fillStyle = col;
    const p = pts.map(q => [X(q[0]), Y(q[1])]);
    let lo = 1e9, hi = -1e9; for (const q of p) { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); }
    for (let y = Math.floor(lo); y <= hi; y++) {
      const xs = [], cy = y + .5;
      for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length];
        if ((a[1] <= cy) !== (b[1] <= cy)) xs.push(a[0] + (cy - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }
      xs.sort((m, n) => m - n);
      for (let i = 0; i + 1 < xs.length; i += 2) { const a = Math.round(xs[i]), b = Math.round(xs[i + 1]); if (b > a) c.fillRect(a, y, b - a, 1); }
    }
  };
  const ell = (x, y, rx, ry, col) => {
    c.fillStyle = col; const cx = X(x), cy = Y(y), a = rx * k, b = ry * k;
    for (let j = Math.floor(cy - b); j <= cy + b; j++) { const d = (j + .5 - cy) / b; if (Math.abs(d) > 1) continue;
      const w = a * Math.sqrt(1 - d * d), l = Math.round(cx - w), r = Math.round(cx + w); if (r > l) c.fillRect(l, j, r - l, 1); }
  };
  const cap = (x1, y1, x2, y2, w1, w2, col) => {
    const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    poly([[x1 + nx * w1 / 2, y1 + ny * w1 / 2], [x2 + nx * w2 / 2, y2 + ny * w2 / 2], [x2 - nx * w2 / 2, y2 - ny * w2 / 2], [x1 - nx * w1 / 2, y1 - ny * w1 / 2]], col);
    ell(x1, y1, w1 / 2, w1 / 2, col); ell(x2, y2, w2 / 2, w2 / 2, col);
  };
  const line = (x1, y1, x2, y2, col, t = 1) => {
    c.fillStyle = col; const a = X(x1), b = Y(y1), dx = X(x2) - a, dy = Y(y2) - b, n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))) || 1, s = Math.max(1, Math.round(t * k));
    for (let i = 0; i <= n; i++) c.fillRect(Math.round(a + dx * i / n - s / 2), Math.round(b + dy * i / n - s / 2), s, s);
  };
  return { R, poly, ell, cap, line, X, Y, k };
}

/* тёмный контур и цветной рим-свет вокруг спрайта */
function outline(c, rimL, rimR) {
  const w = c.canvas.width, h = c.canvas.height, im = c.getImageData(0, 0, w, h), d = im.data;
  const solid = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) solid[i] = d[i * 4 + 3] > 120 ? 1 : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, p = i * 4;
    const l = x > 0 && solid[i - 1], r = x < w - 1 && solid[i + 1], u = y > 0 && solid[i - w], dn = y < h - 1 && solid[i + w];
    if (!solid[i]) { if (l || r || u || dn) { d[p] = 6; d[p + 1] = 4; d[p + 2] = 9; d[p + 3] = 255; } continue; }
    let rim = null; if (!r && rimR) rim = rimR; else if (!l && rimL) rim = rimL;
    if (rim) { d[p] = (d[p] + rim[0] * 2) / 3; d[p + 1] = (d[p + 1] + rim[1] * 2) / 3; d[p + 2] = (d[p + 2] + rim[2] * 2) / 3; }
  }
  c.putImageData(im, 0, 0);
}

/* ============ БИТМАП-ШРИФТ 5x7 ============ */
const FONT = {};
('A 0E11111F111111|B 1E11111E11111E|C 0E11101010110E|D 1E11111111111E|E 1F10101E10101F|F 1F10101E101010|G 0E11101713110F|H 1111111F111111|I 0E04040404040E|J 0702020202120C|K 11121418141211|L 1010101010101F|M 111B1515111111|N 11191513111111|O 0E11111111110E|P 1E11111E101010|Q 0E11111115120D|R 1E11111E141211|S 0F10100E01011E|T 1F040404040404|U 1111111111110E|V 11111111110A04|W 1111111515150A|X 11110A040A1111|Y 11110A04040404|Z 1F01020408101F|' +
 '0 0E11131519110E|1 040C040404040E|2 0E11010204081F|3 1F02040201110E|4 02060A121F0202|5 1F101E0101110E|6 0608101E11110E|7 1F010204080808|8 0E11110E11110E|9 0E11110F01020C|' +
 '. 00000000000C0C|, 000000000C0408|: 000C0C000C0C00|! 04040404040004|? 0E110102040004|- 0000001F000000|/ 00010204081000|* 00150E1F0E1500|\' 04040800000000|» 00140A050A1400|' +
 'Ы 1111111D13131D|У 1111110F01110E|Ч 1111110F010101|Ё 0A001F101E101F').split('|').forEach(s => { const ch = s[0], h = s.slice(2); FONT[ch] = [0, 2, 4, 6, 8, 10, 12].map(i => parseInt(h.substr(i, 2), 16)); });
'АA ВB ЕE КK МM НH ОO РP СC ТT ХX'.split(' ').forEach(p => FONT[p[0]] = FONT[p[1]]);
const textW = (s, sc = 1) => s.length * 6 * sc - sc;
function text(c, s, x, y, col, sc = 1, align = 'left', shadow = '#000') {
  s = s.toUpperCase();
  if (align === 'center') x -= textW(s, sc) / 2; else if (align === 'right') x -= textW(s, sc);
  x = Math.round(x); y = Math.round(y);
  const pass = (ox, oy, color) => { c.fillStyle = color; for (let i = 0; i < s.length; i++) { const gl = FONT[s[i]]; if (!gl) continue;
    for (let r = 0; r < 7; r++) for (let b = 0; b < 5; b++) if (gl[r] >> (4 - b) & 1) c.fillRect(x + (i * 6 + b) * sc + ox, y + r * sc + oy, sc, sc); } };
  if (shadow) pass(sc, sc, shadow);
  pass(0, 0, col);
}
function wrap(s, maxChars) {
  const out = []; let line = '';
  for (const w of s.split(' ')) { if (line && (line + ' ' + w).length > maxChars) { out.push(line); line = w; } else line = line ? line + ' ' + w : w; }
  if (line) out.push(line); return out;
}

/* ============ РАЗМЕРЫ И СЛОИ ============ */
let W = 200, H = 360, SC = 2, GY = 300, BASE = 290, field = { x0: 0, w: 200, gy: 300 };
let skyCalm, skyHell, farL, nearOk, nearBurnt, windows = [], roofs = [], cars = [], people = [], stars = [], clouds = [];

function sky(cols, moon, moonCol, moonShade) {
  const c = mk(W, H), x = c.getContext('2d');
  const n = cols.length - 1;
  for (let y = 0; y < H; y++) for (let i = 0; i < W; i += 2) {
    const t = clamp(y / BASE, 0, .999) * n, k = Math.floor(t), fr = t - k;
    const th = [[.0, .5], [.75, .25]][y & 1][(i >> 1) & 1];          // упорядоченный дизеринг
    x.fillStyle = cols[fr > th ? k + 1 : k]; x.fillRect(i, y, 2, 1);
  }
  if (moon) {
    const P = Pen(x), [mx, my, r] = moon;
    for (let i = 4; i > 0; i--) { x.globalAlpha = .07; P.ell(mx, my, r + i * 4, r + i * 4, moonCol); }
    x.globalAlpha = 1; P.ell(mx, my, r, r, moonCol);
    [[-.35, -.25, .25], [.3, .15, .18], [-.1, .45, .14], [.4, -.4, .1], [-.55, .2, .09], [.05, -.05, .07]].forEach(([a, b, s]) => { P.ell(mx + a * r, my + b * r, s * r, s * r, moonShade); });
  }
  return c;
}

/* ============ РАЗРУШЕНИЯ: на каждом новом этапе ракета сносит один дом ============ */
let blocks = [], nearNow;
const dmg = { gone: new Set(), strike: null, falls: [] };

/* то, что остаётся от панельки: огрызки стен, торчащие плиты, арматура и гора обломков */
function ruinSprite(b, i) {
  const o = 9, c = mk(b.w + o * 2, H), x = c.getContext('2d'), Q = Pen(x);
  // панельки ломаются по швам: уступы шириной в плиту, высотой в целые этажи
  const seg = [];
  for (let px = 0, k = 0; px < b.w; k++) {
    const w = Math.min(b.w - px, 7 + (hash(i * 7 + k) * 7 | 0)), edge = k === 0 || px + w >= b.w;
    const fl = edge ? 4 + (hash(i * 13 + k) * 4 | 0) : 2 + (hash(i * 13 + k) * 3 | 0);
    seg.push({ x: o + px, w, y: Math.round(BASE - Math.min(b.h * .72, 8 + fl * 9)) }); px += w;
  }
  x.save(); x.beginPath();
  for (const q of seg) x.rect(q.x, q.y, q.w, BASE - q.y);
  x.clip(); x.drawImage(nearBurnt, b.x - o, 0, c.width, H, 0, 0, c.width, H);
  x.fillStyle = 'rgba(165,135,150,.34)'; x.fillRect(0, 0, c.width, BASE); x.restore();   // пепел: чуть светлее фона
  seg.forEach((q, k) => {
    for (let px = q.x; px < q.x + q.w; px += 2) { const d = hash(px * 3 + i) * 3 | 0; x.clearRect(px, q.y, 2, d); Q.R(px, q.y + d, 2, 1, '#d8793f'); }   // рваный край в отсветах пожара
    Q.R(q.x, q.y + 4, 1, BASE - q.y - 4, '#6b4a50');
    if (hash(i * 5 + k) > .4) { const l = 4 + hash(k + i) * 7, px = q.x + 1 + hash(k * 3 + i) * (q.w - 2); Q.line(px, q.y + 2, px + (hash(k * 9) - .5) * 4, q.y - l, '#0d0809'); Q.line(px + (hash(k * 9) - .5) * 4, q.y - l, px + (hash(k * 11) - .5) * 10, q.y - l - 1, '#0d0809'); }   // арматура
    if (hash(i * 11 + k) > .5) { const y = q.y + 7 + (hash(k) * 6 | 0), t = (hash(i + k * 9) - .5) * 6; Q.poly([[q.x - 4, y + t], [q.x + q.w * .7, y], [q.x + q.w * .7, y + 3], [q.x - 4, y + t + 3]], '#6e5a60'); }   // повисшая плита
  });
  x.globalCompositeOperation = 'destination-out';                          // пробоины, сквозь них видно пожар
  for (let n = 0; n < 3; n++) { const hx = o + 5 + hash(i * 31 + n) * (b.w - 10), hy = BASE - 16 - hash(i * 17 + n) * 14, r = 2.5 + hash(i + n * 5) * 3; Q.poly([[hx - r, hy], [hx - r * .3, hy - r], [hx + r, hy - r * .4], [hx + r * .5, hy + r], [hx - r * .6, hy + r * .7]], '#000'); }
  x.globalCompositeOperation = 'source-over';
  const cols = ['#3a3036', '#564a52', '#2a2228', '#75626a', '#8a5a44'];
  for (let n = 0; n < b.w * 1.1; n++) {                                      // гора обломков
    const px = o - 7 + hash(i * 101 + n) * (b.w + 14), hill = Math.max(0, 1 - Math.pow((px - o - b.w / 2) / (b.w / 2 + 8), 2));
    const py = BASE - hash(i * 103 + n) * hill * 14, w = 2 + hash(n + i) * 5;
    Q.poly([[px - w / 2, py + 2], [px - w * .3, py - 2 - hash(n) * 2], [px + w / 2, py - 1], [px + w * .4, py + 2]], cols[n % 5]);
  }
  Q.R(o - 6, BASE - 1, b.w + 12, 1, '#120d10');
  return c;
}
/* собрать ближний ряд с учётом того, что уже разрушено */
function paintDamage() {
  const x = nearNow.getContext('2d');
  x.clearRect(0, 0, W, H); x.drawImage(nearBurnt, 0, 0);
  for (const i of dmg.gone) { const b = blocks[i]; if (!b) continue; x.clearRect(b.x - 1, 0, b.w + 2, BASE); }
  for (const i of dmg.gone) { const b = blocks[i]; if (b) x.drawImage(b.ruin, b.x - 9, 0); }
}
function buildRuins() {
  blocks.forEach((b, i) => { b.ruin = ruinSprite(b, i); });
  nearNow = mk(W, H); paintDamage();
}
function resetDamage() { dmg.gone.clear(); dmg.strike = null; dmg.falls = []; if (nearNow) paintDamage(); }

/* новый этап: ракета летит в дом (stage 1 — слева, stage 2 — справа) */
function launchStrike(stage) {
  const want = W * (stage === 1 ? .28 : .72);
  const i = blocks.map((b, k) => k).filter(k => !dmg.gone.has(k) && blocks[k].x + blocks[k].w / 2 > 8 && blocks[k].x + blocks[k].w / 2 < W - 8)
    .sort((p, q) => Math.abs(blocks[p].x + blocks[p].w / 2 - want) - Math.abs(blocks[q].x + blocks[q].w / 2 - want))[0];
  if (i === undefined) return;
  const b = blocks[i];
  dmg.strike = { i, t: 0, acc: 0, x0: stage === 1 ? W + 18 : -18, y0: H * .08, x1: b.x + b.w / 2, y1: b.top + b.h * .22 };
  sfx('fire');
}
function drawStrike(dt) {
  const m = dmg.strike; if (!m) return;
  m.t += dt;
  const u = clamp(m.t / 1.1, 0, 1), e = u * u * .6 + u * .4, x = lerp(m.x0, m.x1, e), y = lerp(m.y0, m.y1, e);
  const a = Math.atan2(m.y1 - m.y0, m.x1 - m.x0), ca = Math.cos(a), sa = Math.sin(a), at = (d, n) => [x + ca * d - sa * n, y + sa * d + ca * n];
  m.acc += dt; while (m.acc > .03) { m.acc -= .03; const [sx, sy] = at(-14, 0); part({ k: 'smoke', x: sx, y: sy, vy: -3, vx: (Math.random() - .5) * 5, life: .9, r: 0 }); part({ k: 'spark', x: sx, y: sy, vx: -ca * 30 + (Math.random() - .5) * 20, vy: -sa * 30 + (Math.random() - .5) * 20, life: .3 }); }
  const Q = Pen(g), fl = 1 + Math.random() * .5;
  Q.poly([at(-11, -3), at(-11 - 11 * fl, 0), at(-11, 3)], '#ff6a1a'); Q.poly([at(-11, -2), at(-11 - 6 * fl, 0), at(-11, 2)], '#ffe28a');
  Q.poly([at(-11, -7), at(-5, -3), at(-5, 3), at(-11, 7)], '#2b2f22');                                  // оперение
  Q.poly([at(-11, -4), at(7, -4), at(7, 4), at(-11, 4)], '#0b090d'); Q.poly([at(-10, -3), at(7, -3), at(7, 3), at(-10, 3)], '#8d93a0'); Q.line(...at(-10, -2), ...at(6, -2), '#e6e9f0');
  Q.poly([at(7, -4), at(13, -2), at(16, 0), at(13, 2), at(7, 4)], '#c4180f'); Q.poly([at(1, -3), at(3, -3), at(3, 3), at(1, 3)], '#e8b820');
  if (u < 1) return;
  dmg.strike = null; shake = 8;
  boom(m.x1, m.y1, 34, 13); boom(m.x1 - 8, m.y1 + 14, 16, 9); boom(m.x1 + 9, m.y1 + 24, 16, 9);
  sfx('boom'); sfx('crash');
  dmg.falls.push({ i: m.i, t: 0 });
}
/* обрушение: дом проседает и уходит в собственные обломки */
function drawFalls(dt) {
  for (let n = dmg.falls.length - 1; n >= 0; n--) {
    const f = dmg.falls[n], b = blocks[f.i], was = f.t; f.t += dt;
    if (!b) { dmg.falls.splice(n, 1); continue; }
    if (was <= 0 || !dmg.gone.has(f.i)) { dmg.gone.add(f.i); paintDamage(); boom(b.x + b.w / 2, b.top + b.h * .4, 8, 7); }
    const k = f.t / 1.1;
    if (k >= 1) { dmg.falls.splice(n, 1); continue; }
    g.save(); g.beginPath(); g.rect(b.x - 2, 0, b.w + 4, BASE - 2); g.clip();
    g.drawImage(nearBurnt, b.x - 1, 0, b.w + 2, BASE, b.x - 1 + Math.round(Math.sin(f.t * 60) * 1.5), Math.round(k * k * (b.h + 14)), b.w + 2, BASE);
    g.restore();
    if (Math.random() < dt * 22) part({ k: 'smoke', x: b.x + Math.random() * b.w, y: BASE - 6 - Math.random() * 10, vx: (Math.random() - .5) * 22, vy: -10 - Math.random() * 10, life: 1.4, r: 2 });
  }
}

function buildCity() {
  farL = mk(W, H); nearOk = mk(W, H); nearBurnt = mk(W, H); windows = []; roofs = []; blocks = [];
  const f = farL.getContext('2d');
  // дальний ряд: силуэты панелек, труба ТЭЦ и телевышка
  let x = -6, i = 0;
  while (x < W) {
    const w = 18 + hash(i) * 30 | 0, h = (BASE - 30) * (.3 + hash(i + 9) * .3) | 0;
    f.fillStyle = '#17142a'; f.fillRect(x, BASE - h, w, h);
    f.fillStyle = '#221d38'; f.fillRect(x, BASE - h, w, 2); f.fillRect(x + w - 3, BASE - h, 3, h);
    for (let yy = BASE - h + 5; yy < BASE - 4; yy += 5) for (let xx = x + 3; xx < x + w - 4; xx += 4) if (hash(xx * 7 + yy * 13) > .86) { f.fillStyle = hash(xx + yy) > .5 ? '#8a6a3c' : '#4d5f86'; f.fillRect(xx, yy, 1, 2); }
    x += w + (hash(i + 4) * 9 | 0); i++;
  }
  const tx = Math.round(W * .82), th = Math.min(BASE - 20, (BASE * .72) | 0), P = Pen(f);
  P.line(tx - 9, BASE, tx - 1, BASE - th, '#211c36', 2); P.line(tx + 9, BASE, tx + 1, BASE - th, '#211c36', 2);
  for (let k = 1; k < 9; k++) { const y = BASE - th * k / 9, s = 9 - 8 * k / 9; P.line(tx - s, y, tx + s, y - th / 18, '#211c36'); P.line(tx + s, y, tx - s, y - th / 18, '#211c36'); }
  P.line(tx, BASE - th, tx, BASE - th - 14, '#2b2444');

  const ok = nearOk.getContext('2d'), bad = nearBurnt.getContext('2d');
  const FH = 9, CW = 10, maxF = clamp(Math.floor((BASE - 40) / FH), 6, 16);
  const tones = [['#3b3947', '#2c2a37', '#4a4756'], ['#33384a', '#262a39', '#434960'], ['#453a42', '#342a32', '#574a52'], ['#3a3f42', '#2a2e31', '#4a5053']];
  x = -8 - (W < 260 ? 6 : 0); i = 0;
  while (x < W - 4) {
    const cols = 3 + (hash(i * 3 + 1) * (W > 300 ? 5 : 3) | 0), w = cols * CW + 5;
    const floors = Math.max(5, Math.round(maxF * (.52 + hash(i * 5 + 2) * .48)));
    const h = floors * FH + 9, top = BASE - h, tone = tones[(i + (hash(i) * 4 | 0)) % 4];
    for (const [c, burnt] of [[ok, false], [bad, true]]) {
      const Q = Pen(c), face = burnt ? '#1d161a' : tone[0], side = burnt ? '#130e12' : tone[1], lite = burnt ? '#2b2024' : tone[2];
      Q.R(x, top, w, h, face); Q.R(x + w - 4, top, 4, h, side); Q.R(x, top, 1, h, lite);
      Q.R(x - 1, top - 2, w + 2, 3, lite); Q.R(x - 1, top + 1, w + 2, 1, side);
      // крыша: будка лифта, антенны, тарелка
      const bx = x + 4 + (hash(i + 20) * (w - 20) | 0);
      Q.R(bx, top - 9, 11, 7, side); Q.R(bx - 1, top - 10, 13, 2, lite); Q.R(bx + 4, top - 7, 3, 5, '#100d16');
      for (let a = 0; a < 3; a++) { const ax = x + 3 + (hash(i * 9 + a) * (w - 8) | 0), ah = 5 + hash(a + i) * 9 | 0; Q.R(ax, top - 2 - ah, 1, ah, side); Q.R(ax - 2, top - 2 - ah, 5, 1, side); if (a) Q.R(ax - 1, top - ah + 1, 3, 1, side); }
      Q.ell(x + w - 9, top - 4, 3, 3, lite); Q.R(x + w - 9, top - 4, 1, 3, side);
      for (let fl = 0; fl < floors; fl++) {
        const wy = top + 4 + fl * FH;
        Q.R(x, wy + 6, w - 4, 1, side);                                     // швы панелей
        for (let cl = 0; cl < cols; cl++) {
          const wx = x + 3 + cl * CW, id = i * 977 + fl * 31 + cl;
          Q.R(wx - 2, wy - 3, 1, FH, side);
          const balcony = cl % 3 === 1 && fl < floors - 1;
          Q.R(wx, wy - 1, 6, 6, lite);
          const r = hash(id);
          let glass = '#14121f';
          if (!burnt && r > .66) glass = r > .93 ? '#8fb6e8' : r > .8 ? '#e9a64a' : '#c9813a';
          if (burnt) glass = '#08060a';
          Q.R(wx + 1, wy, 4, 4, glass);
          if (!burnt && r > .66) { Q.R(wx + 1, wy, 4, 1, '#ffd995'); if (r > .72 && r < .8) Q.R(wx + 1, wy + 1, 2, 3, '#7a3b33'); }
          Q.R(wx + 3, wy, 1, 4, burnt ? '#1a1216' : '#2a2733');
          if (balcony) {
            const bc = burnt ? '#241a1d' : ['#5b4f4a', '#465b66', '#6a5a3c', '#4f4a63'][(hash(id + 5) * 4) | 0];
            if (hash(id + 6) > .25) { Q.R(wx - 1, wy + 3, 8, 4, bc); Q.R(wx - 1, wy + 3, 8, 1, lite); Q.R(wx + 2, wy + 4, 1, 3, side); }
            else { Q.R(wx - 1, wy + 3, 8, 1, lite); for (let q = 0; q < 8; q += 2) Q.R(wx - 1 + q, wy + 4, 1, 3, lite); }
          }
          if (!burnt) windows.push({ b: i, x: wx + 1, y: wy, lit: r > .66, tv: r > .93, r: hash(id + 2), h: balcony ? 3 : 4 });
          else if (hash(id + 8) > .82) { for (let q = 0; q < 5; q++) Q.R(wx + q, wy - 3 - hash(id + q) * 3, 1, 4, '#0b0709'); }
        }
      }
      // подъезды
      for (let e = x + 9; e < x + w - 14; e += 30) { Q.R(e - 2, BASE - 11, 12, 2, lite); Q.R(e, BASE - 9, 8, 9, '#0d0a12'); Q.R(e + 1, BASE - 8, 3, 8, burnt ? '#1a0d0d' : '#2b2320'); if (!burnt) Q.R(e + 3, BASE - 13, 2, 2, '#ffd27a'); }
      if (i === 1 || (i === 3 && W > 300)) text(c, i === 1 ? 'PRAH' : 'GR4VE', x + 6, BASE - 20, burnt ? '#5a1410' : '#8e241c', 1, 'left', null);
      if (burnt) {  // проломы, трещины, рваная крыша
        for (let n = 0; n < 4; n++) {
          const hx = x + hash(i * 41 + n) * w, hy = n < 2 ? top - 1 : top + hash(i * 43 + n) * h * .7, s = 4 + hash(n + i * 3) * 8;
          c.globalCompositeOperation = 'destination-out';
          Q.poly([[hx - s, hy - 3], [hx - s * .3, hy + s * .5], [hx, hy + s * .2], [hx + s * .4, hy + s], [hx + s, hy - 3]], '#000');
          c.globalCompositeOperation = 'source-over';
          if (n >= 2) { let px = hx, py = hy + 3; for (let q = 0; q < 5; q++) { const nx = px + (hash(q + n * 9 + i) - .5) * 9, ny = py + 4 + hash(q * 3 + i) * 5; Q.line(px, py, nx, ny, '#070406'); px = nx; py = ny; } }
        }
      }
    }
    roofs.push({ x: x + w / 2, y: top, w, r: hash(i + 77) }); blocks.push({ x, w, h, top });
    x += w + 2 + (hash(i + 31) * (W > 300 ? 18 : 10) | 0); i++;
  }
  buildRuins();
}

function carSprite(col, dark, kind) {
  const bus = kind === 'bus', c = mk(bus ? 58 : 36, bus ? 22 : 16), x = ctx2(c), P = Pen(x);
  if (bus) {
    P.R(1, 2, 55, 15, col); P.R(1, 12, 55, 5, dark); P.R(3, 1, 51, 2, '#c9c2ae');
    for (let q = 4; q < 46; q += 9) { P.R(q, 4, 7, 6, '#e7b86a'); P.R(q + 2, 6, 3, 4, '#3b2a26'); }
    P.R(48, 4, 7, 10, '#9fc4e8'); P.R(54, 13, 2, 3, '#fff3b0');
  } else {
    P.poly([[1, 7], [8, 6], [11, 1], [24, 1], [29, 6], [35, 8], [35, 13], [1, 13]], col);
    P.R(1, 10, 34, 3, dark); P.poly([[11, 6], [13, 3], [17, 3], [17, 6]], '#9fc4e8'); P.poly([[19, 3], [23, 3], [26, 6], [19, 6]], '#7fa6cc');
    P.R(33, 9, 2, 2, '#fff3b0'); P.R(1, 9, 2, 2, '#ff3b2a'); P.R(17, 8, 3, 1, dark);
  }
  for (const wx of bus ? [11, 45] : [8, 27]) { P.ell(wx, bus ? 17 : 12.5, 4, 3.6, '#0a0810'); P.ell(wx, bus ? 17 : 12.5, 1.6, 1.6, '#77727f'); }
  outline(x, null, [150, 160, 220]);
  return c;
}
let carArt;
function resetTraffic() {
  carArt = carArt || [['#7d2b2b', '#4f1a1d'], ['#2f4a6b', '#1d2e45'], ['#8b8778', '#57544b'], ['#33523c', '#1f3326']].map(p => carSprite(p[0], p[1])).concat(carSprite('#8a6a24', '#5d4416', 'bus'));
  cars = [];
  const n = Math.max(4, Math.round(W / 62));
  for (let i = 0; i < n; i++) { const lane = i % 2, bus = i === 3; cars.push({ art: carArt[bus ? 4 : i % 4], lane, x: (i / n) * (W + 80) - 40 + hash(i) * 30, v: (lane ? -1 : 1) * (bus ? 20 : 28 + hash(i + 3) * 18), burn: 0, tilt: 0 }); }
  people = Array.from({ length: Math.round(W / 45) }, (_, i) => ({ x: hash(i + 50) * W, v: (hash(i + 60) > .5 ? 1 : -1) * (6 + hash(i) * 7), c: ['#4a3f55', '#3d4a52', '#5a3a34', '#2f2b3a'][i % 4], p: hash(i + 7) * 6 }));
}

/* вырезы и скругления экрана (чёлка, Dynamic Island, полоска «домой») */
const probe = document.createElement('i');
probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
dlg.appendChild(probe);
let safe = null;
const readSafe = () => { const s = getComputedStyle(probe); return { t: parseFloat(s.paddingTop) || 0, r: parseFloat(s.paddingRight) || 0, b: parseFloat(s.paddingBottom) || 0, l: parseFloat(s.paddingLeft) || 0 }; };
addEventListener('resize', () => { safe = null; });
addEventListener('orientationchange', () => { safe = null; });

/* сенсор или мышь: на ПК экранные кнопки не нужны */
const finePointer = window.matchMedia ? matchMedia('(hover: hover) and (pointer: fine)') : { matches: false };
let touchUI = !finePointer.matches;
function showPads() { const play = state === 'game' && touchUI; ui.l.hidden = ui.r.hidden = ui.fire.hidden = !play; dlg.style.cursor = state === 'game' && !touchUI ? 'crosshair' : ''; }
function setTouch(v) {
  if (touchUI === v) return;
  touchUI = v; input.left = input.right = input.fireHeld = false; showPads();
}

/* сколько места снизу оставить под кнопки, чтобы стрелок за ними не прятался */
function bottomReserve(vw, sc, x0, fw) {
  if (!touchUI) return 56;
  const vmin = Math.min(vw, dlg.clientHeight || innerHeight), big = vw >= 700 && vmin >= 700;
  const pad = big ? 104 : Math.min(80, vmin * .22), fire = big ? 116 : Math.min(88, vmin * .25);
  const padsRight = safe.l + 14 + pad * 2 + 26, fireLeft = vw - safe.r - 16 - fire;
  const under = padsRight > x0 * sc + 40 || fireLeft < (x0 + fw) * sc - 40;    // кнопки под игровым полем?
  return under ? Math.max(pad + 16, fire + 20) + safe.b + 9 * sc : 56;
}

function resize() {
  const vw = dlg.clientWidth || innerWidth, vh = dlg.clientHeight || innerHeight;
  const sc = Math.max(2, Math.round(Math.min(vw, vh) / (state === 'throne' ? 360 : 200)));
  const w = Math.ceil(vw / sc), h = Math.ceil(vh / sc);
  if (!safe) safe = readSafe();
  const fw = Math.min(w, Math.round(h * .85)), gy = h - Math.max(24, Math.ceil(bottomReserve(vw, sc, (w - fw) >> 1, fw) / sc));
  if (w === W && h === H && sc === SC && gy === GY && skyCalm) return;
  const old = { ...field };
  SC = sc; W = w; H = h; cv.width = W; cv.height = H; cv.style.width = W * SC + 'px'; cv.style.height = H * SC + 'px';
  g.imageSmoothingEnabled = false;
  GY = gy; BASE = GY - 14;
  field = { x0: (W - fw) >> 1, w: fw, gy: GY };
  const moon = [W * .22, Math.max(30, H * .13), clamp(H * .05, 12, 22)];
  skyCalm = sky(['#05040c', '#0a0a1c', '#12122c', '#1d1a3c', '#2e2248', '#43294b'], moon, '#e9e1c6', '#bdb49c');
  skyHell = sky(['#070205', '#170408', '#2e070a', '#4d0d0b', '#7a1c0c', '#a8340e'], moon, '#c2371f', '#8a1f16');
  stars = Array.from({ length: Math.round(W * H / 900) }, (_, i) => [hash(i) * W | 0, hash(i + 500) * BASE * .6 | 0, hash(i + 900) * 6]);
  clouds = Array.from({ length: 6 }, (_, i) => ({ x: hash(i + 3) * W, y: H * (.04 + hash(i + 13) * .3), s: .6 + hash(i + 23), v: 2 + hash(i + 33) * 4 }));
  buildCity(); resetTraffic(); initFire();
  if (game) {                                   // поворот телефона во время игры
    const map = x => field.x0 + (x - old.x0) / old.w * field.w, ky = field.gy / old.gy;
    game.f = field; game.x = map(game.x); game.lastX = map(game.lastX);
    for (const b of game.bombs) { b.x = map(b.x); b.bx = map(b.bx); b.y *= ky; b.vy *= ky; }
    game.rockets = [];
  }
}

/* ============ ОГОНЬ, ДЫМ, ЧАСТИЦЫ ============ */
const FIRE_COLS = (() => {
  const stops = [[0, 0, 0, 0, 0], [5, 40, 6, 6, 90], [10, 100, 14, 6, 200], [16, 180, 35, 6, 235], [23, 235, 100, 10, 250], [29, 255, 175, 30, 255], [33, 255, 228, 110, 255], [36, 255, 250, 220, 255]];
  const out = [];
  for (let i = 0; i <= 36; i++) { let a = 0; while (i > stops[a + 1][0]) a++; const p = stops[a], q = stops[a + 1], u = (i - p[0]) / (q[0] - p[0]); out.push([1, 2, 3, 4].map(k => lerp(p[k], q[k], u) | 0)); }
  return out;
})();
function Flame(w, h, decay, shape) {
  const c = mk(w, h), x = c.getContext('2d'), im = x.createImageData(w, h), buf = new Uint8Array(w * h);
  return {
    c, w, h, power: 36,
    tick() {
      for (let i = 0; i < w; i++) {
        const edge = shape ? clamp(1.25 - Math.abs(i - w / 2) / (w / 2), 0, 1) : 1;
        buf[(h - 1) * w + i] = Math.random() < edge ? this.power : this.power * edge * .5;
      }
      for (let y = 1; y < h; y++) for (let i = 0; i < w; i++) {
        const src = y * w + i, v = buf[src], r = Math.random() * 3 | 0;
        const dst = src - w + 1 - r;
        if (dst >= 0) buf[dst] = Math.max(0, v - (Math.random() * decay | 0));
      }
      const d = im.data;
      for (let i = 0; i < w * h; i++) { const col = FIRE_COLS[buf[i]]; d[i * 4] = col[0]; d[i * 4 + 1] = col[1]; d[i * 4 + 2] = col[2]; d[i * 4 + 3] = col[3]; }
      x.putImageData(im, 0, 0);
    }
  };
}
let ground, flames, fireAcc = 0, puffs;
function initFire() {
  ground = Flame(W, Math.min(64, H * .2 | 0), 3, false);
  flames = [Flame(30, 40, 3, true), Flame(22, 30, 4, true), Flame(16, 22, 5, true)];
  if (!puffs) puffs = [6, 11, 18].map(r => ['#15101a', '#241c24', '#3a2a2c'].map(col => {
    const c = mk(r * 2, r * 2), x = c.getContext('2d'); x.fillStyle = col;
    for (let j = 0; j < r * 2; j++) for (let i = 0; i < r * 2; i++) { const d = Math.hypot(i - r + .5, j - r + .5) / r; if (d < .72 || (d < 1 && (i + j) & 1)) x.fillRect(i, j, 1, 1); }
    return c;
  }));
}
function tickFire(dt) { fireAcc += dt; while (fireAcc > .045) { fireAcc -= .045; ground.tick(); flames.forEach(f => f.tick()); } }

let parts = [], shake = 0;
function part(p) { if (parts.length < 700) parts.push(Object.assign({ x: 0, y: 0, vx: 0, vy: 0, g: 0, t: 0, life: 1, r: 1 }, p)); }
function boom(x, y, n, size) {
  part({ k: 'ring', x, y, life: .35, r: size * 2.4 });
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = Math.random() * size * 5;
    part({ k: 'fire', x: x + Math.cos(a) * 3, y: y + Math.sin(a) * 3, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 6, life: .25 + Math.random() * .45, r: 1 + Math.random() * size * .5 }); }
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = 20 + Math.random() * size * 14;
    part({ k: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: 90, life: .3 + Math.random() * .6 }); }
  for (let i = 0; i < 4; i++) part({ k: 'smoke', x: x + (Math.random() - .5) * 8, y: y + (Math.random() - .5) * 8, vy: -8, vx: (Math.random() - .5) * 8, life: 1.1, r: size > 8 ? 1 : 0 });
}
const DISC = Pen(g);
function drawParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.t += dt;
    if (p.t >= p.life) { parts.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt;
    const u = p.t / p.life;
    if (p.k === 'smoke') { const s = puffs[p.r][u < .25 ? 2 : u < .5 ? 1 : 0]; g.globalAlpha = (game ? .42 : .75) * (1 - u) * Math.min(1, p.t * 4); g.drawImage(s, Math.round(p.x - s.width / 2), Math.round(p.y - s.height / 2)); }
    else if (p.k === 'fire') DISC.ell(p.x, p.y, p.r * (1 - u * .7) + .5, p.r * (1 - u * .7) + .5, u < .15 ? '#fff6c8' : u < .4 ? '#ffb526' : u < .7 ? '#e0440e' : '#66130c');
    else if (p.k === 'ring') { g.globalAlpha = 1 - u; const r = p.r * (.3 + u); for (let a = 0; a < 6.28; a += .18) { g.fillStyle = '#ffe7b0'; g.fillRect(p.x + Math.cos(a) * r | 0, p.y + Math.sin(a) * r | 0, 1, 1); } }
    else { g.globalAlpha = 1 - u * u; g.fillStyle = p.c || (u < .4 ? '#ffe28a' : '#ff6a1a'); g.fillRect(p.x | 0, p.y | 0, 1, p.s || 1); }
    g.globalAlpha = 1;
  }
}

/* ============ ГОРОД НА КАЖДОМ КАДРЕ ============ */
function drawCity(t, chaos, dt, quiet) {
  const gg = g;
  gg.drawImage(skyCalm, 0, 0);
  if (chaos > 0) { gg.globalAlpha = chaos; gg.drawImage(skyHell, 0, 0); gg.globalAlpha = 1; }
  for (const [x, y, p] of stars) if (Math.sin(t * 1.6 + p * 3) > -.6 && chaos < .5) { gg.fillStyle = p > 4 ? '#f4ead0' : '#77739a'; gg.fillRect(x, y, 1, 1); }
  for (const c of clouds) {
    const x = ((c.x + t * c.v * (1 + chaos * 4)) % (W + 90)) - 45;
    gg.globalAlpha = .5 + chaos * .35;
    const col = chaos > .5 ? '#1c090c' : '#231f40', s = c.s * 9;
    DISC.ell(x, c.y, s * 2.4, s * .38, col); DISC.ell(x - s, c.y - s * .25, s, s * .42, col); DISC.ell(x + s * .7, c.y - s * .3, s * 1.2, s * .5, col);
    gg.globalAlpha = .25; DISC.ell(x, c.y + s * .3, s * 2, s * .14, chaos > .5 ? '#c2451a' : '#6a5a86'); gg.globalAlpha = 1;
  }
  const hell = chaos > .5;
  gg.drawImage(farL, 0, 0);
  if (chaos > 0) {                                    // зарево за домами
    gg.globalAlpha = chaos * .8; gg.drawImage(ground.c, 0, 0, W, ground.h, 0, BASE - ground.h * 2.1, W, ground.h * 2.1);
    for (let i = 0; i < W / 55; i++) if (Math.random() < dt * 5) part({ k: 'smoke', x: hash(i + 8) * W, y: BASE - 40 - hash(i) * 40, vy: -14 - Math.random() * 8, vx: 5, life: 4 + Math.random() * 2, r: 2 });
    gg.globalAlpha = 1;
  }
  gg.drawImage(hell ? nearNow : nearOk, 0, 0);
  if (hell) drawFalls(dt);
  if (chaos <= .5) {
    for (const w of windows) {
      if (w.tv) { gg.fillStyle = Math.sin(t * 9 + w.r * 40) + Math.sin(t * 5.3 + w.r * 9) > .3 ? '#b8d8ff' : '#5d7cae'; gg.fillRect(w.x, w.y + 1, 4, w.h - 1); }
      else if (w.r > .985 && Math.sin(t * .7 + w.r * 900) > 0) { gg.fillStyle = w.lit ? '#14121f' : '#e9a64a'; gg.fillRect(w.x, w.y, 4, w.h); }
    }
  } else {
    for (const w of windows) if (w.r > .7 && !dmg.gone.has(w.b)) {
      const f = hash(Math.floor(t * 9) + w.r * 991);
      gg.fillStyle = f > .66 ? '#ffc23a' : f > .33 ? '#ef6a12' : '#a3200c'; gg.fillRect(w.x, w.y, 4, w.h);
      if (w.r > .9) { const fl = flames[2]; gg.drawImage(fl.c, w.x - 6, w.y - 17); }
    }
    for (let n = 0; n < roofs.length; n++) {
      const r = roofs[n];
      if (dmg.gone.has(n)) {                          // догорающие обломки
        gg.drawImage(flames[1].c, r.x - r.w * .4, BASE - 27); gg.drawImage(flames[2].c, r.x + r.w * .12, BASE - 24);
        if (Math.random() < dt * .5) part({ k: 'smoke', x: r.x, y: BASE - 22, vy: -15, vx: 7, life: 3, r: 1 });
        continue;
      }
      const fl = flames[r.r > .5 ? 0 : 1], s = r.w > 40 ? 1.3 : 1;
      gg.drawImage(fl.c, r.x - fl.w * s / 2 + (r.r - .5) * r.w * .5, r.y - fl.h * s + 6, fl.w * s, fl.h * s);
      gg.drawImage(flames[1].c, r.x - r.w * .45, r.y - 20);
      if (Math.random() < dt * (game ? .9 : 2.2)) part({ k: 'smoke', x: r.x, y: r.y - 26, vy: -16, vx: 7, life: 3.5, r: r.r > .5 ? 2 : 1 });
    }
  }
  // тротуар, дорога, ближняя обочина
  gg.fillStyle = '#2b2833'; gg.fillRect(0, BASE, W, 4); gg.fillStyle = '#48434f'; gg.fillRect(0, BASE, W, 1);
  gg.fillStyle = '#14121a'; gg.fillRect(0, BASE + 4, W, H - BASE - 4);
  gg.fillStyle = '#6d6652'; for (let x = 4; x < W; x += 22) gg.fillRect(x, GY - 1, 10, 1);
  gg.fillStyle = '#2b2833'; gg.fillRect(0, GY + 15, W, 2);
  for (let i = 0; i < W * .9; i++) { gg.fillStyle = i % 3 ? '#1d1a25' : '#0e0c13'; gg.fillRect(hash(i + 2000) * W | 0, BASE + 5 + hash(i + 3000) * (H - BASE - 6) | 0, 2, 1); }
  // фонари
  for (let x = 26, i = 0; x < W; x += 92, i++) {
    const on = chaos <= .5;
    if (on) { gg.globalAlpha = .09; Pen(gg).poly([[x + 7, BASE - 34], [x + 13, BASE - 34], [x + 28, BASE + 12], [x - 8, BASE + 12]], '#ffcf7a'); gg.globalAlpha = 1; }
    gg.fillStyle = '#0c0a12'; gg.fillRect(x, BASE - 36, 2, 40); gg.fillRect(x, BASE - 37, 11, 2);
    gg.fillStyle = on ? '#ffe2a0' : '#3a1a12'; gg.fillRect(x + 8, BASE - 35, 4, 2);
  }
  // пешеходы
  const run = chaos > .5;
  if (!game && !quiet) for (const p of people) {
    p.x += p.v * (run ? 4 : 1) * dt; if (p.x < -6) p.x = W + 6; if (p.x > W + 6) p.x = -6;
    const x = p.x | 0, y = BASE + 3, s = Math.sin(t * (run ? 18 : 7) + p.p) > 0 ? 1 : 0;
    gg.fillStyle = run ? '#0b070a' : p.c; gg.fillRect(x - 1, y - 8, 3, 5); gg.fillRect(x - 2 * s, y - 3, 1, 3); gg.fillRect(x + 2 * s, y - 3, 1, 3);
    gg.fillStyle = run ? '#0b070a' : '#a98a76'; gg.fillRect(x - 1, y - 11, 3, 3);
    if (run) { gg.fillStyle = '#0b070a'; gg.fillRect(x - 3, y - 11, 1, 4); gg.fillRect(x + 3, y - 11, 1, 4); }
  }
  // машины
  for (let lane = 0; lane < 2 && !quiet; lane++) for (const c of cars) {
    if (c.lane !== lane) continue;
    if (!run) { c.x += c.v * dt; if (c.x > W + 40) c.x = -70; if (c.x < -70) c.x = W + 40; }
    const y = (lane ? GY + 12 : GY - 2) - c.art.height, x = Math.round(c.x);
    gg.save(); gg.translate(x + c.art.width / 2, y + c.art.height / 2); if (c.v < 0) gg.scale(-1, 1); if (run) gg.rotate(c.tilt);
    gg.drawImage(c.art, -c.art.width / 2, -c.art.height / 2);
    if (!run) { gg.globalAlpha = .13; Pen(gg).poly([[c.art.width / 2 - 2, 2], [c.art.width / 2 + 30, -3], [c.art.width / 2 + 30, 10]], '#fff0b0'); gg.globalAlpha = 1; }
    else { gg.globalAlpha = .65; gg.fillStyle = '#0c0608'; gg.fillRect(-c.art.width / 2, -c.art.height / 2 + 2, c.art.width, c.art.height - 6); gg.globalAlpha = 1; }
    gg.restore();
    if (run) { const fl = flames[1]; gg.drawImage(fl.c, x + c.art.width / 2 - fl.w / 2, y - fl.h + 11); if (Math.random() < dt * 1.5) part({ k: 'smoke', x: x + 18, y: y - 12, vy: -12, vx: 5, life: 2.5, r: 1 }); }
  }
  if (chaos > 0) {
    gg.globalAlpha = chaos; gg.drawImage(ground.c, 0, H - ground.h + (game ? 14 : 4)); gg.globalAlpha = 1;
    if (Math.random() < dt * 30) part({ k: 'spark', x: Math.random() * W, y: H - 10, vx: (Math.random() - .3) * 20, vy: -30 - Math.random() * 50, life: 2 + Math.random() * 2 });
  }
}
function ignite() {
  for (const c of cars) c.tilt = (hash(c.x) - .5) * .25;
  for (let i = 0; i < 7; i++) setTimeout(() => { if (!dlg.open) return; boom(Math.random() * W, BASE - 10 - Math.random() * H * .3, 22, 9); shake = 5; sfx('boom'); }, i * 260);
}

/* ============ ЧЕЛОВЕК В ПРОТИВОГАЗЕ ============
   Маленькая модель по фото: противогаз, белая футболка с чёрным принтом, татуированные руки,
   нож, базука на плече, милитари-штаны и берцы. (0,0) — между подошвами, рост 98 единиц. */
const heroC = mk(10, 10), heroX = ctx2(heroC);
const BAYER = [-.375, .125, .375, -.125];
function ik(sx, sy, hx, hy, a, b, bend) {
  let dx = hx - sx, dy = hy - sy, d = Math.hypot(dx, dy) || 1;
  const dd = clamp(d, Math.abs(a - b) + .1, a + b - .1); dx *= dd / d; dy *= dd / d; d = dd;
  const u = (a * a - b * b + d * d) / (2 * d), v = Math.sqrt(Math.max(0, a * a - u * u)) * bend;
  return [sx + dx / d * u - dy / d * v, sy + dy / d * u + dx / d * v, sx + dx, sy + dy];
}
function drawHero(x, footY, k, o) {
  const cw = Math.ceil(110 * k) + 4, ch = Math.ceil(128 * k) + 4;
  if (heroC.width !== cw || heroC.height !== ch) { heroC.width = cw; heroC.height = ch; } else heroX.clearRect(0, 0, cw, ch);
  const P = Pen(heroX, Math.round(cw / 2), ch - 3, k), { R, poly, ell, cap, line } = P;
  const walk = o.walk != null ? Math.sin(o.walk * 9) : 0, bob = (o.bob || 0) + (o.walk != null ? -Math.abs(Math.cos(o.walk * 9)) * 2 : 0);
  const PANT = '#4d5537', PANT_D = '#343b27', CAMO = '#3a3020', CAMO_L = '#6a7048';
  const TEE = '#ddd7c9', TEE_M = '#a9a19a', TEE_D = '#716a72', INK = '#17121b';
  const SKIN = '#b4937f', SKIN_D = '#7d5d58', TAT = '#3b4252', RUB = '#201d28', RUB_L = '#4b4658';
  // ноги: штаны с камуфляжем и накладными карманами
  for (const s of [-1, 1]) {
    const lift = Math.max(0, walk * s) * 6, fx = s * 11, fy = -lift, kx = s * 9.5, ky = -28 - lift * .6;
    cap(s * 6, -45 + bob, kx, ky, 12, 10, s < 0 ? PANT : PANT_D); cap(kx, ky, fx, -15 + fy, 10, 9, s < 0 ? PANT : PANT_D);
    ell(s * 7, -37 + bob * .6, 2.6, 3.6, CAMO); ell(kx + s, ky + 6, 3, 2.2, s < 0 ? CAMO_L : CAMO); ell(s * 5.5, -27 - lift * .5, 2, 3, CAMO);
    R(kx + (s < 0 ? -6 : 1), -36 + bob * .6, 5, 7, PANT_D); R(kx + (s < 0 ? -6 : 1), -36 + bob * .6, 5, 1.5, CAMO_L);
    // берцы
    poly([[fx - 5, -17 + fy], [fx + 5, -17 + fy], [fx + 5.5, -6 + fy], [fx + 5.5 + (s > 0 ? 4 : 1), -4 + fy], [fx + 5.5 + (s > 0 ? 4 : 1), -1 + fy], [fx - 5.5 - (s < 0 ? 4 : 1), -1 + fy], [fx - 5.5 - (s < 0 ? 4 : 1), -4 + fy], [fx - 5.5, -6 + fy]], '#211a19');
    R(fx - 5, -17 + fy, 10, 2.5, '#4a3a30'); for (let q = -13; q < -5; q += 3) R(fx - 2.5, q + fy, 5, 1.2, '#8d8268');
    R(fx - 9 + (s > 0 ? 3 : 0), -1.5 + fy, 15, 2.5, '#0a080a'); R(fx - 3, -8 + fy, 1.5, 6, '#3d302a');
  }
  poly([[-13, -49 + bob], [13, -49 + bob], [12, -40 + bob], [3, -38 + bob], [0, -42 + bob], [-3, -38 + bob], [-12, -40 + bob]], PANT);
  R(-13, -49 + bob, 26, 4, '#251c15'); R(-3, -49 + bob, 6, 4, '#a39b8a'); R(-1.5, -48 + bob, 3, 2, '#251c15');
  // футболка с принтом
  const y = bob;
  poly([[-16, -73 + y], [-6, -77 + y], [6, -77 + y], [16, -73 + y], [14, -60 + y], [13, -48 + y], [-13, -48 + y], [-14, -60 + y]], TEE);
  poly([[-16, -73 + y], [-10, -75 + y], [-9, -48 + y], [-13, -48 + y], [-14, -60 + y]], TEE_D);
  poly([[-10, -75 + y], [-7, -76 + y], [-6, -48 + y], [-9, -48 + y]], TEE_M);
  poly([[9, -72 + y], [16, -73 + y], [14, -60 + y], [13, -48 + y], [10, -48 + y]], TEE_M);
  for (const [a, b, c, d] of [[-8, -72, -2, -69], [-5, -73, -3, -67], [8, -72, 2, -69], [5, -73, 3, -67], [-1, -73, 0, -66]]) line(a, b + y, c, d + y, INK);   // шипастый логотип
  R(-6, -70 + y, 12, 3, INK);
  poly([[-6, -66 + y], [6, -66 + y], [6, -55 + y], [-6, -55 + y]], INK);                                                                                   // картинка
  ell(-2.5, -62.5 + y, 2.5, 3, TEE_M); ell(2.5, -61 + y, 2.3, 2.8, TEE_M); R(-3.5, -63.5 + y, 1, 1, INK); R(1.5, -62 + y, 1, 1, INK);
  R(-4, -58 + y, 8, 1.5, TEE_M); line(5, -65 + y, 5, -56 + y, TEE, 1); R(-6, -53 + y, 12, 1.5, INK);
  R(-5, -77 + y, 10, 2, TEE_D);
  // голова в противогазе
  const hx = o.headX || 0, hy = -88 + bob * 1.4 + (o.headY || 0);
  R(hx - 5, hy + 8, 10, 8, SKIN_D);
  ell(hx, hy - 1, 11, 12.5, RUB);
  poly([[hx - 9, hy - 8], [hx - 5, hy - 13], [hx + 3, hy - 14], [hx + 9, hy - 9], [hx + 3, hy - 10], [hx - 3, hy - 9]], '#3b2f2e');                        // стриженые волосы
  line(hx - 11, hy - 3, hx - 4, hy - 9, RUB_L); line(hx + 11, hy - 3, hx + 4, hy - 9, RUB_L); line(hx, hy - 12, hx, hy - 7, RUB_L);                        // ремни
  for (const s of [-1, 1]) {
    ell(hx + s * 4.6, hy - 1, 4.4, 4.4, '#0c0a10'); ell(hx + s * 4.6, hy - 1, 3.3, 3.3, s > 0 ? '#7d7a8c' : '#565263');
    const ew = Math.max(3, 2 / k), eh = Math.max(2.4, 1.8 / k);                            // красные глаза не меньше 2 пикселей
    R(hx + s * 4.6 - ew / 2, hy - 1 - eh / 2, ew, eh, '#ff2f18');
    if (k > .7) { R(hx + s * 4.6 - .5, hy - 2, 1, 1, '#ffd9a0'); R(hx + s * 4.6 - 2.5, hy - 3.5, 1.5, 1.5, '#e8e6f0'); }
  }
  poly([[hx - 5, hy + 3], [hx + 5, hy + 3], [hx + 7, hy + 9], [hx + 3, hy + 13], [hx - 3, hy + 13], [hx - 7, hy + 9]], '#2b2735');
  ell(hx + 2, hy + 10, 4.8, 4.8, '#14111a'); ell(hx + 2, hy + 10, 3.4, 3.4, '#4b4658'); for (let q = -2; q <= 2; q += 2) R(hx - .5, hy + 10 + q, 5, .8, '#9a95aa');
  R(hx - 7, hy + 6, 2, 3, RUB_L);
  // базука на плече
  const rec = (o.kick || 0) * 4;
  const b0 = [17, -52 + bob + rec], b1 = [3 + 0, -112 + bob + rec];
  const bx = q => lerp(24, 16, q), byy = q => lerp(-50, -108, q) + bob + rec, seg = (q0, q1, w0, w1, c) => cap(bx(q0), byy(q0), bx(q1), byy(q1), w0, w1, c);
  seg(0, .12, 13, 9, '#242a1a'); seg(.1, .93, 9.5, 9.5, '#56603a'); line(bx(.12) - 3, byy(.12), bx(.92) - 3, byy(.92), '#86935c', 1.5); line(bx(.12) + 3, byy(.12), bx(.92) + 3, byy(.92), '#333a24', 2);
  for (const q of [.22, .5, .76]) seg(q, q + .035, 11, 11, '#1d2015');
  seg(.9, 1, 12, 13, '#2c321f'); ell(bx(1), byy(1), 4.5, 2.5, '#0b0c08');
  R(bx(.62) + 4, byy(.62) - 2, 4, 7, '#1d2015');                                                                                                            // прицел
  // правая (на экране) рука держит базуку
  cap(14, -71 + y, 23, -58 + y, 9.5, 8, TEE); cap(19, -64 + y, 23, -58 + y, 8, 7.5, SKIN); cap(23, -58 + y, 21, -63 + y + rec, 7, 6, SKIN);
  ell(22, -60 + y, 2.4, 2, TAT); ell(21, -66 + y + rec, 4, 4, SKIN); R(18, -67 + y + rec, 6, 1, SKIN_D);
  // левая рука с ножом, забитая тату
  const hand = o.hand || [-20, -50], [ex, ey, wx, wy] = ik(-15, -71 + y, hand[0], hand[1] + y, 17, 16, o.bend || 1);
  cap(-14, -72 + y, lerp(-14, ex, .55), lerp(-71 + y, ey, .55), 10, 9, TEE_M); cap(lerp(-14, ex, .5), lerp(-71 + y, ey, .5), ex, ey, 8, 7.5, TAT); cap(ex, ey, wx, wy, 7.5, 6, SKIN);
  for (const q of [.15, .4, .65]) ell(lerp(ex, wx, q), lerp(ey, wy, q), 2.4, 2.4, TAT);
  const a = o.knife == null ? -.25 : o.knife, dx = Math.cos(a), dy = Math.sin(a), at = (d, n) => [wx + dx * d - dy * n, wy + dy * d + dx * n];
  cap(...at(-5, 0), ...at(3, 0), 4, 4, '#15121a'); cap(...at(3.5, -4), ...at(3.5, 4), 2, 2, '#8d8899');
  poly([at(4, -3), at(20, -3), at(27, 0), at(21, 3), at(4, 3)], '#9aa4b8'); poly([at(4, -3), at(20, -3), at(27, 0), at(4, -.5)], '#f0f4fc');
  ell(wx, wy, 4.2, 4.2, SKIN); R(wx - 3, wy - .5, 6, 1, SKIN_D); R(wx - 3, wy + 2, 6, 1, SKIN_D);
  outline(heroX, o.hell ? [255, 110, 30] : [112, 130, 225], o.hell ? [255, 170, 60] : [255, 190, 105]);
  const ox = Math.round(x - cw / 2), oy = Math.round(footY - (ch - 3));
  g.globalAlpha = .45; DISC.ell(x, footY, 24 * k, 3.5 * k, '#000'); g.globalAlpha = 1;
  g.drawImage(heroC, ox, oy);
  const S = (px, py) => [ox + Math.round(cw / 2) + px * k, oy + ch - 3 + py * k];
  return { top: S(hx, hy - 15), throat: S(hx, -74 + bob), mouth: S(hx + 6, hy + 11), muzzle: S(16, -108 + bob), k };
}
const HERO_GAME = .36;   // рост в игре ≈ 35 пикселей сцены
/* в игре дуло базуки стоит ровно над точкой G.x */
function drawGunner(x, footY, t, moving, kick) {
  drawHero(x - 16 * HERO_GAME, footY, HERO_GAME, { t, hell: true, walk: moving ? t * 1.4 : null, kick, hand: [-20, -48] });
}

/* ============ БОМБЫ И РАКЕТЫ ============ */
let bombArt;
function bombSprite(heavy) {
  const w = heavy ? 19 : 15, h = heavy ? 27 : 22, c = mk(w, h), x = ctx2(c), P = Pen(x), m = w / 2, r = heavy ? 7 : 5;
  P.poly([[m - r, 1], [m - 2, 1], [m - 1, 8], [m - r + 1, 9]], '#5a4a3a'); P.poly([[m + r, 1], [m + 2, 1], [m + 1, 8], [m + r - 1, 9]], '#3c3128'); P.R(m - 1, 1, 2, 7, '#7b6a50');
  P.ell(m, h - r - 3, r, r + 3.5, heavy ? '#4b1b1b' : '#4c5248'); P.ell(m - r * .35, h - r - 4, r * .3, r, heavy ? '#8a3a30' : '#87907c'); P.ell(m + r * .5, h - r - 1, r * .35, r * .8, heavy ? '#2c0d10' : '#2e332c');
  P.poly([[m - r * .7, h - 4], [m + r * .7, h - 4], [m, h - 1]], '#c8301c'); P.R(m - r, h - r - 7, r * 2, 2, '#d9b23a');
  if (heavy) { P.ell(m, h - 11, 3.5, 3, '#e6ddc2'); P.R(m - 2, h - 9, 4, 2, '#e6ddc2'); P.R(m - 2, h - 12, 1, 2, '#200'); P.R(m + 1, h - 12, 1, 2, '#200'); }
  outline(x, [255, 120, 60], [255, 190, 90]);
  return c;
}
function drawBombs(G) {
  bombArt = bombArt || [bombSprite(false), bombSprite(true)];
  for (const b of G.bombs) {
    const s = bombArt[b.heavy ? 1 : 0], x = Math.round(b.x - s.width / 2), y = Math.round(b.y - s.height / 2 - 2);
    const danger = b.y > G.f.gy * .68;
    if (Math.random() < .5) part({ k: 'spark', x: b.x + (Math.random() - .5) * 3, y: y + 1, vy: -10, vx: 0, life: .35, c: Math.random() < .5 ? '#8d8794' : '#ff8a2a' });
    g.globalAlpha = .2; DISC.ell(b.x, b.y, s.width * .95, s.height * .75, '#ffd9a0'); g.globalAlpha = 1;
    g.drawImage(s, x, y);
    if (b.flash > 0) { g.globalAlpha = .7; DISC.ell(b.x, b.y, 8, 9, '#fff'); g.globalAlpha = 1; }
    if (Math.sin(b.age * (danger ? 30 : 9)) > 0) { g.fillStyle = '#ff2a1a'; g.fillRect(b.x | 0, y - 1, 2, 2); }
    if (danger && Math.sin(b.age * 20) > 0) { g.fillStyle = '#ff3b2a'; g.fillRect(Math.round(b.x) - 5, G.f.gy - 1, 11, 2); }
  }
  for (const r of G.rockets) {
    const x = Math.round(r.x), y = Math.round(r.y);
    g.fillStyle = '#d9d2bf'; g.fillRect(x - 1, y + 2, 3, 6); g.fillStyle = '#c8301c'; g.fillRect(x, y, 1, 2); g.fillRect(x - 1, y + 1, 3, 1); g.fillRect(x - 2, y + 6, 1, 3); g.fillRect(x + 2, y + 6, 1, 3);
    g.fillStyle = Math.random() < .5 ? '#fff1a8' : '#ff9a20'; g.fillRect(x - 1, y + 8, 3, 2 + Math.random() * 4 | 0);
    part({ k: 'spark', x: x + (Math.random() - .5) * 2, y: y + 11, vy: 20, life: .25, c: '#b9b0b8' });
  }
}

/* ============ ЯДЕРНЫЙ ГРИБ ============ */
function drawNuke(t, x) {
  const rise = 1 - Math.pow(1 - clamp((t - .15) / 3.4, 0, 1), 2.2);
  const capY = GY - 24 - rise * Math.min(GY * .6, H * .5), capR = 10 + rise * clamp(Math.min(W * .27, H * .2), 28, 80);
  const age = clamp(t / 4.5, 0, 1);
  const tone = heat => { heat = clamp(heat, 0, 1);
    return heat > .82 ? ['#e8701a', '#ffd24a', '#fff6c8'] : heat > .62 ? ['#a8290e', '#ef6a12', '#ffc23a'] : heat > .42 ? ['#5e1510', '#a8321a', '#ef7a1a'] : heat > .22 ? ['#2d1216', '#5e2620', '#a8421c'] : ['#1c141a', '#3a2a30', '#6a4038']; };
  g.globalAlpha = .22 * (1 - age * .5); DISC.ell(x, capY, capR * 1.9, capR * 1.4, '#ff7a1a'); g.globalAlpha = 1;
  const pf = [];
  for (let i = 0; i < 34; i++) {                                     // ножка
    const u = ((i / 34) + t * .35) % 1, y = lerp(GY, capY + capR * .2, u);
    const wdt = (.26 + Math.pow(Math.abs(u - .55), 2) * 1.3) * capR;
    pf.push([x + (hash(i) - .5) * wdt, y, capR * (.16 + hash(i + 5) * .1) + 2, .8 - age * .55 + hash(i + 9) * .25 - .1, 0]);
  }
  for (let i = 0; i < 30; i++) {                                     // основание
    const s = (hash(i + 40) - .5) * 2, spread = rise * W * .55 + 14;
    pf.push([x + s * spread, GY - 2 - hash(i + 41) * 9 * (1 - Math.abs(s)), 4 + hash(i + 42) * 9 * (1 - Math.abs(s) * .5), .75 - Math.abs(s) * .45 - age * .35, 1]);
  }
  for (let i = 0; i < 70; i++) {                                     // шляпка: клубы катятся
    const a = hash(i + 100) * 6.283 + t * (.5 + hash(i + 101) * .4), d = Math.sqrt(hash(i + 102));
    const px = x + Math.cos(a) * capR * d, py = capY + Math.sin(a) * capR * .5 * d - (1 - d) * capR * .18;
    pf.push([px, py, capR * (.17 + hash(i + 103) * .14), .95 - age * .7 - d * .25 + Math.max(0, Math.sin(a)) * .35, 2]);
  }
  pf.sort((a, b) => (a[4] - b[4]) || (a[1] - b[1]));
  for (const [px, py, r, heat] of pf) { const c = tone(heat); DISC.ell(px, py, r + 1, r + 1, c[0]); }
  for (const [px, py, r, heat] of pf) { const c = tone(heat); DISC.ell(px - r * .12, py - r * .16, r * .78, r * .72, c[1]); }
  for (const [px, py, r, heat] of pf) { if (hash(px * .37) > .45) continue; const c = tone(heat); DISC.ell(px - r * .25, py - r * .35, r * .35, r * .28, c[2]); }
  if (t < 2.2) {                                                      // ударная волна
    g.globalAlpha = 1 - t / 2.2; const r = t * W * .9;
    DISC.ell(x, GY, r, 3, '#fff1c4'); for (let a = 3.2; a < 6.25; a += .025) { g.fillStyle = '#ffdca0'; g.fillRect(x + Math.cos(a) * r | 0, GY + Math.sin(a) * r * .55 | 0, 2, 2); }
    g.globalAlpha = 1;
  }
  if (t < .9) { g.globalAlpha = t < .3 ? 1 : 1 - (t - .3) / .6; g.fillStyle = '#fffbe8'; g.fillRect(-8, -8, W + 16, H + 16); g.globalAlpha = 1; }
}

/* ============ ФИНАЛ: GRAVEHOUSE ============
   Иллюстрация gravehouse.webp раскрашивается по зонам в палитре игры и переводится в ту же пиксельную
   сетку, что и город. Координаты — в пикселях исходной картинки (809x1280). */
const artImg = new Image();
let artGray = null, artSpr = null, skullSpr = null, artKey = '', skullKey = '';
const SKULL = [[362, 712], [372, 704], [386, 700], [402, 701], [416, 705], [427, 713], [435, 723], [443, 732], [449, 743], [460, 749], [469, 759], [478, 771], [482, 783], [479, 794], [470, 805], [455, 812], [432, 815], [419, 815], [419, 824], [409, 834], [386, 836], [371, 831], [363, 819], [352, 817], [337, 812], [322, 801], [312, 790], [305, 775], [306, 764], [317, 751], [324, 739], [337, 728], [348, 722], [355, 715]];
const JAW = [[365, 803], [378, 798], [392, 801], [406, 799], [416, 804], [418, 815], [413, 825], [401, 832], [385, 833], [373, 828], [366, 817]];
const FIGURE = [[385, 352], [420, 358], [452, 398], [468, 465], [470, 505], [525, 540], [562, 615], [590, 690], [628, 762], [600, 845], [500, 852], [300, 852], [200, 842], [178, 762], [215, 690], [245, 620], [285, 540], [335, 500], [335, 470], [348, 420], [365, 375]];
const mirror = pts => pts.map(([x, y]) => [806 - x, y]);
const DAGGER = [[68, 522], [92, 522], [112, 600], [118, 690], [196, 682], [192, 730], [142, 732], [152, 900], [190, 1050], [200, 1120], [178, 1102], [138, 950], [112, 750], [40, 748], [38, 708], [104, 696], [90, 600]];
const RAMPS = [null,
  ['#14101e', '#2c2640', '#4e4664', '#80768e', '#bfb4c4'],   // 1 камень трона
  ['#1c0408', '#4a0a10', '#8e141a', '#d3261c', '#ff7a4a'],   // 2 кровь: пентаграмма, крест
  ['#100a14', '#251730', '#432d48', '#705066', '#ab8c92'],   // 3 мантия
  ['#040206', '#05030a', '#0b0712', '#171120', '#342a42'],   // 4 тьма под капюшоном
  ['#1e1314', '#4c3a30', '#8c7860', '#c4b290', '#f2e7c6'],   // 5 кость и руки
  ['#0d101a', '#2a334e', '#525f7c', '#8d9cb6', '#e4ecf8'],   // 6 сталь
  ['#12060a', '#3c161a', '#8c6c60', '#d9c9a8', '#f8eed2'],   // 7 буквы
  ['#120c14', '#2e2232', '#544458', '#7e6c7c', '#ab98a0']    // 8 ладони
].map(r => r && r.map(h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16))));
const ZONES = [
  [1, [[403, 70], [442, 140], [500, 224], [536, 222], [550, 158], [582, 320], [582, 430], [562, 445], [562, 720], [245, 720], [245, 445], [226, 428], [226, 320], [256, 160], [276, 224], [334, 222], [372, 140]]],
  [3, FIGURE],
  [4, [[372, 436], [396, 424], [426, 430], [442, 462], [438, 505], [420, 532], [400, 542], [381, 522], [366, 492], [363, 460]]],
  [6, DAGGER], [6, mirror(DAGGER)],
  [7, [[55, 815], [120, 785], [215, 805], [300, 800], [318, 838], [480, 838], [515, 800], [640, 790], [735, 820], [740, 900], [720, 975], [640, 1005], [500, 1015], [250, 1015], [120, 990], [55, 930]]],
  [2, [[250, 1052], [330, 1040], [370, 1012], [442, 1012], [478, 1042], [545, 1062], [545, 1098], [440, 1110], [440, 1150], [495, 1180], [405, 1232], [305, 1182], [348, 1150], [348, 1102], [250, 1096]]],
  [8, SKULL],
  [5, [[350, 718], [362, 710], [374, 703], [388, 700], [402, 701], [418, 706], [429, 715], [438, 727], [442, 742], [437, 756], [433, 774], [420, 779], [405, 772], [393, 768], [380, 774], [362, 779], [351, 768], [344, 755], [346, 736]]],
  [5, JAW]
];
function loadGray() {
  if (artGray) return artGray;
  if (!artImg.complete || !artImg.naturalWidth) return null;
  const c = mk(809, 1280), x = ctx2(c); x.drawImage(artImg, 0, 0);
  const d = x.getImageData(0, 0, 809, 1280).data; artGray = new Uint8Array(809 * 1280);
  for (let i = 0; i < artGray.length; i++) artGray[i] = d[i * 4];
  return artGray;
}
/* кусок иллюстрации (x0,y0,w0,h0) в масштабе sc: усредняем пиксели и красим по зонам */
function paintArt(x0, y0, w0, h0, sc, keep) {
  const src = loadGray(); if (!src) return null;
  const w = Math.max(1, Math.round(w0 * sc)), h = Math.max(1, Math.round(h0 * sc));
  const ids = mk(w, h), ic = ctx2(ids), P = Pen(ic, -x0 * sc, -y0 * sc, sc);
  for (const [id, pts] of ZONES) P.poly(pts, `rgb(${id * 30},0,0)`);
  P.ell(403, 268, 46, 46, 'rgb(60,0,0)');                       // пентаграмма
  const mask = keep ? (() => { const m = mk(w, h), mc = ctx2(m); keep(Pen(mc, -x0 * sc, -y0 * sc, sc), mc); return mc.getImageData(0, 0, w, h).data; })() : null;
  const zone = ic.getImageData(0, 0, w, h).data;
  const out = mk(w, h), oc = ctx2(out), im = oc.createImageData(w, h), d = im.data, step = 1 / sc;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (mask && mask[i * 4 + 3] < 120) continue;
    let sum = 0, n = 0, top = 0;
    for (let v = Math.floor(y0 + y * step); v < y0 + (y + 1) * step && v < 1280; v++)
      for (let u = Math.floor(x0 + x * step); u < x0 + (x + 1) * step && u < 809; u++) { const q = src[v * 809 + u]; sum += q; n++; if (q > top) top = q; }
    if (!n) continue;
    const lum = clamp(((sum / n * .8 + top * .2) / 255 - .08) * 1.35, 0, 1);
    let id = Math.round(zone[i * 4] / 30);
    if (!id) { if (lum < .34) continue; id = 1; }
    let ramp = RAMPS[id];
    if (id === 7 && (y0 + y * step - 945) / 60 > BAYER[(y & 1) * 2 + (x & 1)] + .5) ramp = RAMPS[2];   // кончики букв в крови
    const lv = id === 7 ? (top > 190 && lum > .3 ? 4 : lum > .2 ? 2 : 0) : clamp(Math.round(lum * 4 + BAYER[(y & 1) * 2 + (x & 1)] * .7), 0, 4);
    const col = ramp[lv];
    d[i * 4] = col[0]; d[i * 4 + 1] = col[1]; d[i * 4 + 2] = col[2]; d[i * 4 + 3] = 255;
  }
  oc.putImageData(im, 0, 0);
  outline(oc, [139, 209, 63], [255, 110, 40]);
  return out;
}
function skullSprites(sc) {
  const key = sc.toFixed(3);
  if (key !== skullKey) {
    const upper = paintArt(298, 694, 192, 156, sc, (P, c) => { P.poly(SKULL, '#000'); c.globalCompositeOperation = 'destination-out'; P.poly(JAW, '#000'); c.globalCompositeOperation = 'source-over'; });
    const jaw = paintArt(298, 694, 192, 156, sc, P => P.poly(JAW, '#000'));
    if (!upper) return null;
    skullSpr = { upper, jaw }; skullKey = key;
  }
  return skullSpr;
}
/* череп с руками; центр (393,768) попадает в (cx,cy), zoom — доля от готового размера sc */
function drawSkull(cx, cy, sc, zoom, drop, t, gx = 0, gy = 0) {
  const sp = skullSprites(sc); if (!sp) return;
  const k = sc * zoom, X = v => cx + (v - 393) * k, Y = v => cy + (v - 768) * k;
  const w = Math.round(sp.upper.width * zoom), h = Math.round(sp.upper.height * zoom), x = Math.round(X(298)), y = Math.round(Y(694));
  Pen(g, cx - 393 * k, cy - 768 * k, k).poly(SKULL, '#08040a');
  g.drawImage(sp.upper, x, y, w, h);
  g.drawImage(sp.jaw, x, y + Math.round(drop), w, h);
  const fl = 1 + Math.sin(t * 9) * .15 + (drop > 1 ? .4 : 0);
  const look = Math.min(1, Math.hypot(gx, gy));
  for (const [ex0, ey0] of [[371, 735], [411, 736]]) {
    if (look > .02) DISC.ell(X(ex0), Y(ey0), 12 * k, 11 * k, '#07040a');          // пустая глазница, по которой ходит огонёк
    const ex = ex0 + gx * 8, ey = ey0 + gy * 6;
    g.globalAlpha = .3; DISC.ell(X(ex), Y(ey), (10 - look * 4) * k * fl, (9 - look * 4) * k * fl, '#4fae18'); g.globalAlpha = 1;
    DISC.ell(X(ex), Y(ey), Math.max(1, (3 + look) * k * fl), Math.max(1, (3 + look) * k * fl), '#8bd13f'); g.fillStyle = '#f2ffd8'; g.fillRect(X(ex) - 1 | 0, Y(ey) - 1 | 0, 2, 2);
  }
}
function drawFinale(st, t, dt) {
  tickFire(dt);
  drawCity(t + 40, 1, dt, true);                                   // тот же горящий город, что и в игре
  drawParts(dt);
  g.globalAlpha = .58; g.fillStyle = '#07030a'; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
  const s = Math.min(W / 738, (H - 8) / 1215), x = Math.round((W - 809 * s) / 2), y = Math.round((H - 1215 * s) / 2 - 28 * s);
  const X = v => x + v * s, Y = v => y + v * s;
  if (artKey !== s.toFixed(4)) { const a = paintArt(0, 0, 809, 1280, s); if (a) { artSpr = a; artKey = s.toFixed(4); } }
  if (!artSpr) return;
  const rise = clamp(t / 2.8, 0, 1), lift = Math.round(Math.pow(1 - rise, 3) * H * .22);
  // кровавая луна за троном и молнии
  for (const [r, col, a] of [[330, '#3a060c', .55], [270, '#6a0f14', .75], [215, '#99201a', .9]]) { g.globalAlpha = a * rise; DISC.ell(X(403), Y(330) + lift, r * s, r * s, col); }
  g.globalAlpha = 1;
  const bolt = Math.floor((t - 2.8) / 2.7), bt = (t - 2.8) - bolt * 2.7;
  if (t > 2.8 && bt < .45 && (bt < .12 || bt > .2)) {
    g.globalAlpha = .22; g.fillStyle = '#8a6cd8'; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
    let lx = W * (bolt % 2 ? .85 : .13), ly = 0; const Q = Pen(g);
    for (let i = 0; i < 9; i++) { const nx = lx + (hash(bolt * 17 + i) - .5) * 22, ny = ly + Y(620) / 9; Q.line(lx, ly, nx, ny, '#e8deff'); lx = nx; ly = ny; }
  }
  if (rise < 1) {                                               // картинка проявляется пиксельными блоками
    const block = 4, need = rise * 1.35;
    for (let by = 0; by < artSpr.height; by += block) for (let bx = 0; bx < artSpr.width; bx += block)
      if (hash(bx * 3.1 + by * 7.7) * .55 + by / artSpr.height * .8 < need) g.drawImage(artSpr, bx, by, block, block, x + bx, y + lift + by, block, block);
  } else {
    g.drawImage(artSpr, x, y);
    if (Math.sin(t * 1.7) > .35) {                              // дыхание фигуры
      g.save(); g.beginPath(); [[385, 352], [455, 400], [478, 500], [540, 590], [480, 640], [325, 640], [265, 580], [335, 500], [348, 420]].forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))); g.clip();
      g.drawImage(artSpr, x, y - 1); g.restore();
    }
  }
  const eyes = clamp((t - 3.2) / .8, 0, 1) * (Math.sin(t * .9) > .985 ? .2 : 1);      // в капюшоне загораются глаза
  for (const ex of [377, 412]) { g.globalAlpha = .35 * eyes; DISC.ell(X(ex), Y(466), 22 * s, 18 * s, '#4fae18'); g.globalAlpha = eyes; g.fillStyle = '#c8ff8a'; g.fillRect(Math.round(X(ex)) - 1, Math.round(Y(466)) - 1, 2, 2); }
  g.globalAlpha = 1;
  if (t > 3) { g.globalAlpha = Math.max(0, .25 + Math.sin(t * 3.2) * .25); DISC.ell(X(403), Y(268), 56 * s, 56 * s, '#ff2410'); g.globalAlpha = 1; }
  const gl = ((t - 3) % 3.4) / 1.1;                             // блик по клинкам
  if (t > 3 && gl < 1) for (const [x1, y1, x2, y2] of [[80, 545, 193, 1105], [726, 545, 613, 1105]]) { const bx = Math.round(X(lerp(x1, x2, gl))), by = Math.round(Y(lerp(y1, y2, gl))); g.fillStyle = '#fff'; g.fillRect(bx - 3, by, 7, 1); g.fillRect(bx, by - 3, 1, 7); g.fillRect(bx - 1, by - 1, 3, 3); }
  if (t > 3) {                                                  // паутина поблёскивает, капает кровь
    g.fillStyle = '#fff'; for (let i = 0; i < 6; i++) { const q = Math.floor(t * 4 + i * .37); g.fillRect(Math.round(X(335 + hash(q + i * 5) * 140)), Math.round(Y(370 + hash(q * 13 + i) * 320)), 1, 1); }
    [[352, 505], [447, 520], [268, 700], [545, 705], [150, 992], [335, 1015], [520, 995], [668, 965], [282, 1098], [515, 1095]].forEach(([dx, dy], i) => {
      const u = (t * .55 + hash(i + 3)) % 1; g.fillStyle = '#c3121a';
      if (u < .55) g.fillRect(Math.round(X(dx)), Math.round(Y(dy)), 1, 1 + u * 7 | 0); else g.fillRect(Math.round(X(dx)), Math.round(Y(dy) + (u - .55) ** 2 * 120 + 3), 1, 2);
    });
  }
  // выживший с базукой стоит у подножия трона
  if (rise >= 1 && t < 5.2) drawHero(Math.min(W - 24, X(690)), Math.min(H - 3, Y(1245)), HERO_GAME, { t, hell: true, hand: [-20, -48] });
  // череп отрывается от колен, подносится к зрителю и спрашивает
  st.yn = null;
  if (t >= 5.2) {
    const z = clamp((t - 5.2) / 1.7, 0, 1), ez = z * z * (3 - 2 * z);
    const wide = W > H, low = wide && H < 260;                             // телефон боком: череп меньше и выше
    const big = Math.min(W / 178, H * (low ? .4 : .46) / 140);
    const ans = st.answer, since = ans ? t - st.at : 0, laugh = ans === 'no' && since < 4.2;
    const dir = ans === 'yes' ? -1 : ans === 'no' ? 1 : 0;
    st.gaze = (st.gaze || 0) + (dir - (st.gaze || 0)) * Math.min(1, dt * 5);
    const cx = lerp(X(393), W / 2 + st.gaze * 6 * big, ez);
    const cy = lerp(Y(768), H * (!wide ? .44 : low ? .36 : .4), ez) + (z >= 1 ? Math.round(Math.sin(t * 1.5) * 2) : 0) - (laugh && since < 2 ? Math.round(Math.abs(Math.sin(since * 14)) * 4) : 0);
    g.globalAlpha = .72 * ez; g.fillStyle = '#04020a'; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
    const talking = laugh || st.talkUntil > t, drop = talking ? (Math.max(0, Math.sin(t * 17)) * 7 + Math.max(0, Math.sin(t * 29)) * 3) * big * (laugh && since < 2 ? 1.6 : 1) : 0;
    g.globalAlpha = .1 * ez + (talking ? .07 : 0); DISC.ell(cx, cy, 108 * big * ez, 96 * big * ez, '#4fae18'); g.globalAlpha = 1;
    drawSkull(cx, cy, big, lerp(s / big, 1, ez), drop, t, st.gaze, wide ? 0 : Math.abs(st.gaze));

    // где стоят YES (слева) и NO (справа)
    const sl = (safe ? safe.l : 0) / SC, sr = (safe ? safe.r : 0) / SC, sb = (safe ? safe.b : 0) / SC;
    const ws = clamp(Math.round(Math.min(W, H) / 62), 2, 4), bw = Math.max(textW('YES', ws) + 14, Math.ceil(64 / SC)), bh = Math.max(7 * ws + 12, Math.ceil(52 / SC));
    let yx, nx, by;
    if (wide) { yx = Math.max(sl + bw / 2 + 4, Math.min(W * .18, W / 2 - 92 * big - bw / 2 - 6)); nx = Math.min(W - sr - bw / 2 - 4, Math.max(W * .82, W / 2 + 92 * big + bw / 2 + 6)); by = H * .48; }
    else { yx = W * .23; nx = W * .77; by = Math.min(H * .82, H - bh / 2 - sb - 10); }

    // вопрос (или прощальные слова) печатается по буквам
    const msg = ans === 'no' ? CFG.farewell : CFG.question, from = ans === 'no' ? st.at + 1.3 : 7.2;
    if (t >= from && ans !== 'yes') {
      const lines = wrap(msg, Math.min(Math.floor((W - 12) / 6), low ? 52 : 26)), cw = Math.max(...lines.map(l => textW(l, 1)));
      const y0 = Math.round(wide ? H - lines.length * 11 - 6 - sb : Math.min(cy + 88 * big, by - bh / 2 - lines.length * 11 - 8));
      g.globalAlpha = .88; g.fillStyle = '#0a0508'; g.fillRect(W / 2 - cw / 2 - 5, y0 - 5, cw + 10, lines.length * 11 + 7); g.globalAlpha = 1;
      let chars = Math.floor((t - from) * 18);
      lines.forEach((l, i) => { text(g, l.slice(0, Math.max(0, chars)), W / 2 - textW(l, 1) / 2, y0 + i * 11, '#c8f59a', 1); chars -= l.length + 1; });
    }
    // YES / NO набираются печатными буквами
    const typed = Math.floor((t - 9.3) / .16);
    if (typed > 0) {
      const word = (label, x, n, mine) => {
        const on = !ans || ans === mine, x0 = Math.round(x - bw / 2), y0 = Math.round(by - bh / 2);
        g.globalAlpha = on ? 1 : .2;
        g.fillStyle = '#0a0508'; g.fillRect(x0, y0, bw, bh);
        g.fillStyle = ans === mine ? '#c8f59a' : '#d8cfb4'; g.fillRect(x0, y0, bw, 1); g.fillRect(x0, y0 + bh - 1, bw, 1); g.fillRect(x0, y0, 1, bh); g.fillRect(x0 + bw - 1, y0, 1, bh);
        text(g, label.slice(0, Math.max(0, n)), Math.round(x - textW(label, ws) / 2), Math.round(by - 3.5 * ws), ans === mine ? '#c8f59a' : '#f4ead0', ws, 'left', '#3a0503');
        g.globalAlpha = 1;
      };
      word('YES', yx, typed, 'yes'); if (typed > 3) word('NO', nx, typed - 3, 'no');
    }
    st.yn = { yes: [yx, by, bw, bh], no: [nx, by, bw, bh], ready: typed >= 5 };
  }
  if (t < .8) { g.globalAlpha = 1 - t / .8; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
}
/* экран блокировки: тот же череп из иллюстрации */
function drawSealed(t, left) {
  g.drawImage(skyHell, 0, 0); g.globalAlpha = .7; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
  g.globalAlpha = .5; DISC.ell(W / 2, H * .34, W * .3, W * .3, '#5a0d12'); g.globalAlpha = 1;
  drawSkull(W / 2, H * .34, Math.min(W * .8 / 182, H * .36 / 140), 1, 0, t);
  text(g, 'THE GRAVE IS SEALED', W / 2, H * .57, '#d3261c', 1, 'center');
  text(g, mmss(Math.ceil(left / 1000)), W / 2, H * .57 + 16, '#f4ead0', 3, 'center');
}

/* ============ ЗВУК ============ */
let audio = null, audioBad = false, actx = null, noiseBuf = null, master = null;
let muted = false; try { muted = localStorage.getItem('prah_mute') === '1'; } catch (e) {}
/* звук выключен — молчат музыка, взрывы и голос черепа; игра идёт по своим часам и не замечает */
function applyMute() {
  if (audio && audioWanted) audio.muted = muted;
  if (master) master.gain.value = muted ? 0 : 1;
  if (muted && window.speechSynthesis) speechSynthesis.cancel();
  if (ui.snd) { ui.snd.classList.toggle('off', muted); ui.snd.setAttribute('aria-pressed', String(muted)); ui.snd.setAttribute('aria-label', muted ? 'Turn sound on' : 'Turn sound off'); }
}
function initAudio() {
  if (!audio) {
    audio = new Audio(); audio.preload = 'auto';
    audio.addEventListener('error', () => { audioBad = true; });
    audio.src = CFG.music;
  }
  audioWanted = false;
  audio.muted = true;                       // «разблокировка» звука по клику (iOS)
  const p = audio.play();
  if (p) p.then(() => { if (!audioWanted) { audio.pause(); audio.currentTime = 0; } audio.muted = muted; }).catch(() => { audio.muted = muted; });
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    actx.resume();
    if (!master) { master = actx.createGain(); master.gain.value = muted ? 0 : 1; master.connect(actx.destination); }
    if (!noiseBuf) { noiseBuf = actx.createBuffer(1, actx.sampleRate * 2, actx.sampleRate); const d = noiseBuf.getChannelData(0); let last = 0; for (let i = 0; i < d.length; i++) { last = (last + (Math.random() * 2 - 1) * .25) * .96; d[i] = last * 2 + (Math.random() * 2 - 1) * .3; } }
  } catch (e) { actx = null; }
}
let audioWanted = false;
function startMusic() { audioWanted = true; if (!audio || audioBad) return; try { audio.currentTime = 0; } catch (e) {} audio.muted = muted; const p = audio.play(); if (p) p.catch(() => {}); }
function stopMusic() { audioWanted = false; if (audio) audio.pause(); }
function sfx(kind) {
  if (!actx) return;
  const P = { fire: [1800, 600, .22, .12, 'bandpass'], boom: [900, 60, .6, .35, 'lowpass'], hit: [2500, 1200, .1, .15, 'bandpass'], nuke: [600, 30, 4.5, 1, 'lowpass'], crash: [500, 45, 1.6, .6, 'lowpass'], laugh: [700, 450, .11, .35, 'bandpass'] }[kind];
  const now = actx.currentTime, src = actx.createBufferSource(), f = actx.createBiquadFilter(), v = actx.createGain();
  src.buffer = noiseBuf; src.loop = true; f.type = P[4]; f.Q.value = kind === 'laugh' ? 6 : 1;
  f.frequency.setValueAtTime(P[0], now); f.frequency.exponentialRampToValueAtTime(P[1], now + P[2]);
  v.gain.setValueAtTime(P[3], now); v.gain.exponentialRampToValueAtTime(.001, now + P[2]);
  src.connect(f); f.connect(v); v.connect(master); src.start(now, Math.random()); src.stop(now + P[2]);
}
function speak(line) {
  try {
    const s = window.speechSynthesis; if (!s || muted) return false;
    s.cancel();
    const u = new SpeechSynthesisUtterance(line);
    u.lang = 'en-US'; u.pitch = .1; u.rate = .82; u.volume = 1;
    const v = s.getVoices().find(v => /^en/i.test(v.lang) && /daniel|george|david|male|fred|alex/i.test(v.name) && !/female/i.test(v.name));
    if (v) u.voice = v;
    u.onend = () => { if (state === 'throne') scene.talkUntil = stateT; };
    s.speak(u); return true;
  } catch (e) { return false; }
}

/* ============ ПОПЫТКИ И БЛОКИРОВКА ============ */
const KEY = 'prah_tries';
let mem = { used: 0, until: 0 };
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || mem; } catch (e) { return mem; } };
const save = v => { mem = v; try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} };
function lockLeft() { const s = load(); if (!s.until) return 0; const left = s.until - Date.now(); if (left <= 0) { save({ used: 0, until: 0 }); return 0; } const max = CFG.lockSec * 1000; if (left > max) { save({ used: s.used, until: Date.now() + max }); return max; } return left; }
function useTry() { const s = load(); s.used = (s.used || 0) + 1; if (s.used >= CFG.tries) s.until = Date.now() + (CFG.duration + CFG.lockSec) * 1000; save(s); }
function endTry() { const s = load(); if ((s.used || 0) >= CFG.tries) save({ used: s.used, until: Date.now() + CFG.lockSec * 1000 }); }
const triesLeft = () => Math.max(0, CFG.tries - (load().used || 0));

/* ============ СОСТОЯНИЯ ============ */
let state = 'off', stateT = 0, game = null, scene = {}, raf = 0, last = 0, paused = false, banner = { t: 9, s: '' };
const input = { left: false, right: false, fireHeld: false, fireDown: false };
let kickL = 0, moveT = 0, musicStall = 0, lastCT = 0, played = 0, seekWait = 0;

function setState(s) {
  state = s; stateT = 0;
  showPads();
  ui.yes.hidden = ui.no.hidden = true;
  if (s !== 'intro') ui.skip.hidden = true;
  if (ui.snd) ui.snd.hidden = !(s === 'intro' || s === 'game' || s === 'nuke' || s === 'throne');
}

function open() {
  if (dlg.open) return;
  if (!artImg.src) artImg.src = 'gravehouse.webp';
  try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) {}   // айфон разрешает голос только после касания
  dlg.showModal(); safe = null; document.documentElement.style.overflow = 'hidden'; game = null; parts = []; shake = 0; paused = false; scene = {}; resetDamage();
  skyCalm = null; resize();
  if (lockLeft() > 0) setState('locked');
  else {
    initAudio(); setState('intro');
    let seen = false; try { seen = !!localStorage.getItem('prah_seen'); } catch (e) {}
    ui.skip.hidden = !seen;
  }
  last = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
}
function close() { if (dlg.open) dlg.close(); }
dlg.addEventListener('close', () => {
  cancelAnimationFrame(raf); stopMusic(); if (window.speechSynthesis) speechSynthesis.cancel();
  if (state === 'game' || state === 'nuke' || state === 'dead') endTry();
  state = 'off'; game = null; dlg.style.cursor = ''; dlg.classList.remove('burning'); ui.x.hidden = false; document.documentElement.style.overflow = ''; input.left = input.right = input.fireHeld = input.fireDown = false;
  [ui.l, ui.r, ui.fire].forEach(b => b.classList.remove('on'));
});

function startGame() {
  useTry();
  const d = audio ? audio.duration : 0;
  game = newGame(field, d > CFG.duration * .9 && d < CFG.duration * 1.1 ? d : CFG.duration);
  parts = parts.filter(p => p.k !== 'spark'); banner = { t: 0, s: 'STAGE I' }; resetDamage();
  setState('game'); startMusic(); musicStall = 0; lastCT = 0; played = 0; seekWait = 0;
  try { localStorage.setItem('prah_seen', '1'); } catch (e) {}
}

/* ============ КАДРЫ ============ */
const T_WALK = 4.5, T_LAUGH = 6.6, T_KNIFE = 13.4, T_FIRE = 16.4;
let laughBeat = -1, fired = false;
function frameIntro(dt) {
  const t = stateT;
  if (t < dt * 1.5) { fired = false; laughBeat = -1; resetTraffic(); }
  tickFire(dt);
  if (t >= T_FIRE && !fired) { fired = true; ignite(); startGame(); return frameGame(0); }
  drawCity(t, 0, dt);
  drawIntroMan(t);
  drawParts(dt);
  if (t < 1.2) { g.globalAlpha = 1 - t / 1.2; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
}
const heroK = () => clamp(H * .138 / 98, .435, .67);   // крохотный человечек
function drawIntroMan(t) {
  if (t < T_WALK) return;
  const k = heroK(), feet = Math.min(H - 4, GY + 14);
  const inU = clamp((t - T_WALK) / (T_LAUGH - T_WALK), 0, 1);
  const x = lerp(-40 * k, W / 2, inU);
  const o = { t, hand: [-20, -50] };
  g.globalAlpha = .3 * inU; g.fillStyle = '#05030a'; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
  g.globalAlpha = .12 * inU; DISC.ell(x, feet - 50 * k, 52 * k, 66 * k, '#c3121a'); g.globalAlpha = 1;
  if (inU < 1) o.walk = (t - T_WALK) * .9;
  else if (t < T_KNIFE) {                                          // смеётся
    const u = t - T_LAUGH, ha = Math.max(0, Math.sin(u * 13));
    o.bob = -ha * 3; o.headY = -ha * 2; o.headX = Math.sin(u * 4) * 2.5; o.hand = [-22, -52 - ha * 6]; o.knife = -.5 - ha * .5;
    const beat = Math.floor(u * 4.1); if (beat !== laughBeat && u < 5.8) { laughBeat = beat; sfx('laugh'); }
  } else {                                                          // нож к горлу
    const u = t - T_KNIFE, ease = v => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
    const raise = ease(u / .8), sweep = ease((u - 1.15) / .6), down = ease((u - 2.35) / .6);
    let gx = lerp(-20, -7, raise), gy = lerp(-50, -74, raise), a = lerp(-.25, -.02, raise);
    gx = lerp(gx, -27, sweep); a = lerp(a, .12, sweep);
    gx = lerp(gx, -20, down); gy = lerp(gy, -50, down); a = lerp(a, -.25, down);
    o.hand = [gx, gy]; o.knife = a; o.headX = lerp(-2, 3, sweep) * raise * (1 - down);
  }
  const m = drawHero(x, feet, k, o);
  if (t >= T_KNIFE + 1.15 && t < T_KNIFE + 2.2) {                  // красный след вдоль горла
    const u = (t - T_KNIFE - 1.15) / 1.05, [nx, ny] = m.throat;
    g.globalAlpha = 1 - u;
    for (let i = 0; i <= 30; i++) { const q = i / 30; if (q > u * 2.2) break; g.fillStyle = i % 5 ? '#ff2a1a' : '#fff'; g.fillRect((nx + (13 - q * 26) * m.k) | 0, (ny + Math.sin(q * 3.14) * 3 * m.k) | 0, 2, q > .2 && q < .8 ? 2 : 1); }
    g.globalAlpha = .28 * (1 - u); g.fillStyle = '#c00'; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
  }
  if (inU >= 1 && t < T_KNIFE - .2) {                              // окно диалога с бегущей строкой
    const bw = Math.min(W - 10, 170), bx = Math.round(clamp(m.top[0] - bw / 2, 5, W - bw - 5)), by = Math.round(Math.max(48 / SC + 4, m.top[1] - 37));
    const P = Pen(g);
    g.fillStyle = '#08060a'; g.fillRect(bx - 2, by - 2, bw + 4, 27); g.fillRect(bx, by - 3, bw, 29);
    g.fillStyle = '#e9e1c6'; g.fillRect(bx, by, bw, 23);
    g.fillStyle = '#7a1418'; g.fillRect(bx + 2, by + 2, bw - 4, 1); g.fillRect(bx + 2, by + 20, bw - 4, 1);
    P.poly([[m.top[0] - 7, by + 25], [m.top[0] + 7, by + 25], [m.top[0] + 1, by + 33]], '#08060a'); P.poly([[m.top[0] - 5, by + 23], [m.top[0] + 5, by + 23], [m.top[0] + 1, by + 30]], '#e9e1c6');
    g.save(); g.beginPath(); g.rect(bx + 3, by + 4, bw - 6, 15); g.clip();
    const s = 'WHERE ARE THE AIR DEFENSE MISSILES, PIANIST!?', off = clamp((t - T_LAUGH - .6) * 85, 0, Math.max(0, textW(s, 2) - (bw - 10)));
    text(g, s, bx + 5 - off, by + 5, '#2a0508', 2, 'left', null);
    g.restore();
  }
}

function frameGame(dt) {
  const G = game, t = G.t;
  tickFire(dt);
  if (audio && (audio.error || audio.networkState === 3)) audioBad = true;
  /* Игру ведут свои часы: финал наступает только после реально отыгранного времени.
     Плееру верим лишь в мелочах — на айфоне он может сообщить чужую позицию или «трек кончился». */
  if (audio && !audioBad && !audio.paused && !audio.ended) {
    const ct = audio.currentTime;
    if (ct === lastCT) musicStall += dt; else { musicStall = 0; lastCT = ct; }
    seekWait -= dt;
    if (ct > 0 && musicStall === 0) {
      const off = ct - G.t;
      if (Math.abs(off) > .3 && Math.abs(off) < 3 && ct < played + 3) G.t = ct;       // небольшое расхождение: идём за музыкой
      else if (Math.abs(off) >= 3 && seekWait <= 0) { seekWait = 3; try { audio.currentTime = G.t; } catch (e) {} }   // музыка убежала — возвращаем её, а не игру
    }
    if (musicStall > 1.2 && musicStall < 8) dt = 0;              // музыка подгружается — игра ждёт
  }
  played += dt;
  const before = G.x;
  const ev = step(G, input, dt); input.fireDown = false;
  moveT = G.x !== before ? moveT + dt : 0;
  kickL = Math.max(0, kickL - dt * 7);
  for (const e of ev) {
    if (e.e === 'fire') { kickL = 1; sfx('fire'); part({ k: 'smoke', x: G.x + 2, y: GY - 9, vy: 6, vx: 7, life: .8, r: 0 }); }
    if (e.e === 'boom') { boom(e.x, e.y, e.big ? 30 : 18, e.big ? 10 : 7); sfx('boom'); shake = Math.max(shake, e.big ? 4 : 2); }
    if (e.e === 'hit') { boom(e.x, e.y + 6, 6, 4); sfx('hit'); }
    if (e.e === 'stage') { banner = { t: 0, s: ['STAGE I', 'STAGE II', 'STAGE III'][e.stage] }; shake = 4; if (e.stage) launchStrike(e.stage); }
  }
  drawCity(stateT + T_FIRE, 1, dt);
  g.globalAlpha = (W > H ? .48 : .36) * clamp(stateT - .6, 0, 1); g.fillStyle = '#07030a'; g.fillRect(-8, -8, W + 16, GY - 2); g.globalAlpha = 1;   // приглушаем фон, чтобы бомбы читались
  drawStrike(dt);
  drawBombs(G);
  const u = clamp(stateT / 1.3, 0, 1);
  if (u < 1) { const k = lerp(heroK(), HERO_GAME, u); drawHero(lerp(W / 2, G.x - 16 * HERO_GAME, u), lerp(Math.min(H - 4, GY + 14), GY + 9, u), k, { t: stateT, hell: true, walk: stateT * 1.2, hand: [-20, -50] }); }
  else drawGunner(G.x, GY + 9, stateT, moveT > 0, kickL);
  drawParts(dt);
  drawHud(G, dt);
  if (stateT < .5) { g.globalAlpha = 1 - stateT * 2; g.fillStyle = '#ff7a1a'; g.fillRect(-8, -8, W + 16, H + 16); g.globalAlpha = 1; }
  if (G.dead) { scene = { x: clamp(G.dead.x, W * .22, W * .78) }; setState('nuke'); stopMusic(); sfx('nuke'); parts = []; shake = 9; endTry(); }
  else if (G.won) { setState('throne'); scene = {}; parts = []; save({ used: 0, until: 0 }); game = null; }
}
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
function drawHud(G, dt) {
  const left = Math.max(0, Math.ceil(G.D - G.t)), st = safe ? safe.t : 0;
  const name = Math.max(2, Math.round((st + 26) / SC - 3.5)), top = name + 11;       // название — на одной линии с кнопками
  const bw = Math.min(W - 80 / SC - 12, 120), bx = (W - bw) >> 1;
  if (!audioBad) {
    const col = muted ? '#6f6872' : '#d9c9a8', nx = Math.round((W - textW(CFG.title, 1) - 9) / 2);
    g.fillStyle = '#000'; g.fillRect(nx + 1, name + 6, 3, 2); g.fillRect(nx + 4, name + 1, 1, 6);
    g.fillStyle = col; g.fillRect(nx, name + 5, 3, 2); g.fillRect(nx + 2, name, 1, 6); g.fillRect(nx + 3, name + 1, 2, 1); g.fillRect(nx + 4, name + 2, 1, 2);   // нотка
    text(g, CFG.title, nx + 9, name, col, 1, 'left');
  }
  text(g, mmss(left), W / 2, top, '#f4ead0', 2, 'center');
  g.fillStyle = '#000'; g.fillRect(bx - 1, top + 18, bw + 2, 6);
  g.fillStyle = '#2a1418'; g.fillRect(bx, top + 19, bw, 4);
  g.fillStyle = ['#8bd13f', '#ffb020', '#e8261a'][G.stage]; g.fillRect(bx, top + 19, Math.round(bw * clamp(G.t / G.D, 0, 1)), 4);
  g.fillStyle = '#f4ead0'; g.fillRect(bx + Math.round(bw / 3), top + 17, 1, 8); g.fillRect(bx + Math.round(bw * 2 / 3), top + 17, 1, 8);
  const by = Math.max(Math.round(H * .24), top + 30);
  banner.t += dt;
  if (banner.t < 2.6 && (banner.t > .5 || Math.sin(banner.t * 30) > 0)) {
    text(g, banner.s, W / 2, by, '#ff3b22', 3, 'center', '#300');
    if (banner.s === 'STAGE I') text(g, 'DO NOT LET THEM FALL', W / 2, by + 28, '#f4ead0', 1, 'center');
  }
  if (!touchUI && G.t < 8) {                                    // подсказка управления для ПК
    text(g, 'A / D - MOVE', W / 2, by + 42, '#f4ead0', 1, 'center');
    text(g, 'LEFT CLICK - FIRE', W / 2, by + 52, '#f4ead0', 1, 'center');
  }
  if (field.x0 > 4) { g.globalAlpha = .25; g.fillStyle = '#ff3b22'; for (let y = 0; y < GY; y += 8) { g.fillRect(field.x0, y, 1, 4); g.fillRect(field.x0 + field.w - 1, y, 1, 4); } g.globalAlpha = 1; }
}

function frameNuke(dt) {
  tickFire(dt);
  drawCity(stateT + 30, 1, dt);
  g.globalAlpha = clamp(stateT / 1.5, 0, .45); g.fillStyle = '#1a0504'; g.fillRect(-8, -8, W + 16, H + 16); g.globalAlpha = 1;
  drawNuke(stateT, scene.x);
  drawParts(dt);
  shake = stateT < 3 ? Math.max(shake, 7 - stateT * 2.2) : shake;
  if (stateT > 4.3) { g.globalAlpha = clamp((stateT - 4.3) / 1.2, 0, 1); g.fillStyle = '#000'; g.fillRect(-8, -8, W + 16, H + 16); g.globalAlpha = 1; }
  if (stateT > 5.6) setState('dead');
}
function frameDead() {
  g.fillStyle = '#000'; g.fillRect(-8, -8, W + 16, H + 16);
  const sc = Math.max(1, Math.min(3, Math.floor((W - 8) / textW(CFG.msgDead[1], 1))));
  const y = H * .4;
  g.globalAlpha = clamp(stateT / .8, 0, 1);
  CFG.msgDead.forEach((s, i) => text(g, s, W / 2 + (hash(Math.floor(stateT * 14) + i) > .9 ? 1 : 0), y + i * sc * 11, '#d3170f', sc, 'center', '#3a0503'));
  const n = triesLeft();
  if (stateT > 1.2) text(g, n ? 'ATTEMPTS LEFT: ' + n : 'COME BACK IN ' + CFG.lockSec + ' SECONDS', W / 2, y + sc * 30, '#908894', 1, 'center');
  g.globalAlpha = 1;
  if (stateT > 4.2) { close(); window.scrollTo({ top: 0 }); }
}
function frameLocked() {
  const left = lockLeft();
  drawSealed(stateT, left);
  if (left <= 0) close();
}
function frameThrone(dt) {
  drawFinale(scene, stateT, dt);
  if (stateT >= 7.2 && !scene.asked && !scene.answer) { scene.asked = true; scene.talkUntil = stateT + 2.6; speak(CFG.askSpeech); }
  const q = scene.yn, show = q && q.ready && !scene.answer;
  for (const k of ['yes', 'no']) {
    const b = ui[k]; if (b.hidden === !!show) b.hidden = !show;
    if (show) { const [x, y, w, h] = q[k]; Object.assign(b.style, { left: (x - w / 2) * SC + 'px', top: (y - h / 2) * SC + 'px', width: w * SC + 'px', height: h * SC + 'px' }); }
  }
  if (!scene.answer) return;
  const t = stateT - scene.at;
  if (scene.answer === 'yes') {                                  // взгляд на YES, экран плавно гаснет
    g.globalAlpha = clamp((t - 1.1) / 2, 0, 1); g.fillStyle = '#000'; g.fillRect(-8, -8, W + 16, H + 16); g.globalAlpha = 1;
    if (t > 3.4) continueGame();
    return;
  }
  const beat = Math.floor(t * 5); if (t < 2 && beat !== scene.beat) { scene.beat = beat; sfx('laugh'); }
  if (t > 4.3) burn(clamp((t - 4.3) / 3.2, 0, 1));
  if (t > 7.7) leave();
}
/* экран сгорает снизу вверх, и под ним проступает главная страница */
function burn(p) {
  if (!dlg.classList.contains('burning')) { dlg.classList.add('burning'); ui.x.hidden = true; window.scrollTo({ top: 0, behavior: 'instant' }); if (ui.snd) ui.snd.hidden = true; sfx('nuke'); }
  const base = H + 4 - p * (H + ground.h + 24);
  for (let x = 0; x < W; x++) {
    const e = Math.round(base + Math.sin(x * .11 + p * 9) * 5 + Math.sin(x * .37) * 3 + hash(x + Math.floor(p * 40)) * 5);
    g.clearRect(x, e, 1, H - e + 40);
    g.fillStyle = '#0b0405'; g.fillRect(x, e - 7, 1, 5);
    g.fillStyle = '#7a1c0c'; g.fillRect(x, e - 3, 1, 2);
    g.fillStyle = hash(x * 3 + Math.floor(p * 60)) > .5 ? '#ffd36a' : '#ff6a1a'; g.fillRect(x, e - 1, 1, 2);
    g.drawImage(ground.c, x % ground.w, 0, 1, ground.h, x, e - ground.h + 1, 1, ground.h);
    if (Math.random() < .012) part({ k: 'spark', x, y: e - 4, vx: (Math.random() - .5) * 16, vy: -20 - Math.random() * 40, life: .5 + Math.random() * .8 });
  }
}
function answer(v) {
  if (state !== 'throne' || scene.answer || !scene.yn || !scene.yn.ready) return;
  scene.answer = v; scene.at = stateT; ui.yes.hidden = ui.no.hidden = true;
  if (v === 'no') speak(CFG.noSpeech);                           // голос должен стартовать прямо в обработчике нажатия
  else try { speechSynthesis.cancel(); } catch (e) {}
}
function leave() { close(); window.scrollTo({ top: 0, behavior: 'instant' }); }
/* YES: сюда позже подключим следующую анимацию. Пока просто выход на главную. */
function continueGame() { leave(); }

function loop(now) {
  if (!dlg.open) return;
  raf = requestAnimationFrame(loop);
  const dt = last ? Math.min(.05, (now - last) / 1000) : .016; last = now;
  if (paused) return;
  resize();
  stateT += dt;
  g.save();
  if (shake > .3) { g.translate((Math.random() - .5) * shake | 0, (Math.random() - .5) * shake | 0); shake *= Math.pow(.02, dt); }
  if (state === 'intro') frameIntro(dt);
  else if (state === 'game') frameGame(dt);
  else if (state === 'nuke') frameNuke(dt);
  else if (state === 'dead') frameDead();
  else if (state === 'throne') frameThrone(dt);
  else if (state === 'locked') frameLocked();
  g.restore();
}

/* ============ УПРАВЛЕНИЕ ============ */
function hold(btn, prop, onDown) {
  const up = () => { input[prop] = false; btn.classList.remove('on'); };
  btn.addEventListener('pointerdown', e => { e.preventDefault(); try { btn.setPointerCapture(e.pointerId); } catch (x) {} input[prop] = true; btn.classList.add('on'); if (onDown) onDown(); });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(n => btn.addEventListener(n, up));
  btn.addEventListener('contextmenu', e => e.preventDefault());
}
hold(ui.l, 'left'); hold(ui.r, 'right'); hold(ui.fire, 'fireHeld', () => { input.fireDown = true; });
const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'fireHeld', ArrowUp: 'fireHeld' };
addEventListener('keydown', e => {
  if (!dlg.open || state !== 'game') return; const k = KEYS[e.code]; if (!k || e.ctrlKey || e.metaKey || e.altKey) return; e.preventDefault(); setTouch(false);
  if (k === 'fireHeld' && !e.repeat) input.fireDown = true; input[k] = true;
});
addEventListener('keyup', e => { const k = KEYS[e.code]; if (k && dlg.open) { input[k] = false; if (state === 'game') e.preventDefault(); } });

/* ПК: огонь левой кнопкой мыши (по клику и при удержании) */
dlg.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') setTouch(false); else setTouch(true); }, true);
let mouseFire = false;
dlg.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'mouse' || e.button !== 0 || state !== 'game' || paused || e.target.closest('button')) return;
  e.preventDefault(); try { dlg.setPointerCapture(e.pointerId); } catch (x) {}
  input.fireDown = input.fireHeld = mouseFire = true;
});
const mouseUp = e => { if (mouseFire && e.pointerType === 'mouse') input.fireHeld = mouseFire = false; };
addEventListener('pointerup', mouseUp); addEventListener('pointercancel', mouseUp);
addEventListener('blur', () => { input.left = input.right = input.fireHeld = mouseFire = false; });
dlg.addEventListener('contextmenu', e => { if (state === 'game') e.preventDefault(); });
/* айфон: никакой лупы, выделения и зума щипком поверх игры */
dlg.addEventListener('touchstart', e => { if (state === 'game' && e.cancelable && (e.target === cv || e.target.closest('.pad,.fire'))) e.preventDefault(); }, { passive: false });
dlg.addEventListener('gesturestart', e => e.preventDefault());

document.addEventListener('visibilitychange', () => {
  if (!dlg.open) return;
  if (document.hidden) { paused = true; if (audio) audio.pause(); input.left = input.right = input.fireHeld = false; }
  else if (paused) {
    text(g, 'PAUSED - TAP', W / 2, H * .4, '#f4ead0', 2, 'center');
    const go = () => { paused = false; last = 0; if (state === 'game' && audio && !audioBad) audio.play().catch(() => {}); removeEventListener('pointerdown', go, true); removeEventListener('keydown', go, true); };
    addEventListener('pointerdown', go, true); addEventListener('keydown', go, true);
  }
});

ui.x.onclick = close;
if (ui.snd) ui.snd.onclick = () => { muted = !muted; try { localStorage.setItem('prah_mute', muted ? '1' : '0'); } catch (e) {} applyMute(); };
applyMute();
ui.skip.onclick = () => { if (state === 'intro') { stateT = T_FIRE; ui.skip.hidden = true; } };
ui.yes.onclick = () => answer('yes');
ui.no.onclick = () => answer('no');
opener.onclick = open;
})();
