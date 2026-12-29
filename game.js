/* PRAH TO ALL — пиксельная dark-fantasy сцена и мини-игра.
   Открывается по клику на название в шапке. */
(() => {
'use strict';

/* ============ НАСТРОЙКИ ============ */
const CFG = {
  music: 'zalyshky-liudstva.mp3', band: 'MERZOTNA POTVORA',
  road: { music: 'enemies-of-state.mp3', band: 'SQUAT APART', title: 'ENEMIES OF STATE' },   // трек второй части
  link: 'https://instagram.com/0ld.gasmask',   // ссылка, которую головы отдают в конце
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
  // все тексты игры на двух языках — в словаре STR ниже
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

/* ============ «ИИ» ГОЛОВ: разбор ответа своими словами (укр / англ / рус), целиком в браузере ============ */
/* ============ УРОВЕНЬ 2: ЗАЕЗД НА ДЖИПЕ — логика (без графики) ============ */
const ROAD = {
  len: [53, 53, 57.6],        // длительность этапов, с (по треку заезда): город, леса и поля, снова город
  v: [96, 112, 128],         // скорость джипа, пикселей сцены в секунду
  gap: [1.55, 1.3, 1.12],     // пауза между преградами, с
  two: [.22, .45, .62],       // как часто заняты сразу две полосы
  wreck: [.45, .36, .44],     // доля неподвижных преград
  still: [['wreck', 'wreck', 'crater', 'rubble'], ['wreck', 'crater', 'fall'], ['wreck', 'crater', 'rubble', 'fall']],   // какие они на каждом этапе
  track: 1.6, lock: .8,       // ракета: за сколько секунд до удара появляется прицел и когда он замирает
  volley: [4.6, 2],           // третий этап: раз в 4,6–6,6 с по джипу бьёт ракета
  carSpeed: .6,               // попутные машины приближаются медленнее разбитых: мы их обгоняем
  shift: 7,                   // скорость перестроения, полос в секунду
  jeep: 32, width: { car: 30, bus: 48, wreck: 32, crater: 24, rubble: 28, fall: 20 },
};
const roadStart = s => ROAD.len.slice(0, s).reduce((a, b) => a + b, 0);
const roadTotal = () => roadStart(3);
const roadStage = t => t < ROAD.len[0] ? 0 : t < ROAD.len[0] + ROAD.len[1] ? 1 : 2;
/* пройденный путь ко времени t */
function roadDist(t) { let d = 0; for (let s = 0; s < 3; s++) { const a = roadStart(s), span = clamp(t - a, 0, s === 2 ? 1e9 : ROAD.len[s]); d += span * ROAD.v[s]; } return d; }

function newRoad(stage = 0, rand = Math.random) {
  const t = roadStart(stage);
  return { t, stage, lane: 1, y: 1, rows: [], nextTa: t + (stage ? 3.2 : 4), free: 1, nextStrike: roadStart(2) + 3.5, dead: false, done: false, rand, n: 0 };
}
/* сколько секунд преграда находится рядом с джипом и опасна для него */
const moving = type => type === 'car' || type === 'bus';
const itemSpeed = (it, ta) => ROAD.v[roadStage(ta)] * (moving(it.type) ? ROAD.carSpeed : 1);
const itemTime = (it, ta) => (ROAD.jeep + ROAD.width[it.type] - 10) / itemSpeed(it, ta);
/* новый ряд преград: одна полоса всегда свободна, не дальше соседней от прошлой, и в неё всегда можно успеть */
function addRow(R) {
  const rand = R.rand, s = roadStage(R.nextTa);
  if (R.nextTa >= R.nextStrike) return addStrike(R);
  const free = clamp(R.free + Math.floor(rand() * 3) - 1, 0, 2);
  const busy = [0, 1, 2].filter(l => l !== free);
  if (rand() > ROAD.two[s]) busy.splice(Math.floor(rand() * 2), 1);
  let ta = R.nextTa;
  if (free !== R.free) for (const r of R.rows) for (const it of r.items) if (it.lane === free) ta = Math.max(ta, r.ta + itemTime(it, r.ta) + .34);
  const items = busy.map(lane => {
    const r = rand();
    const type = r < ROAD.wreck[s] ? ROAD.still[s][Math.floor(rand() * ROAD.still[s].length)] : rand() < .12 ? 'bus' : 'car';
    return { lane, type, col: Math.floor(rand() * 4) };
  });
  for (const it of items) if (moving(it.type) &&
    R.rows.some(r => ta - r.ta < 2.6 && r.items.some(o => o.lane === it.lane && !moving(o.type)))) it.type = 'wreck';
  R.rows.push({ id: R.n++, ta, items, free });
  R.nextTa = ta + ROAD.gap[s] * (.9 + rand() * .35);
  R.free = free;
}
/* удар по джипу: пока прицел замыкается и взрывается, машин рядом нет — всегда есть куда уйти */
function addStrike(R) {
  let ta = R.nextTa;
  for (const r of R.rows) for (const it of r.items) ta = Math.max(ta, r.ta + itemTime(it, r.ta) + ROAD.lock + .1);
  if (ta < roadTotal() - 2.5) R.rows.push({ id: R.n++, ta, items: [], free: R.free, strike: true, lane: null, boom: false });
  R.nextTa = ta + .8;
  R.nextStrike = ta + ROAD.volley[0] + R.rand() * ROAD.volley[1];
}
/* move: -1 на полосу вверх, 1 вниз, 0 прямо. Любое столкновение смертельно. */
function stepRoad(R, move, dt) {
  const ev = [];
  if (R.dead || R.done) return ev;
  const before = roadStage(R.t);
  R.t += dt;
  if (move) { const to = clamp(R.lane + move, 0, 2); if (to !== R.lane) { R.lane = to; ev.push({ e: 'lane' }); } }
  R.y += clamp(R.lane - R.y, -ROAD.shift * dt, ROAD.shift * dt);
  const s = roadStage(R.t); R.stage = s;
  if (s !== before) ev.push({ e: 'stage', stage: s });
  while (R.nextTa < R.t + 9 && R.nextTa < roadTotal() - 2.5) addRow(R);
  for (const row of R.rows) if (row.strike) {
    if (row.lane === null && R.t >= row.ta - ROAD.lock) { row.lane = R.lane; ev.push({ e: 'lock', row }); }   // прицел замер на полосе джипа
    if (R.t < row.ta) continue;
    if (!row.boom) { row.boom = true; ev.push({ e: 'blast', row }); }
    if (!R.dead && R.t <= row.ta + .15 && Math.abs(R.y - row.lane) < .6) { R.dead = true; ev.push({ e: 'dead', item: { type: 'blast', lane: row.lane }, row }); }
  }
  for (const row of R.rows) for (const it of row.items) {
    if (R.dead || R.t < row.ta || R.t > row.ta + itemTime(it, row.ta) || Math.abs(R.y - it.lane) > .55) continue;
    R.dead = true; ev.push({ e: 'dead', item: it, row });
  }
  R.rows = R.rows.filter(r => r.ta > R.t - 3);
  if (R.t >= roadTotal() && !R.dead) { R.done = true; ev.push({ e: 'done' }); }
  return ev;
}

if (typeof module !== 'undefined' && module.exports) { module.exports = { CFG, newGame, step, ROAD, newRoad, stepRoad, itemTime, roadTotal, roadStart }; }
if (typeof document === 'undefined') return;

/* ============ ЭЛЕМЕНТЫ ============ */
const dlg = document.getElementById('prah');
const opener = document.querySelector('h1 button');
const cv = dlg.querySelector('canvas'), g = cv.getContext('2d');
const $ = s => dlg.querySelector(s);
const ui = { x: $('.x'), pause: $('.pause'), pausebox: $('.pausebox'), ptitle: $('.ptitle'), presume: $('.presume'), pvlabel: $('.pvlabel'), pvol: $('.pvol'), pminus: $('.pminus'), pplus: $('.pplus'), pback: $('.pback'), pmenu: $('.pmenu'), home: $('.home'), skip: $('.skip'), l: $('.l'), r: $('.r'), fire: $('.fire'), ll: $('.ll'), lr: $('.lr'), yes: $('.yes'), no: $('.no'), snd: $('.snd'), lang: $('.lang'), prize: $('.prize'), copy: $('.copy'), go: $('.go') };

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
for (const [ch, h] of [['(', '02040808080402'], [')', '08040202020408'], ['@', '0E11171517100E']]) FONT[ch] = [0, 2, 4, 6, 8, 10, 12].map(i => parseInt(h.substr(i, 2), 16));
'АA ВB ЕE КK МM НH ОO РP СC ТT ХX'.split(' ').forEach(p => FONT[p[0]] = FONT[p[1]]);
/* ============ КИРИЛЛИЦА ДЛЯ ШРИФТА 5x7 ============ */
('Б ##### #.... #.... ####. #...# #...# ####.|Г ##### #.... #.... #.... #.... #.... #....|Ґ ....# ##### #.... #.... #.... #.... #....|' +
 'Д .#### .#.#. .#.#. .#.#. .#.#. ##### #...#|Є .###. #...# #.... ###.. #.... #...# .###.|Ж #.#.# #.#.# .###. ..#.. .###. #.#.# #.#.#|' +
 'З .###. #...# ....# ..##. ....# #...# .###.|И #...# #...# #..## #.#.# ##..# #...# #...#|І .###. ..#.. ..#.. ..#.. ..#.. ..#.. .###.|' +
 'Ї .#.#. ..... .###. ..#.. ..#.. ..#.. .###.|Й .#.#. ..#.. #...# #..## #.#.# ##..# #...#|Л ..### .#..# .#..# .#..# .#..# .#..# #...#|' +
 'П ##### #...# #...# #...# #...# #...# #...#|Ф ..#.. .###. #.#.# #.#.# #.#.# .###. ..#..|Ц #..#. #..#. #..#. #..#. #..#. ##### ....#|' +
 'Ш #.#.# #.#.# #.#.# #.#.# #.#.# #.#.# #####|Щ #.#.# #.#.# #.#.# #.#.# #.#.# ##### ....#|Ь #.... #.... #.... ####. #...# #...# ####.|' +
 'Э .###. #...# ....# ..### ....# #...# .###.|Ю #..#. #.#.# #.#.# ###.# #.#.# #.#.# #..#.|Я .#### #...# #...# .#### ..#.# .#..# #...#|' +
 'Ъ ##... .#... .#... .###. .#..# .#..# .###.').split('|').forEach(s => { const [ch, ...rows] = s.split(' '); FONT[ch] = rows.map(r => parseInt(r.replace(/#/g, '1').replace(/\./g, '0'), 2)); });

/* ============ ЯЗЫКИ ============ */
const STR = {
  en: {
    title: 'ZALYSHKY LIUDSTVA', war: ['', 'MY HOME BECAME A GRAVE.', 'ONLY ASH REMEMBERS OUR NAMES.'], skip: 'SKIP ▸▸', fire: 'FIRE',
    stage: ['STAGE I', 'STAGE II', 'STAGE III'], dontLet: 'DO NOT LET THEM FALL', hint: ['A / D - MOVE', 'LEFT CLICK - FIRE'], paused: 'PAUSED - TAP',
    dead: ['YOU ARE DEAD.', "IT'S ALL OVER."], attempts: n => 'ATTEMPTS LEFT: ' + n, comeBack: s => 'COME BACK IN ' + s + ' SECONDS', sealed: 'THE GRAVE IS SEALED',
    question: 'DO YOU WANT TO CONTINUE THE GAME?', farewell: 'EVERYTHING COMES TO AN END.', askSpeech: 'Do you want to continue the game?',
    noSpeech: 'Ha, ha, ha, ha, ha! Everything comes to an end.', yes: 'YES', no: 'NO',
    pause: 'PAUSE', resume: 'CONTINUE', volume: 'VOLUME', menu: 'MAIN MENU', back: 'BACK TO THE CHOICE', goOn: 'CONTINUE', refuse: 'REFUSE', loop: n => 'LOOP ' + n, noWay: 'THERE IS NO WAY OUT', pauseHint: 'PAUSE - BREAK THE LOOP',
    credits: {
      who: [['SCRIPT AND IDEA', 'AFANASKIN VADYM'], ['ART', '0LD.GASMASK'], ['CUTSCENE ANIMATION', 'АНДРІЙ ЧУЧВАГА']],
      music: ['MUSIC', 'MERZOTNA POTVORA - ZALYSHKY LIUDSTVA', 'SQUAT APART - ENEMIES OF STATE'], voice: ['VOICE', 'RHVOICE (VOLODYMYR)'],
      ai: ['THE GAME WAS MADE WITH THE HELP OF AI', 'CLAUDE SONNET 5.6 (ANTHROPIC)'],
      last: 'YOU CANNOT STOP A WAR AT THE PUSH OF A BUTTON. HOW GOOD THAT THIS IS ONLY A GAME.' },
    note: ['THIS GAME WAS NOT MEANT TO OFFEND OR HURT YOU PERSONALLY. THE AUTHOR AND EVERYONE WHO TOOK PART IN MAKING THIS GAME HAVE LIVED THROUGH, OR ARE STILL LIVING THROUGH, ALL THE HARDSHIPS AND HORRORS OF WAR.',
      'WE LOVE OUR HOME.', 'NONE OF US CHOSE WAR.', 'WE STAND FOR A FREE AND INDEPENDENT UKRAINE IN EVERY SENSE OF THOSE WORDS.', 'NO TO WAR.'],
    level: 'LEVEL 2', fuel: 'Good thing I thought ahead and filled up a full tank.', drive: ['OVERTAKE.', 'DO NOT CRASH.'], driveKeys: 'A / D - CHANGE LANE',
    copy: 'COPY LINK', copied: 'COPIED', go: 'OPEN 0LD.GASMASK ▸', author: 'THE AUTHOR ON INSTAGRAM', insta: 'OPEN INSTAGRAM ▸'
  },
  uk: {
    title: 'ЗАЛИШКИ ЛЮДСТВА', war: ['', 'МІЙ ДІМ ТЕПЕР БРАТСЬКА МОГИЛА.', "ПОПІЛ ПАМ'ЯТАЄ КОЖНЕ НАШЕ ІМ'Я."], skip: 'ПРОПУСТИТИ ▸▸', fire: 'ВОГОНЬ',
    stage: ['ЕТАП I', 'ЕТАП II', 'ЕТАП III'], dontLet: 'НЕ ДАЙ ЇМ ВПАСТИ', hint: ['A / D - РУХ', 'ЛІВА КНОПКА МИШІ - ВОГОНЬ'], paused: 'ПАУЗА - ТОРКНИСЬ',
    dead: ['ВИ МЕРТВІ.', 'УСЕ СКІНЧЕНО.'], attempts: n => 'ЗАЛИШИЛОСЬ СПРОБ: ' + n, comeBack: s => 'ПОВЕРНИСЬ ЧЕРЕЗ ' + s + ' СЕКУНД', sealed: 'МОГИЛУ ЗАПЕЧАТАНО',
    question: 'ЧИ ХОЧЕШ ТИ ПРОДОВЖИТИ ГРУ?', farewell: 'УСЬОМУ НАСТАЄ КІНЕЦЬ.', askSpeech: 'Чи хочеш ти продовжити гру?',
    noSpeech: 'Ха, ха, ха, ха, ха! Усьому настає кінець.', yes: 'ТАК', no: 'НІ',
    pause: 'ПАУЗА', resume: 'ПРОДОВЖИТИ', volume: 'ГУЧНІСТЬ', menu: 'ГОЛОВНЕ МЕНЮ', back: 'ДО ВИБОРУ', goOn: 'ПРОДОВЖИТИ', refuse: 'ВІДМОВИТИСЯ', loop: n => 'КОЛО ' + n, noWay: 'ВИХОДУ НЕМАЄ', pauseHint: 'ПАУЗА - РОЗІРВАТИ КОЛО',
    credits: {
      who: [['СЦЕНАРІЙ ТА ІДЕЯ', 'AFANASKIN VADYM'], ['АРТ', '0LD.GASMASK'], ['МІЖРІВНЕВА АНІМАЦІЯ', 'АНДРІЙ ЧУЧВАГА']],
      music: ['МУЗИКА', 'MERZOTNA POTVORA - ЗАЛИШКИ ЛЮДСТВА', 'SQUAT APART - ENEMIES OF STATE'], voice: ['ГОЛОС', 'RHVOICE (VOLODYMYR)'],
      ai: ['ГРУ СТВОРЕНО З ДОПОМОГОЮ ШІ', 'CLAUDE SONNET 5.6 (ANTHROPIC)'],
      last: 'ВІЙНУ НЕ ЗУПИНИТИ НАТИСКАННЯМ КНОПКИ. ЯК ДОБРЕ, ЩО ЦЕ ВСЬОГО ЛИШЕ ГРА.' },
    note: ['ЦЯ ГРА НЕ МАЛА НА МЕТІ ОБРАЗИТИ ЧИ ЗАЧЕПИТИ ОСОБИСТО ВАС. АВТОР І ВСІ, ХТО БРАВ УЧАСТЬ У РОЗРОБЦІ ЦІЄЇ ГРИ, ПЕРЕЖИЛИ АБО ДОСІ ПЕРЕЖИВАЮТЬ УСІ ТЯГОТИ Й ЖАХИ ВІЙНИ.',
      'МИ ЛЮБИМО СВІЙ ДІМ.', 'НІХТО З НАС НЕ ОБИРАВ ВІЙНУ.', 'МИ ЗА ВІЛЬНУ Й НЕЗАЛЕЖНУ УКРАЇНУ В УСІХ СЕНСАХ ЦЬОГО СЛОВА.', 'НІ ВІЙНІ.'],
    level: 'РІВЕНЬ 2', fuel: 'Добре, що я подумав заздалегідь і заправив повний бак.', drive: ['ОБГАНЯЙ.', 'НЕ РОЗБИЙСЯ.'], driveKeys: 'A / D - ЗМІНА СМУГИ',
    copy: 'КОПІЮВАТИ ПОСИЛАННЯ', copied: 'СКОПІЙОВАНО', go: 'ПЕРЕЙТИ ДО 0LD.GASMASK ▸', author: 'АВТОР ГРИ В INSTAGRAM', insta: 'ВІДКРИТИ INSTAGRAM ▸'
  }
};
let lang = null; try { lang = localStorage.getItem('prah_lang'); } catch (e) {}
if (!STR[lang]) lang = /^uk/i.test(navigator.language || '') ? 'uk' : 'en';
const L = () => STR[lang];

const textW = (s, sc = 1) => s.length * 6 * sc - sc;
function text(c, s, x, y, col, sc = 1, align = 'left', shadow = '#000') {
  s = s.toUpperCase().replace(/’/g, "'");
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
/* ============ ЗАДНИЙ ФОН: раз в минуту пролетает дрон и по нему бьёт ППО ============ */
let air = { next: 15, n: 0, d: null, shots: [], flak: [] };
function resetAir() { air = { next: 15, n: 0, d: null, shots: [], flak: [] }; }
function drawAir(t, dt) {
  if (t >= air.next && !air.d) {
    const dir = air.n % 2 ? -1 : 1, y = Math.round(clamp(H * .3, 62, Math.max(62, BASE - 66)));
    air.d = { dir, x: dir > 0 ? -12 : W + 12, y, y0: y, v: dir * (W + 24) / 6, vy: 0, t: 0, acc: 0, hit: air.n % 2 === 1, down: false };
    air.n++; air.next += 60;
  }
  const d = air.d, Q = Pen(g);
  if (d) {
    d.t += dt; d.x += d.v * dt;
    if (d.down) { d.vy += 55 * dt; d.y += d.vy * dt; d.acc += dt; while (d.acc > .05) { d.acc -= .05; air.flak.push({ x: d.x - d.dir * 5, y: d.y - 2, t: 0, life: .8, smoke: true }); } }
    else d.y = d.y0 + Math.sin(d.t * 2.4) * 2;
    // три очереди из-за домов, с упреждением
    if (!d.down && d.t > .7 && d.t < 4.9 && (d.t - .7) % 1.5 < .75) {
      d.acc += dt;
      while (d.acc > .075) {
        d.acc -= .075;
        const gx = W * (d.dir > 0 ? .82 : .18) + (Math.floor((d.t - .7) / 1.5) % 2 ? -d.dir * W * .3 : 0);
        const roof = roofs.find(r => Math.abs(r.x - gx) < r.w / 2), gy = clamp(roof ? roof.y : BASE - 30, d.y0 + 34, BASE - 16);   // стреляют с крыш
        const fly = Math.hypot(d.x - gx, d.y - gy) / 260, ax = d.x + d.v * fly + (Math.random() - .5) * 16, ay = d.y + (Math.random() - .5) * 14;
        const l = Math.hypot(ax - gx, ay - gy) || 1;
        air.shots.push({ x: gx, y: gy, vx: (ax - gx) / l * 260, vy: (ay - gy) / l * 260, left: l / 260 });
        sfx('gun');
      }
    }
    if (d.hit && !d.down && d.t > 4.2) { d.down = true; d.v *= .5; d.acc = 0; air.flak.push({ x: d.x, y: d.y, t: 0, life: .45, r: 9 }); sfx('boom'); }
    if (d.down && d.y > BASE - 30) { air.flak.push({ x: d.x, y: d.y, t: 0, life: .6, r: 14 }); sfx('boom'); air.d = null; }
    else if (d.x < -30 || d.x > W + 30) air.d = null;
  }
  for (let i = air.shots.length - 1; i >= 0; i--) {
    const q = air.shots[i]; q.x += q.vx * dt; q.y += q.vy * dt; q.left -= dt;
    Q.line(q.x - q.vx * .04, q.y - q.vy * .04, q.x, q.y, '#ffb02a', 1.5); g.fillStyle = '#fff3b0'; g.fillRect(q.x | 0, q.y | 0, 2, 2);
    if (q.left <= 0) { if (i % 3 === 0) air.flak.push({ x: q.x, y: q.y, t: 0, life: .3, r: 3.5 }); air.shots.splice(i, 1); }
  }
  for (let i = air.flak.length - 1; i >= 0; i--) {
    const f = air.flak[i]; f.t += dt; const u = f.t / f.life;
    if (u >= 1) { air.flak.splice(i, 1); continue; }
    if (f.smoke) { g.globalAlpha = .75 * (1 - u); DISC.ell(f.x, f.y, 1.5 + u * 3, 1.5 + u * 3, '#2a2028'); }
    else { g.globalAlpha = 1 - u * u; DISC.ell(f.x, f.y, f.r * (.4 + u * .6), f.r * (.4 + u * .6), u < .3 ? '#fff6c8' : u < .6 ? '#ffb526' : '#5a4050'); }
    g.globalAlpha = 1;
  }
  if (air.d) {                                          // сам дрон: треугольное крыло, мигающий огонёк
    const { x, y, dir } = air.d, p = (a, b) => [x + a * dir * 1.45, y + (b + (air.d.down ? a * .5 : 0)) * 1.45];
    Q.poly([p(9, 0), p(-7, -6), p(-5, 0), p(-7, 6)], '#0a070e');
    Q.poly([p(7, 0), p(-5, -4), p(-4, 0), p(-5, 4)], '#b9b3c6');
    Q.line(...p(-7, 0), ...p(9, 0), '#cfc9da'); Q.line(...p(-7, -6), ...p(-9, -8), '#0a070e'); Q.line(...p(-7, 6), ...p(-9, 4), '#0a070e');
    g.fillStyle = Math.sin(air.d.t * 14) > 0 ? '#ff3b2a' : '#5a1410'; g.fillRect(Math.round(x - 11 * dir), Math.round(y - 1), 2, 2);
  }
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
function showPads() { const play = state === 'game' && touchUI; ui.l.hidden = ui.r.hidden = ui.fire.hidden = !play; dlg.style.cursor = state === 'game' && !touchUI ? 'crosshair' : ''; const drive = state === 'road' && touchUI && !scene.crash && !scene.finish; ui.ll.hidden = ui.lr.hidden = !drive; }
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
/* большая бомба: вспышка на весь город, огненный шар, две ударные волны, горящие обломки, вторичные разрывы и гриб дыма */
function megaBoom(x, y) {
  part({ k: 'flash', x, y, life: .4 });
  boom(x, y, 46, 17);
  part({ k: 'ball', x, y, life: .75, r: 30 });
  part({ k: 'ring', x, y, life: .55, r: 74, w: 3 });
  part({ k: 'ring', x, y, t: -.14, life: .6, r: 52, w: 2 });
  for (let i = 0; i < 11; i++) { const a = -3.14 * (i + Math.random()) / 11 * 1.25 + .4, s = 55 + Math.random() * 80;
    part({ k: 'debris', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 10, g: 130, life: .8 + Math.random() * .7, next: 0 }); }
  for (let i = 0; i < 4; i++) part({ k: 'later', x: x + (Math.random() - .5) * 38, y: y + (Math.random() - .5) * 30, t: -.1 - i * .09, life: .001, r: 7 });
  for (let i = 0; i < 16; i++) part({ k: 'smoke', x: x + (Math.random() - .5) * 30, y: y + (Math.random() - .5) * 22, t: -Math.random() * .3, vx: (Math.random() - .5) * 16, vy: -6 - Math.random() * 14, life: 1.5 + Math.random() * .8, r: 1 });
}
const DISC = Pen(g);
function drawParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.t += dt;
    if (p.t < 0) continue;                                       // ждёт своей очереди
    if (p.t >= p.life) { parts.splice(i, 1); if (p.k === 'later') { boom(p.x, p.y, 12, p.r); sfx('hit'); } continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt;
    const u = p.t / p.life;
    if (p.k === 'smoke') { const s = puffs[p.r][u < .25 ? 2 : u < .5 ? 1 : 0]; g.globalAlpha = (game ? .42 : .75) * (1 - u) * Math.min(1, p.t * 4); g.drawImage(s, Math.round(p.x - s.width / 2), Math.round(p.y - s.height / 2)); }
    else if (p.k === 'fire') DISC.ell(p.x, p.y, p.r * (1 - u * .7) + .5, p.r * (1 - u * .7) + .5, u < .15 ? '#fff6c8' : u < .4 ? '#ffb526' : u < .7 ? '#e0440e' : '#66130c');
    else if (p.k === 'ring') { g.globalAlpha = 1 - u; const r = p.r * (.3 + u), w = p.w || 1; for (let a = 0; a < 6.28; a += w > 1 ? .07 : .18) { g.fillStyle = '#ffe7b0'; g.fillRect(p.x + Math.cos(a) * r | 0, p.y + Math.sin(a) * r | 0, w, w); } }
    else if (p.k === 'flash') {                                  // одна короткая вспышка: засвечивает небо и дома
      const a = (1 - u) * (1 - u) * (p.a || 1);
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = .34 * a; g.fillStyle = '#ff8a2a'; g.fillRect(-8, -8, W + 16, H + 16);
      g.globalAlpha = .3 * a; DISC.ell(p.x, p.y, 62, 56, '#ffb050'); DISC.ell(p.x, p.y, 38, 34, '#ffd080');
      g.globalCompositeOperation = 'source-over';
    }
    else if (p.k === 'ball') {                                   // огненный шар: растёт, потом темнеет изнутри
      const r = p.r * (.35 + .65 * Math.sqrt(Math.min(1, u * 1.8)));
      g.globalAlpha = u < .45 ? 1 : 1 - (u - .45) / .55;
      for (let k = 0; k < 7; k++) { const a = k * .9 + p.x; DISC.ell(p.x + Math.cos(a) * r * .55, p.y + Math.sin(a) * r * .55, r * .52, r * .52, u < .35 ? '#e0440e' : '#66130c'); }
      DISC.ell(p.x, p.y, r * .8, r * .78, u < .35 ? '#ffb526' : '#a82c10');
      if (u < .45) DISC.ell(p.x, p.y - r * .08, r * .48 * (1 - u), r * .46 * (1 - u), u < .2 ? '#fff6c8' : '#ffd860');
    }
    else if (p.k === 'debris') {                                 // горящий обломок с дымным хвостом
      if (p.t > p.next) { p.next = p.t + .06; part({ k: 'smoke', x: p.x, y: p.y, vy: -5, life: .55, r: 0 }); part({ k: 'fire', x: p.x, y: p.y, life: .22, r: 2.4 }); }
      g.fillStyle = '#ffd060'; g.fillRect(p.x - 1 | 0, p.y - 1 | 0, 3, 3); g.fillStyle = '#3a1408'; g.fillRect(p.x | 0, p.y | 0, 1, 1);
    }
    else if (p.k === 'later') { /* ждёт */ }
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
    if (!run) {
      const bus = c.art.width > 40, a = t * (bus ? 8 : 11) + c.lane * 2;
      for (const wx of bus ? [11, 45] : [8, 27]) {
        const cx = wx - c.art.width / 2, cy = (bus ? 17 : 12.5) - c.art.height / 2;
        gg.fillStyle = '#d9d4e4'; for (const k of [0, 3.1416]) gg.fillRect(Math.round(cx + Math.cos(a + k) * 2.2 - .5), Math.round(cy + Math.sin(a + k) * 2.2 - .5), 1, 1);
      } gg.globalAlpha = .13; Pen(gg).poly([[c.art.width / 2 - 2, 2], [c.art.width / 2 + 30, -3], [c.art.width / 2 + 30, 10]], '#fff0b0'); gg.globalAlpha = 1; }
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
   сигарета, базука на плече, милитари-штаны и берцы. (0,0) — между подошвами, рост 98 единиц. */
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
  // голова в противогазе; o.lift — противогаз сдвинут на лоб, видно лицо
  const hx = o.headX || 0, faceY = -88 + bob * 1.4 + (o.headY || 0), lift = (o.lift || 0) * 12, hy = faceY - lift;
  R(hx - 5, faceY + 8, 10, 8, SKIN_D);
  if (lift > 1) {
    ell(hx, faceY + 2, 9, 11, SKIN); ell(hx - 4, faceY + 3, 4, 8, SKIN_D);
    for (const s of [-1, 1]) R(hx + s * 4 - 1.5, faceY + 1, 3, 2, INK);
    R(hx + .5, faceY + 3, 1.8, 3.5, SKIN_D); R(hx - 2, faceY + 8, 6, 1.8, '#4a2226');
    for (let q = -5; q <= 5; q += 2.5) R(hx + q, faceY + 10.5, 1, 1, '#6a5450');     // щетина
  }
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
  // левая рука, забитая тату; o.cig: есть сигарета, o.puff — насколько она поднесена ко рту
  const rest = o.hand || [-20, -50], p = o.puff || 0, mx = hx - 1, my = faceY + 8;
  const hand = [rest[0] + (mx - 9 - rest[0]) * p, rest[1] + (my + 3 - y - rest[1]) * p], [ex, ey, wx, wy] = ik(-15, -71 + y, hand[0], hand[1] + y, 17, 16, o.bend || 1);
  cap(-14, -72 + y, lerp(-14, ex, .55), lerp(-71 + y, ey, .55), 10, 9, TEE_M); cap(lerp(-14, ex, .5), lerp(-71 + y, ey, .5), ex, ey, 8, 7.5, TAT); cap(ex, ey, wx, wy, 7.5, 6, SKIN);
  for (const q of [.15, .4, .65]) ell(lerp(ex, wx, q), lerp(ey, wy, q), 2.4, 2.4, TAT);
  ell(wx, wy, 4.2, 4.2, SKIN); R(wx - 3, wy - .5, 6, 1, SKIN_D); R(wx - 3, wy + 2, 6, 1, SKIN_D);
  let tip = [wx - 9, wy - 5];
  if (o.cig) {
    const a = [lerp(wx + 3, mx, p), lerp(wy - 2, my, p)], b = [lerp(wx - 9, mx - 13, p), lerp(wy - 5, my + 3, p)], w = Math.max(2.6, 1.7 / k);
    const m = [lerp(a[0], b[0], .3), lerp(a[1], b[1], .3)];
    cap(a[0], a[1], m[0], m[1], w, w, '#e0912f'); cap(m[0], m[1], b[0], b[1], w, w, '#f6f2e8');
    tip = b;
  }
  outline(heroX, o.hell ? [255, 110, 30] : [112, 130, 225], o.hell ? [255, 170, 60] : [255, 190, 105]);
  const ox = Math.round(x - cw / 2), oy = Math.round(footY - (ch - 3));
  g.globalAlpha = .45; DISC.ell(x, footY, 24 * k, 3.5 * k, '#000'); g.globalAlpha = 1;
  g.drawImage(heroC, ox, oy);
  const S = (px, py) => [ox + Math.round(cw / 2) + px * k, oy + ch - 3 + py * k];
  return { top: S(hx, hy - 15), mouth: S(hx + 1, faceY + 8.5), tip: S(tip[0], tip[1]), muzzle: S(16, -108 + bob), k };
}
const HERO_GAME = .36;   // рост в игре ≈ 35 пикселей сцены
/* в игре дуло базуки стоит ровно над точкой G.x */
const gunners = new Map();
function drawGunner(x, footY, t, moving, kick) {
  const k = HERO_GAME, cx = x - 16 * k, step = moving ? Math.floor(((t * 1.4 * 9) % 6.2832) / 6.2832 * 16) : -1, rec = Math.round((kick || 0) * 4);
  const key = step + '|' + rec, hit = gunners.get(key);
  if (!hit) {
    drawHero(cx, footY, k, { t, hell: true, walk: step < 0 ? null : (step + .5) / 16 * 6.2832 / 9, kick: rec / 4, hand: [-20, -48] });
    const c = mk(heroC.width, heroC.height); c.getContext('2d').drawImage(heroC, 0, 0); gunners.set(key, c); return;
  }
  g.globalAlpha = .45; DISC.ell(cx, footY, 24 * k, 3.5 * k, '#000'); g.globalAlpha = 1;
  g.drawImage(hit, Math.round(cx - hit.width / 2), Math.round(footY - (hit.height - 3)));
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
let eyeL = null;
function drawSkull(cx, cy, sc, zoom, drop, t, gx = 0, gy = 0) {
  const sp = skullSprites(sc); if (!sp) return;
  const k = sc * zoom, X = v => cx + (v - 393) * k, Y = v => cy + (v - 768) * k;
  const w = Math.round(sp.upper.width * zoom), h = Math.round(sp.upper.height * zoom), x = Math.round(X(298)), y = Math.round(Y(694));
  Pen(g, cx - 393 * k, cy - 768 * k, k).poly(SKULL, '#08040a');
  g.drawImage(sp.upper, x, y, w, h);
  g.drawImage(sp.jaw, x, y + Math.round(drop), w, h);
  const fl = 1 + Math.sin(t * 9) * .15 + (drop > 1 ? .4 : 0);
  const look = Math.min(1, Math.hypot(gx, gy));
  eyeL = [X(371 + gx * 8), Y(735 + gy * 6)];
  for (const [ex0, ey0] of [[371, 735], [411, 736]]) {
    if (look > .02) DISC.ell(X(ex0), Y(ey0), 12 * k, 11 * k, '#07040a');          // пустая глазница, по которой ходит огонёк
    const ex = ex0 + gx * 8, ey = ey0 + gy * 6;
    g.globalAlpha = .3; DISC.ell(X(ex), Y(ey), (10 - look * 4) * k * fl, (9 - look * 4) * k * fl, '#4fae18'); g.globalAlpha = 1;
    DISC.ell(X(ex), Y(ey), Math.max(1, (3 + look) * k * fl), Math.max(1, (3 + look) * k * fl), '#8bd13f'); g.fillStyle = '#f2ffd8'; g.fillRect(X(ex) - 1 | 0, Y(ey) - 1 | 0, 2, 2);
  }
}
let reveal = null;
function drawFinale(st, t, dt) {
  tickFire(dt);
  drawCity(t + 40, 1, dt, true);                                   // тот же горящий город, что и в игре
  drawParts(dt);
  g.globalAlpha = .58 * (st.end ? 1 : clamp(t / 1.4, 0, 1)); g.fillStyle = '#07030a'; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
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
    // дорисовываем только новые блоки: готовые копятся на своём холсте
    if (!reveal || reveal.art !== artSpr || rise < reveal.rise) {
      const q = [];
      for (let by = 0; by < artSpr.height; by += 4) for (let bx = 0; bx < artSpr.width; bx += 4) q.push([hash(bx * 3.1 + by * 7.7) * .55 + by / artSpr.height * .8, bx, by]);
      q.sort((m, n) => m[0] - n[0]); reveal = { art: artSpr, q, n: 0, c: mk(artSpr.width, artSpr.height), rise: 0 };
    }
    const need = rise * 1.35, rc = reveal.c.getContext('2d'); reveal.rise = rise;
    while (reveal.n < reveal.q.length && reveal.q[reveal.n][0] < need) { const [, bx, by] = reveal.q[reveal.n++]; rc.drawImage(artSpr, bx, by, 4, 4, bx, by, 4, 4); }
    g.drawImage(reveal.c, x, y + lift);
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
  if (st.end && t < 5.2 && RA) drawArrival(t, X, Y);
  else if (!st.end && t < 5.2) {
    const tx = Math.min(W - 24, X(690)), ty = Math.min(H - 3, Y(1245)), k = smooth(clamp(t / 2.8, 0, 1));
    drawHero(lerp(st.from === undefined ? tx : st.from, tx, k), lerp(GY + 9, ty, k), HERO_GAME, { t, hell: true, hand: [-20, -48] });
  }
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
    const yesText = st.end ? L().goOn : L().yes, noText = st.end ? L().refuse : L().no;
    let ws = clamp(Math.round(Math.min(W, H) / 62), 2, 4);
    const room = wide ? W * .3 : W - 16;
    while (ws > 1 && Math.max(textW(yesText, ws), textW(noText, ws)) + 22 > room) ws--;
    const bw = Math.max(textW(yesText, ws) + 22, textW(noText, ws) + 22, Math.ceil(64 / SC)), bh = Math.max(7 * ws + 12, Math.ceil(52 / SC));
    let yx, nx, by, ny;
    if (wide) { yx = Math.max(sl + bw / 2 + 4, Math.min(W * .18, W / 2 - 92 * big - bw / 2 - 6)); nx = Math.min(W - sr - bw / 2 - 4, Math.max(W * .82, W / 2 + 92 * big + bw / 2 + 6)); by = ny = H * .48; }
    else if (st.end) { yx = nx = W / 2; ny = Math.min(H * .9, H - bh / 2 - sb - 8); by = ny - bh - 7; }   // длинные слова — друг под другом
    else { yx = W * .23; nx = W * .77; by = ny = Math.min(H * .82, H - bh / 2 - sb - 10); }

    // вопрос (или прощальные слова) печатается по буквам
    const msg = ans === 'no' ? L().farewell : L().question, from = ans === 'no' ? st.at + 1.3 : 7.2;
    if (t >= from && ans !== 'yes' && !(st.end && ans)) {
      const lines = wrap(msg, Math.min(Math.floor((W - 12) / 6), low ? 52 : 26)), cw = Math.max(...lines.map(l => textW(l, 1)));
      const y0 = Math.round(wide ? H - lines.length * 11 - 6 - sb : Math.min(cy + 88 * big, by - bh / 2 - lines.length * 11 - 8));
      g.globalAlpha = .88; g.fillStyle = '#0a0508'; g.fillRect(W / 2 - cw / 2 - 5, y0 - 5, cw + 10, lines.length * 11 + 7); g.globalAlpha = 1;
      let chars = Math.floor((t - from) * 18);
      lines.forEach((l, i) => { text(g, l.slice(0, Math.max(0, chars)), W / 2 - textW(l, 1) / 2, y0 + i * 11, '#c8f59a', 1); chars -= l.length + 1; });
    }
    // YES / NO набираются печатными буквами
    const typed = Math.floor((t - 9.3) / .16);
    if (typed > 0) {
      if (st.readyAt === undefined && typed >= 5) st.readyAt = t;
      const locked = st.readyAt === undefined || t < st.readyAt + .5;
      const word = (label, x, by, n, mine) => {
        const on = !ans || ans === mine, x0 = Math.round(x - bw / 2), y0 = Math.round(by - bh / 2), sel = !locked && (ans ? ans === mine : st.sel === mine);
        g.globalAlpha = on ? (locked && !ans ? .55 : 1) : .2;
        if (sel) { g.fillStyle = '#4fae18'; g.fillRect(x0 - 3, y0 - 3, bw + 6, bh + 6); g.fillStyle = '#c8f59a'; g.fillRect(x0 - 1, y0 - 1, bw + 2, bh + 2); }
        g.fillStyle = sel ? '#14260c' : '#0a0508'; g.fillRect(x0, y0, bw, bh);
        if (sel) { g.fillStyle = '#c8f59a'; for (const [ax, d] of [[x0 + 4, 1], [x0 + bw - 5, -1]]) for (let i = 0; i < 3; i++) g.fillRect(ax + i * d, Math.round(by) - 2 + i, 1, 5 - i * 2); }
        g.fillStyle = ans === mine ? '#c8f59a' : '#d8cfb4'; g.fillRect(x0, y0, bw, 1); g.fillRect(x0, y0 + bh - 1, bw, 1); g.fillRect(x0, y0, 1, bh); g.fillRect(x0 + bw - 1, y0, 1, bh);
        text(g, label.slice(0, Math.max(0, n)), Math.round(x - textW(label, ws) / 2), Math.round(by - 3.5 * ws), ans === mine ? '#c8f59a' : '#f4ead0', ws, 'left', '#3a0503');
        g.globalAlpha = 1;
      };
      word(yesText, yx, by, typed, 'yes'); if (typed > 3) word(noText, nx, ny, st.end ? typed : typed - 3, 'no');
    }
    st.yn = { yes: [yx, by, bw, bh], no: [nx, ny, bw, bh], ready: st.readyAt !== undefined && t >= st.readyAt + .5 };
  }
  if (st.end) { if (t < 3.2) drawFog(t, 1 - t / 3.2); if (t < .7) { g.globalAlpha = 1 - t / .7; g.fillStyle = '#cbc7d3'; g.fillRect(0, 0, W, H); g.globalAlpha = 1; } }
}
/* машина выезжает из тумана и останавливается у подножия трона, водитель выходит */
function drawArrival(t, X, Y) {
  const s = RA.jeep, k = clamp(t / 2.4, 0, 1), e = 1 - Math.pow(1 - k, 3);
  const stop = Math.max(s.c.width / 2 + 4, Math.min(W * .3, X(150))), x = Math.round(lerp(-s.c.width, stop, e)), y = Math.round(Math.min(H - 6, Y(1225)) + (k < 1 && Math.sin(t * 30) > .5 ? 1 : 0));
  g.globalAlpha = .5; DISC.ell(x, y + 2, s.c.width * .42, 6, '#000'); g.globalAlpha = 1;
  g.drawImage(s.c, x - s.ax, y - s.ay);
  g.save(); g.translate(x - RA.ox, y - RA.oy); spinWheels(s, 0, 0, 0, -e * 26); g.restore();
  if (k < 1 && Math.random() < .3) part({ k: 'smoke', x: x - 24, y: y - 4, vx: -14, vy: -5, life: .8, r: 0 });
  if (t > 3) drawHero(Math.min(W - 24, lerp(x + 20, Math.max(x + s.c.width * .7, X(690)), clamp((t - 3) / 1.6, 0, 1))), Math.min(H - 3, Y(1245)), HERO_GAME, { t, hell: true, walk: t < 4.6 ? t * 1.4 : 0, hand: [-20, -48] });
}
/* экран блокировки: тот же череп из иллюстрации */
function drawSealed(t, left) {
  g.drawImage(skyHell, 0, 0); g.globalAlpha = .7; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
  g.globalAlpha = .5; DISC.ell(W / 2, H * .34, W * .3, W * .3, '#5a0d12'); g.globalAlpha = 1;
  drawSkull(W / 2, H * .34, Math.min(W * .8 / 182, H * .36 / 140), 1, 0, t);
  text(g, L().sealed, W / 2, H * .57, '#d3261c', 1, 'center');
  text(g, mmss(Math.ceil(left / 1000)), W / 2, H * .57 + 16, '#f4ead0', 3, 'center');
}

/* ============ ЭТАП 2: ДВЕ ГОЛОВЫ ВНУТРИ ЗРАЧКА ============ */
function place(el, x, y, w) { const s = el.style, v = [Math.round(x * SC) + 'px', Math.round(y * SC) + 'px', w ? Math.round(w * SC) + 'px' : '']; if (s.left !== v[0]) s.left = v[0]; if (s.top !== v[1]) s.top = v[1]; if (w && s.width !== v[2]) s.width = v[2]; }
/* железная табличка с адресом страницы; под ней — копировать и перейти */
function drawPlaque(Y, u, t) {
  const url = CFG.link.replace(/^https?:\/\/(www\.)?/, ''), cut = url.lastIndexOf('/') + 1, lines = [url.slice(0, cut), url.slice(cut)].filter(Boolean);
  const pw = Math.min(Y.boxW, Math.max(...lines.map(l => textW(l, 1))) + 26), ph = lines.length * 11 + 12, btnH = Math.ceil(46 / SC);
  const room = Y.bottom - ph - btnH * 2 - 12, cx = Y.boxX + Y.boxW / 2;
  const goal = Y.flank ? Math.max(Y.top, Math.round((Y.top + room) / 2)) : Math.min(Y.under, room);
  const e = 1 - Math.pow(1 - u, 3), px = Math.round(cx - pw / 2), py = Math.round(goal - (1 - e) * 26);
  g.globalAlpha = e;
  g.fillStyle = '#030203'; g.fillRect(px - 2, py - 2, pw + 4, ph + 4);
  g.fillStyle = '#8f7c7e'; g.fillRect(px, py, pw, ph); g.fillStyle = '#c3b0b0'; g.fillRect(px, py, pw, 1); g.fillStyle = '#4a3d42'; g.fillRect(px, py + ph - 2, pw, 2);
  g.fillStyle = '#12090c'; g.fillRect(px + 7, py + 3, pw - 14, ph - 7);
  for (const [rx, ry] of [[2, 2], [pw - 5, 2], [2, ph - 6], [pw - 5, ph - 6]]) { g.fillStyle = '#2a2024'; g.fillRect(px + rx, py + ry, 3, 3); g.fillStyle = '#d8c8c4'; g.fillRect(px + rx, py + ry, 1, 1); }
  lines.forEach((l, i) => text(g, l, Math.round(cx - textW(l, 1) / 2), py + 7 + i * 11, '#10f5f4', 1, 'left', '#043a3a'));
  g.globalAlpha = 1;
  if (u >= 1) { if (ui.prize.hidden) ui.prize.hidden = false; const bw = Math.min(Y.boxW, 200); place(ui.prize, cx - bw / 2, py + ph + 7, bw); }
}
function copyLink() {
  const done = ok => { if (ok) ui.copy.textContent = L().copied; ui.go.hidden = false; };
  const fallback = () => {
    const ta = document.createElement('textarea'); ta.value = CFG.link; ta.readOnly = true; ta.style.cssText = 'position:absolute;left:0;top:0;width:1px;height:1px;opacity:0;font-size:16px';
    dlg.appendChild(ta); ta.focus(); ta.select(); ta.setSelectionRange(0, CFG.link.length);
    let ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
    ta.remove(); done(ok);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(CFG.link).then(() => done(true), fallback); else fallback();
}

/* ============ ЗВУК ============ */
let audio = null, audioBad = false, players = [], actx = null, noiseBuf = null, master = null;
let muted = false; try { muted = localStorage.getItem('prah_mute') === '1'; } catch (e) {}
let vol = 1; try { const v = parseFloat(localStorage.getItem('prah_vol')); if (v >= 0 && v <= 1) vol = v; } catch (e) {}
let sfxBus = null;
/* Громкость всей игры. Трек играет обычным плеером без обработки; на айфоне его громкость
   из страницы не меняется — там (и только если игрок убавил) пропускаем его через один регулятор. */
function applyVolume() {
  if (master) master.gain.value = muted ? 0 : vol;
  for (const a of players) {
    if (a.gain) { a.gain.gain.value = vol; continue; }
    try { a.volume = vol; } catch (e) {}
    if (vol < 1 && Math.abs(a.volume - vol) > .01 && actx && master && !a.bad) {
      try { const src = actx.createMediaElementSource(a); a.gain = actx.createGain(); a.gain.gain.value = vol; src.connect(a.gain); a.gain.connect(actx.destination); } catch (e) { a.gain = null; }
    }
  }
}
/* звук выключен — молчат музыка, взрывы и голос черепа; игра идёт по своим часам и не замечает */
function applyMute() {
  if (audio && audioWanted) audio.muted = muted;
  applyVolume();
  if (muted) hush();
  if (ui.snd) { ui.snd.classList.toggle('off', muted); ui.snd.setAttribute('aria-pressed', String(muted)); ui.snd.setAttribute('aria-label', muted ? 'Turn sound on' : 'Turn sound off'); }
}
function initAudio() {
  if (!players.length) players = [CFG.music, CFG.road.music].map(src => {
    const a = new Audio(); a.preload = 'auto';
    a.addEventListener('error', () => { a.bad = true; if (a === audio) audioBad = true; });
    a.src = src; return a;
  });
  audio = players[0]; audioBad = !!audio.bad; audioWanted = false;
  for (const a of players) {                  // «разблокировка» обоих треков по клику (iOS)
    a.muted = true;
    const p = a.play();
    if (p) p.then(() => { if (!(audioWanted && a === audio)) { a.pause(); a.currentTime = 0; } a.muted = muted; }).catch(() => { a.muted = muted; });
  }
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    actx.resume();
    if (!master) {
      master = actx.createGain(); master.connect(actx.destination);
      sfxBus = actx.createDynamicsCompressor(); sfxBus.threshold.value = -14; sfxBus.ratio.value = 8; sfxBus.attack.value = .003; sfxBus.release.value = .2; sfxBus.connect(master);   // наслоение эффектов не клиппирует
    }
    applyVolume();
    if (!noiseBuf) { noiseBuf = actx.createBuffer(1, actx.sampleRate * 2, actx.sampleRate); const d = noiseBuf.getChannelData(0); let last = 0; for (let i = 0; i < d.length; i++) { last = (last + (Math.random() * 2 - 1) * .25) * .96; d[i] = last * 2 + (Math.random() * 2 - 1) * .3; } }
  } catch (e) { actx = null; }
}
let audioWanted = false;
function startMusic(n = 0) {
  if (players.length) { if (audio && audio !== players[n]) audio.pause(); audio = players[n]; audioBad = !!audio.bad; }
  audioWanted = true; if (!audio || audioBad) return; try { audio.currentTime = 0; } catch (e) {} audio.muted = muted; const p = audio.play(); if (p) p.catch(() => {}); }
function stopMusic() { audioWanted = false; if (audio) audio.pause(); }
function sfx(kind, o = {}) {
  if (!actx || !sfxBus) return;
  const P = { fire: [1800, 600, .22, .12, 'bandpass'], boom: [900, 60, .6, .35, 'lowpass'], hit: [2500, 1200, .1, .15, 'bandpass'], nuke: [600, 30, 4.5, 1, 'lowpass'], crash: [500, 45, 1.6, .6, 'lowpass'], gun: [1300, 220, .09, .13, 'lowpass'], drag: [3200, 5600, 1.6, .06, 'highpass'], exhale: [1600, 420, 1.9, .12, 'lowpass'], laugh: [700, 450, .11, .35, 'bandpass'],
    far: [280, 40, 1.3, .4, 'lowpass'], burst: [2400, 500, .075, .2, 'bandpass'], screech: [2700, 1900, .24, .2, 'bandpass'], clatter: [3400, 900, .12, .2, 'bandpass'], collapse: [700, 90, 1.1, .3, 'lowpass'] }[kind];
  const now = actx.currentTime + (o.at || 0), len = o.len || P[2], src = actx.createBufferSource(), f = actx.createBiquadFilter(), v = actx.createGain();
  src.buffer = noiseBuf; src.loop = true; f.type = P[4]; f.Q.value = kind === 'laugh' ? 6 : kind === 'screech' ? 14 : 1;
  f.frequency.setValueAtTime(P[0], now); f.frequency.exponentialRampToValueAtTime(P[1], now + len);
  v.gain.setValueAtTime(P[3] * (o.vol === undefined ? 1 : o.vol), now); v.gain.exponentialRampToValueAtTime(.001, now + len);
  src.connect(f); f.connect(v); panned(v, o.pan); src.start(now, Math.random()); src.stop(now + len);
}
function panned(node, pan) {
  if (pan && actx.createStereoPanner) { const s = actx.createStereoPanner(); s.pan.value = clamp(pan, -1, 1); node.connect(s); s.connect(sfxBus); } else node.connect(sfxBus);
}
/* тон с плавной атакой и затуханием: свист бомбы, птицы, аккорд */
function tone(f0, f1, len, level, o = {}) {
  if (!actx || !sfxBus) return;
  const now = actx.currentTime + (o.at || 0), a = o.attack || .03, os = actx.createOscillator(), v = actx.createGain();
  os.type = o.type || 'sine'; os.frequency.setValueAtTime(f0, now); os.frequency.exponentialRampToValueAtTime(f1, now + len);
  v.gain.setValueAtTime(.0001, now); v.gain.linearRampToValueAtTime(level, now + a); v.gain.exponentialRampToValueAtTime(.0005, now + len);
  os.connect(v); if (o.echo) { const d = actx.createDelay(1), fb = actx.createGain(), lp = actx.createBiquadFilter(); d.delayTime.value = o.echo; fb.gain.value = .5; lp.type = 'lowpass'; lp.frequency.value = 1400; v.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(sfxBus); setTimeout(() => { try { fb.disconnect(); lp.disconnect(); } catch (e) {} }, (len + 4) * 1000); }
  panned(v, o.pan); os.start(now); os.stop(now + len + .05);
}
/* непрерывные звуки (мотор, ветер, гул): set(громкость, высота), stop() */
let loops = {};
function loopSound(name) {
  if (loops[name]) return loops[name];
  if (!actx || !sfxBus) return null;
  const v = actx.createGain(), f = actx.createBiquadFilter(), nodes = []; v.gain.value = 0; f.type = 'lowpass'; f.connect(v); v.connect(sfxBus);
  const osc = (type, mult, gain) => { const o = actx.createOscillator(), q = actx.createGain(); o.type = type; q.gain.value = gain; o.connect(q); q.connect(f); o.start(); nodes.push(o); return [o, mult]; };
  const noise = gain => { const o = actx.createBufferSource(), q = actx.createGain(); o.buffer = noiseBuf; o.loop = true; q.gain.value = gain; o.connect(q); q.connect(f); o.start(0, Math.random()); nodes.push(o); };
  let oscs = [];
  if (name === 'engine') { oscs = [osc('sawtooth', 1, .5), osc('square', .5, .5), osc('sawtooth', 2.02, .18)]; f.frequency.value = 420; }
  else if (name === 'rumble') { noise(1); f.frequency.value = 110; }
  else if (name === 'wind') { noise(.5); f.frequency.value = 520; const lfo = actx.createOscillator(), d = actx.createGain(); lfo.frequency.value = .13; d.gain.value = 240; lfo.connect(d); d.connect(f.frequency); lfo.start(); nodes.push(lfo); }
  else if (name === 'dread') { oscs = [osc('sawtooth', 1, .5), osc('sawtooth', 1.06, .45), osc('sine', .5, .7)]; f.frequency.value = 260; }
  return (loops[name] = {
    set(level, freq) { const now = actx.currentTime; v.gain.setTargetAtTime(level, now, .12); if (freq) for (const [o, m] of oscs) o.frequency.setTargetAtTime(freq * m, now, .08); },
    stop(fade = .15) { const now = actx.currentTime; v.gain.cancelScheduledValues(now); v.gain.setTargetAtTime(0, now, fade / 3); for (const n of nodes) try { n.stop(now + fade + .1); } catch (e) {} delete loops[name]; }
  });
}
function stopLoops(fade) { for (const k in loops) loops[k].stop(fade); }
/* Украинская озвучка записана заранее (voice-uk.js) и звучит на любом устройстве; остальное читает голос браузера */
let voiceBuf = null, voiceAsked = false, voiceNode = null;
const VOICE_PITCH = { s: .1 };                     // s — череп
function loadVoice() {
  if (lang !== 'uk' || voiceBuf || voiceAsked || !actx) return;
  voiceAsked = true;
  const decode = () => {
    const bin = atob(window.PRAH_VOICE_UK.data), a = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    actx.decodeAudioData(a.buffer, b => { voiceBuf = b; }, () => { voiceAsked = false; });
  };
  if (window.PRAH_VOICE_UK) return decode();
  const sc = document.createElement('script'); sc.src = 'voice-uk.js?v=15';
  sc.onload = decode; sc.onerror = () => { voiceAsked = false; sc.remove(); };
  document.head.appendChild(sc);
}
function duck(on) { if (audio && !audio.gain) try { audio.volume = on ? .35 * vol : vol; } catch (e) {} }
function hush() {
  if (voiceNode) { const n = voiceNode; voiceNode = null; try { n.stop(); } catch (e) {} duck(false); }
  if (window.speechSynthesis) speechSynthesis.cancel();
}
/* вернёт длину записи в секундах или 0, если читает браузер */
function speak(line, who = 's', delay = 0) {
  try {
    hush(); if (muted) return 0;
    const clip = lang === 'uk' && voiceBuf && window.PRAH_VOICE_UK.map[who + '|' + line.replace(/^'.*?'\.\.\. /, '')];
    if (clip && master) {
      const src = actx.createBufferSource(), v = actx.createGain(); src.buffer = voiceBuf; v.gain.value = 1.3;
      src.connect(v); v.connect(master); voiceNode = src; duck(true);
      src.onended = () => { if (voiceNode === src) { voiceNode = null; duck(false); } };
      src.start(actx.currentTime + delay, clip[0], clip[1]);
      return clip[1];
    }
    const sy = window.speechSynthesis; if (!sy) return 0;
    const u = new SpeechSynthesisUtterance(line);
    u.lang = lang === 'uk' ? 'uk-UA' : 'en-US'; u.pitch = VOICE_PITCH[who]; u.rate = .9; u.volume = 1;
    const all = sy.getVoices(), own = all.filter(v => (lang === 'uk' ? /^uk/i : /^en/i).test(v.lang));
    if (lang === 'uk' && all.length && !own.length) return 0;            // украинского голоса нет — не читать чужим
    const v = own.find(v => /daniel|george|david|male|fred|alex/i.test(v.name) && !/female/i.test(v.name)) || (lang === 'uk' ? own[0] : null);
    if (v) u.voice = v;
    u.onend = () => { if (state === 'throne') scene.talkUntil = stateT; };
    sy.speak(u); return 0;
  } catch (e) { return 0; }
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
let state = 'off', stateT = 0, game = null, scene = {}, raf = 0, last = 0, paused = false, banner = { t: 9, i: 0 };
const input = { left: false, right: false, fireHeld: false, fireDown: false };
let kickL = 0, moveT = 0, musicStall = 0, lastCT = 0, played = 0, seekWait = 0;

function setState(s) {
  state = s; stateT = 0; if (s === 'nuke' || s === 'throne' || s === 'locked' || s === 'nightmare' || s === 'dawn') hush();
  showPads();
  ui.yes.hidden = ui.no.hidden = true;
  if (s !== 'intro') ui.skip.hidden = true;
  if (ui.snd) ui.snd.hidden = !(s === 'intro' || s === 'game' || s === 'nuke' || s === 'throne' || s === 'road' || s === 'nightmare' || s === 'dawn');
  ui.pause.hidden = !PAUSABLE[s]; ui.home.hidden = true; stopLoops(s === 'throne' ? .8 : .15);
  ui.lang.hidden = !(s === 'intro' && scene.pick); ui.prize.hidden = true; ui.go.hidden = true; ui.copy.textContent = L().copy;
}

function markLang() { ui.lang.querySelectorAll('button').forEach(b => b.classList.toggle('sel', b.dataset.l === lang)); }
function applyLang() {
  dlg.lang = lang; ui.skip.textContent = L().skip; ui.fire.textContent = L().fire;
  ui.copy.textContent = L().copy; ui.go.textContent = L().go; ui.go.href = CFG.link;
  ui.yes.setAttribute('aria-label', L().yes); ui.no.setAttribute('aria-label', L().no);
}
function pickLang(v) {
  if (state !== 'intro' || !scene.pick) return;
  lang = v; try { localStorage.setItem('prah_lang', v); } catch (e) {}
  applyLang(); loadVoice(); scene.pick = false; ui.lang.hidden = true;
  let seen = false; try { seen = !!localStorage.getItem('prah_seen'); } catch (e) {}
  ui.skip.hidden = !seen;
}
function open() {
  if (dlg.open) return;
  if (!artImg.src) artImg.src = 'gravehouse.webp';
  try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) {}   // айфон разрешает голос только после касания
  userPaused = false; ui.pausebox.hidden = true; if (actx) actx.resume();
  dlg.showModal(); safe = null; document.documentElement.style.overflow = 'hidden'; game = null; parts = []; shake = 0; paused = false; scene = {}; resetDamage();
  skyCalm = null; resize();
  if (lockLeft() > 0) setState('locked');
  else {
    initAudio(); loadVoice(); scene.pick = true; setState('intro'); markLang();
  }
  last = 0; cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
}
function close() { if (dlg.open) dlg.close(); }
dlg.addEventListener('close', () => {
  cancelAnimationFrame(raf); stopMusic(); hush(); stopLoops(); userPaused = false; ui.pausebox.hidden = ui.home.hidden = true;
  if (state === 'game' || state === 'nuke' || state === 'dead') endTry();
  state = 'off'; game = null; dlg.style.cursor = ''; dlg.classList.remove('burning'); ui.x.hidden = false; document.documentElement.style.overflow = ''; input.left = input.right = input.fireHeld = input.fireDown = false;
  [ui.l, ui.r, ui.fire, ui.ll, ui.lr].forEach(b => b.classList.remove('on'));
  ui.lang.hidden = ui.prize.hidden = ui.ll.hidden = ui.lr.hidden = true; movesQ.length = 0;
});

function startGame() {
  useTry();
  const d = audio ? audio.duration : 0;
  game = newGame(field, d > CFG.duration * .9 && d < CFG.duration * 1.1 ? d : CFG.duration);
  parts = parts.filter(p => p.k !== 'spark'); banner = { t: 0, i: 0 }; resetDamage(); resetAir();
  setState('game'); startMusic(); musicStall = 0; lastCT = 0; played = 0; seekWait = 0;
  try { localStorage.setItem('prah_seen', '1'); } catch (e) {}
}

/* ============ КАДРЫ ============ */
const T_WALK = 4.5, T_STAND = 6.6, T_DRAG = 8.4, T_EXHALE = 11.2, T_TOSS = 13, T_LAND = 13.9, T_FIRE = 14.9;   // пришёл, затянулся, выдохнул, бросил окурок — и пожар
let laughBeat = -1, fired = false;
function frameIntro(dt) {
  if (scene.pick) {                                        // город цел и живёт, ждём выбора языка
    scene.idle = (scene.idle || 0) + dt; stateT = 0; tickFire(dt); drawCity(scene.idle, 0, dt); drawParts(dt);
    if (scene.idle < 1.2) { g.globalAlpha = 1 - scene.idle / 1.2; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    return;
  }
  const t = stateT;
  if (!scene.started) { scene.started = true; fired = false; laughBeat = -1; }
  tickFire(dt);
  if (t >= T_FIRE && !fired) { fired = true; ignite(); startGame(); return frameGame(0); }
  drawCity(t + (scene.idle || 0), 0, dt);
  drawIntroMan(t);
  drawParts(dt);
}
/* окно с репликой над головой: текст печатается по буквам */
function speechBubble(line, x, headY, sc, typed, bw, alpha = 1) {
  const lines = wrap(line, Math.floor((bw - 8) / (6 * sc))), lh = 9 * sc, bh = lines.length * lh + 9;
  const bx = Math.round(clamp(x - bw / 2, 5, W - bw - 5)), by = Math.round(Math.max(48 / SC + 4, headY - bh - 14)), P = Pen(g);
  g.globalAlpha = alpha;
  g.fillStyle = '#08060a'; g.fillRect(bx - 2, by - 2, bw + 4, bh + 4); g.fillRect(bx, by - 3, bw, bh + 6);
  g.fillStyle = '#e9e1c6'; g.fillRect(bx, by, bw, bh);
  g.fillStyle = '#7a1418'; g.fillRect(bx + 2, by + 2, bw - 4, 1); g.fillRect(bx + 2, by + bh - 3, bw - 4, 1);
  const tx = clamp(x, bx + 10, bx + bw - 10);
  P.poly([[tx - 7, by + bh + 2], [tx + 7, by + bh + 2], [tx + 1, by + bh + 10]], '#08060a'); P.poly([[tx - 5, by + bh], [tx + 5, by + bh], [tx + 1, by + bh + 7]], '#e9e1c6');
  let left = typed;
  lines.forEach((l, i) => { text(g, l.slice(0, Math.max(0, left)), Math.round(bx + bw / 2 - textW(l, sc) / 2), by + 5 + i * lh, '#2a0508', sc, 'left', null); left -= l.length + 1; });
  g.globalAlpha = 1;
}
const heroK = () => clamp(H * .138 / 98, .435, .67);   // крохотный человечек
/* окурок летит дугой, кувыркается, падает и рассыпает искры — от него занимается пожар */
function tossedCig(t, m, x, feet, k) {
  if (!scene.from) scene.from = [m.tip[0], m.tip[1]];
  const [x0, y0] = scene.from, D = T_LAND - T_TOSS, u = clamp((t - T_TOSS) / D, 0, 1), landX = Math.max(10, x - 120 * k), landY = feet;
  const G = 620 * k, vy = (y0 - landY + .5 * G * D * D) / D, age = u * D;
  const cx = lerp(x0, landX, u), cy = y0 - vy * age + .5 * G * age * age, a = u < 1 ? age * 17 : .25;
  const dx = Math.cos(a), dy = Math.sin(a), len = Math.max(6, 12 * k);
  for (let i = 0; i < len; i++) { const q = i - len / 2; g.fillStyle = i < len * .3 ? '#e0912f' : i < len - 2 ? '#f6f2e8' : '#ff5a1a'; g.fillRect(Math.round(cx + dx * q), Math.round(cy + dy * q), 2, 2); }
  const ex = cx + dx * len / 2, ey = cy + dy * len / 2;
  g.globalAlpha = .3; DISC.ell(ex, ey, 4, 4, '#ff5a1a'); g.globalAlpha = 1;
  if (u < 1) for (let i = 1; i < 5; i++) { const v = Math.max(0, u - i * .045), av = v * D; g.globalAlpha = .7 - i * .14; g.fillStyle = '#ffb45a'; g.fillRect(Math.round(lerp(x0, landX, v)), Math.round(y0 - vy * av + .5 * G * av * av), 1, 1); }
  g.globalAlpha = 1;
  if (t >= T_LAND) {
    if (!scene.landed) { scene.landed = true; sfx('hit'); for (let i = 0; i < 22; i++) part({ k: 'spark', x: landX, y: landY - 1, vx: (Math.random() - .5) * 70, vy: -20 - Math.random() * 60, life: .3 + Math.random() * .6 }); }
    const f = smooth((t - T_LAND) / (T_FIRE - T_LAND));          // огонёк разрастается до вспышки
    g.globalAlpha = .12 + f * .1; DISC.ell(landX, landY, 8 + f * 36, 4 + f * 9, '#ff7a1a'); DISC.ell(landX, landY, 4 + f * 20, 2 + f * 5, '#ffb45a'); g.globalAlpha = 1;
    for (let i = 0; i < 4 + f * 16; i++) { const fx = landX + (hash(i) - .5) * (6 + f * 40), fh = (2 + hash(i + 5) * (4 + f * 16)) * (.6 + .4 * Math.sin(t * 19 + i * 2)); g.fillStyle = i % 3 ? '#ff6a1a' : '#ffd36a'; g.fillRect(Math.round(fx), Math.round(landY - fh), 2, Math.max(1, Math.round(fh))); }
  }
}
const smooth = v => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
/* клуб дыма: мягкий, из двух кружков */
function puffAt(x, y, r, a) {
  g.globalAlpha = a * .55; DISC.ell(x, y, r, r * .85, '#8e8a96');
  g.globalAlpha = a; DISC.ell(x - r * .2, y - r * .2, r * .65, r * .55, '#d9d6de');
  g.globalAlpha = 1;
}
function drawIntroMan(t) {
  if (t < T_WALK) return;
  const k = heroK(), feet = Math.min(H - 4, GY + 14);
  const inU = clamp((t - T_WALK) / (T_STAND - T_WALK), 0, 1);
  const x = lerp(-40 * k, W / 2, inU);
  const o = { t, hand: [-21, -50], cig: t < T_TOSS };
  g.globalAlpha = .3 * inU; g.fillStyle = '#05030a'; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
  g.globalAlpha = .12 * inU; DISC.ell(x, feet - 50 * k, 52 * k, 66 * k, '#c3121a'); g.globalAlpha = 1;
  const drag = smooth((t - T_DRAG - .7) / .6) * (1 - smooth((t - T_EXHALE + .5) / .5));      // тянет
  if (inU < 1) o.walk = (t - T_WALK) * .9;
  else {
    o.lift = smooth((t - T_DRAG + .2) / .6);                      // сдвигает противогаз на лоб
    o.puff = smooth((t - T_DRAG - .2) / .6) * (1 - smooth((t - T_EXHALE) / .7));
    o.headY = -smooth((t - T_EXHALE) / .5) * 2;                   // запрокидывает голову на выдохе
    const wind = smooth((t - T_TOSS + .45) / .35) * (1 - smooth((t - T_TOSS + .1) / .12));        // замах к груди
    const flick = smooth((t - T_TOSS + .1) / .12) * (1 - smooth((t - T_TOSS - .35) / .45));       // щелчком в сторону
    o.hand = [-21 + wind * 9 - flick * 14, -50 - wind * 12 - flick * 18];
    if (t > T_TOSS + .5) o.lift *= 1 - smooth((t - T_TOSS - .5) / .5);                             // противогаз обратно на лицо
    const u = t - T_STAND;
    if (u < 1.5) {                                                // короткий смешок
      const ha = Math.max(0, Math.sin(u * 13)); o.bob = -ha * 3; o.headY = -ha * 2; o.headX = Math.sin(u * 4) * 2.5;
      const beat = Math.floor(u * 4.1); if (beat !== laughBeat && u < 1.2) { laughBeat = beat; sfx('laugh'); }
    }
  }
  if (t >= T_DRAG + .7 && !scene.dragged) { scene.dragged = true; sfx('drag'); }
  if (t >= T_EXHALE + .3 && !scene.exhaled) { scene.exhaled = true; sfx('exhale'); }
  const m = drawHero(x, feet, k, o);
  const [ex, ey] = m.tip, glow = .35 + drag * .65;               // уголёк разгорается на затяжке
  if (t >= T_TOSS) return tossedCig(t, m, x, feet, k), exhaleSmoke(t, m, k);
  g.globalAlpha = .25 * glow; DISC.ell(ex, ey, 3 + drag * 6, 3 + drag * 6, '#ff5a1a'); g.globalAlpha = 1;
  g.fillStyle = '#ff5a1a'; g.fillRect(Math.round(ex) - 1, Math.round(ey) - 1, 2, 2);
  if (drag > .5) { g.fillStyle = '#ffe9a0'; g.fillRect(Math.round(ex) - 1, Math.round(ey) - 1, 1, 1); }
  for (let i = 0; i < 9; i++) {                                  // тонкая струйка от сигареты
    const u = (t * .55 + i / 9) % 1;
    g.globalAlpha = (1 - u) * .6; g.fillStyle = '#cfccd6'; g.fillRect(Math.round(ex + Math.sin(u * 7 + t * 2) * u * 4), Math.round(ey - 2 - u * 26 * k * 1.6), 1, 2); g.globalAlpha = 1;
  }
  exhaleSmoke(t, m, k);
}
function exhaleSmoke(t, m, k) {
  const [mx, my] = m.mouth, K = Math.max(.8, k * 1.7);           // выдох: облако расходится и тает
  for (let i = 0; i < 46; i++) {
    const age = t - T_EXHALE - .25 - i * .03; if (age < 0 || age > 2.6) continue;
    const e = 1 - Math.exp(-age * 1.7), dx = (14 + hash(i) * 34) * e * K, dy = ((hash(i + 9) - .5) * 14 * e - age * age * 3.5 - age * 4) * K;
    puffAt(mx + dx, my + dy, (1.2 + e * (3 + hash(i + 4) * 5)) * K, clamp(1 - age / 2.6, 0, 1) * .8);
  }
}

/* ---------- уличный бой вокруг: автоматы, взрывы, свист бомб, трассеры, дым ----------
   Всё считается по кадрам (пауза останавливает и это), звук и картинка рождаются одним событием. */
let amb = null;
function newAmbient(G) { return { G, gun: 1.6, far: 3, near: 8, smoke: 0, shots: [], tr: [], fl: [], heard: new Set() }; }
function drawAmbient(G, dt) {
  if (!amb || amb.G !== G) amb = newAmbient(G);
  const A = amb, s = G.stage, rnd = (a, b) => a + Math.random() * (b - a), Q = Pen(g);
  if (dt > 0) {
    // очереди из автоматов: слева или справа, с задержками
    if ((A.gun -= dt) <= 0) {
      A.gun = rnd(...[[2.4, 4.2], [1.6, 3], [.8, 2]][s]);
      const side = Math.random() < .5 ? -1 : 1, x = side < 0 ? rnd(2, W * .22) : rnd(W * .78, W - 2), y = rnd(BASE - 62, BASE - 8), n = 3 + Math.floor(Math.random() * (4 + s * 2));
      const tx = x - side * rnd(W * .2, W * .9), ty = rnd(H * .12, H * .5), pan = side * rnd(.45, 1), loud = rnd(.35, .8);
      for (let i = 0; i < n; i++) A.shots.push({ at: i * .085, x, y, tx: tx + rnd(-14, 14), ty: ty + rnd(-12, 12) });
      for (let i = 0; i < n; i++) sfx('burst', { at: i * .085, pan, vol: loud });
    }
    for (let i = A.shots.length - 1; i >= 0; i--) {
      const q = A.shots[i]; if ((q.at -= dt) > 0) continue;
      A.shots.splice(i, 1); A.fl.push({ x: q.x, y: q.y, t: 0, life: .09, r: 4, c: '#ffe9a0' });
      const l = Math.hypot(q.tx - q.x, q.ty - q.y) || 1; A.tr.push({ x: q.x, y: q.y, vx: (q.tx - q.x) / l * 300, vy: (q.ty - q.y) / l * 300, t: 0, life: l / 300 });
    }
    // дальняя артиллерия: зарево за домами, потом глухой раскат
    if ((A.far -= dt) <= 0) {
      A.far = rnd(...[[5, 8], [3.2, 5.5], [1.8, 3.6]][s]);
      const x = rnd(0, W), lag = rnd(.2, .7);
      A.fl.push({ x, y: BASE - rnd(30, 70), t: 0, life: .5, r: rnd(18, 34), c: '#ff9a30', glow: true });
      sfx('far', { at: lag, pan: x / W * 2 - 1, vol: rnd(.4, .7) });
    }
    // близкий разрыв у края экрана: вспышка, обломки, тряска
    if ((A.near -= dt) <= 0) {
      A.near = rnd(...[[11, 16], [8, 12], [5, 8]][s]);
      const side = Math.random() < .5 ? -1 : 1, x = side < 0 ? rnd(4, W * .16) : rnd(W * .84, W - 4), y = BASE - rnd(4, 40);
      boom(x, y, 14 + s * 4, 7 + s); A.fl.push({ x, y, t: 0, life: .35, r: 30, c: '#ffb050', glow: true });
      shake = Math.max(shake, 3 + s); sfx('boom', { pan: side * .7, vol: .65 });
    }
    // столбы дыма: два, три, пять
    if ((A.smoke -= dt) <= 0) {
      A.smoke = .22;
      const cols = [2, 3, 5][s], i = Math.floor(Math.random() * cols), x = W * (.08 + .84 * hash(i * 7 + 3));
      part({ k: 'smoke', x: x + rnd(-3, 3), y: BASE - 34 - hash(i + 11) * 30, vx: rnd(2, 6), vy: rnd(-17, -11), life: rnd(2.2, 3.4), r: 1 });
    }
    // свист подлёта: когда бомба опустилась на треть
    for (const b of G.bombs) if (b.y > G.f.gy * .3 && !A.heard.has(b)) { A.heard.add(b); tone(1500 + Math.random() * 300, 520, 1.1, b.heavy ? .05 : .028, { attack: .5, pan: b.x / W * 2 - 1 }); }
  }
  for (let i = A.fl.length - 1; i >= 0; i--) {
    const f = A.fl[i]; f.t += dt; if (f.t >= f.life) { A.fl.splice(i, 1); continue; }
    const a = 1 - f.t / f.life;
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = (f.glow ? .35 : .9) * a; DISC.ell(f.x, f.y, f.r, f.r * (f.glow ? .7 : .8), f.c);
    if (f.glow) DISC.ell(f.x, f.y, f.r * .5, f.r * .35, f.c);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  }
  for (let i = A.tr.length - 1; i >= 0; i--) {
    const q = A.tr[i]; q.t += dt; if (q.t >= q.life) { A.tr.splice(i, 1); continue; }
    q.x += q.vx * dt; q.y += q.vy * dt;
    Q.line(q.x - q.vx * .045, q.y - q.vy * .045, q.x, q.y, '#ffc040', 1); g.fillStyle = '#fff6c0'; g.fillRect(q.x | 0, q.y | 0, 1, 1);
  }
}

/* ============ ДАЛЬНИЙ НАЛЁТ: только картинка, на игру не влияет ============ */
const FAR_FALL = 5;                                              // сколько секунд дальняя бомба летит до крыш
const FAR_KILLS = [.09, .22, .40, .50, .60, .73, .82, .925];     // когда (доля длины уровня) одну сбивают в небе: 2 + 3 + 3
let raid = null;
function drawRaid(G, dt) {
  if (!raid || raid.G !== G) raid = { G, next: 8.5, k: 0, bombs: [], shots: [], p: [] };
  const R = raid, t = G.t, Q = Pen(g), rnd = (a, b) => a + Math.random() * (b - a);     // свой случай: очередь настоящих бомб не трогаем
  const roofAt = x => { const i = roofs.findIndex((r, n) => !dmg.gone.has(n) && Math.abs(r.x - x) < r.w / 2); return clamp(i < 0 ? BASE - 34 : roofs[i].y, H * .34, BASE - 24); };
  const at = (b, time) => { const u = clamp((time - b.t0) / (b.at - b.t0), 0, 1); return [lerp(b.x0, b.x1, u), lerp(-8, b.y1, Math.pow(u, 1.5))]; };
  const add = o => R.p.push(Object.assign({ t: 0, vx: 0, vy: 0, g: 0 }, o));
  const groundHit = (x, y, loud) => {
    add({ k: 'flash', x, y, life: .55, r: 36 }); add({ k: 'ring', x, y: y - 4, life: .5, r: 30 });
    for (let i = 0; i < 11; i++) add({ k: 'fire', x: x + rnd(-8, 8), y: y - rnd(0, 8), vx: rnd(-9, 9), vy: rnd(-34, -8), life: rnd(.7, 1.3), r: rnd(4, 9) });
    for (let i = 0; i < 16; i++) add({ k: 'spark', x, y, vx: rnd(-55, 55), vy: rnd(-85, -20), g: 90, life: rnd(.5, 1.1) });
    for (let i = 0; i < 8; i++) add({ k: 'smoke', x: x + rnd(-6, 6), y: y - i * 5, vx: rnd(1, 5), vy: rnd(-15, -7), life: rnd(2.6, 4.2), r: rnd(3.5, 6.5) });
    if (loud) sfx('far', { pan: x / W * 2 - 1, vol: .6 });
  };
  const airHit = (x, y) => {                                     // сбили: вспышка, ударное кольцо, горящие обломки и облако
    add({ k: 'flash', x, y, life: .4, r: 34 }); add({ k: 'ring', x, y, life: .55, r: 26 });
    for (let i = 0; i < 9; i++) add({ k: 'fire', x: x + rnd(-6, 6), y: y + rnd(-5, 5), vx: rnd(-10, 10), vy: rnd(-8, 8), life: rnd(.45, .9), r: rnd(3.5, 8) });
    for (let i = 0; i < 16; i++) add({ k: 'spark', x, y, vx: rnd(-70, 70), vy: rnd(-70, 40), g: 70, life: rnd(.4, 1) });
    for (let i = 0; i < 5; i++) add({ k: 'deb', x, y, vx: rnd(-34, 34), vy: rnd(-30, 8), g: 55, life: rnd(1.1, 1.9), acc: 0 });
    for (let i = 0; i < 5; i++) add({ k: 'smoke', x: x + rnd(-7, 7), y: y + rnd(-5, 5), vx: rnd(2, 6), vy: rnd(-6, -1), life: rnd(1.8, 3), r: rnd(3, 6) });
    sfx('boom', { pan: x / W * 2 - 1, vol: .45 });
  };
  if (dt > 0) {
    // залп по городу: взрывы раз в 8–9 секунд
    if (t >= R.next - FAR_FALL) {
      const n = G.stage ? 3 : 2;
      if (R.next < G.D - 3 && t < R.next) for (let i = 0; i < n; i++) {
        const x1 = W * (.06 + .88 * (i + rnd(.15, .85)) / n), land = R.next + i * .35;
        R.bombs.push({ x0: x1 + rnd(-24, 24), x1, y1: roofAt(x1), t0: land - FAR_FALL * rnd(.88, 1), at: land, lead: !i });
      }
      R.next += rnd(8, 9);
    }
    // бомбы, которые собьют: запускаются так, чтобы перехват пришёлся на свой момент
    while (R.k < FAR_KILLS.length && t >= FAR_KILLS[R.k] * G.D - 3.4) {
      const kill = FAR_KILLS[R.k] * G.D, n = R.k++; if (t > kill - 1.4) continue;
      const kx = W * (n % 2 ? rnd(.62, .8) : rnd(.2, .38)), ky = H * rnd(.23, .34), y1 = BASE - 20, u = Math.pow((ky + 8) / (y1 + 8), 1 / 1.5), t0 = kill - FAR_FALL * u;
      const x0 = kx + rnd(-14, 14), x1 = x0 + (kx - x0) / u, gx = clamp(kx + (n % 2 ? -1 : 1) * W * rnd(.26, .42), 8, W - 8);
      R.bombs.push({ x0, x1, y1, t0, at: t0 + FAR_FALL, kill, kx, ky, gx, gy: roofAt(gx), type: n % 3, acc: 0, fired: false });
    }
  }
  for (let i = R.bombs.length - 1; i >= 0; i--) {
    const b = R.bombs[i]; if (t < b.t0) continue;
    if (b.kill !== undefined && t >= b.kill) { R.bombs.splice(i, 1); airHit(b.kx, b.ky); continue; }
    if (b.kill === undefined && t >= b.at) { R.bombs.splice(i, 1); groundHit(b.x1, b.y1, b.lead); continue; }
    const [x, y] = at(b, t), [px, py] = at(b, t - .12), l = Math.hypot(x - px, y - py) || 1, dx = (x - px) / l, dy = (y - py) / l, k = b.kill === undefined ? 1 : 1.5;
    for (let j = 1; j < 9; j++) { g.globalAlpha = .75 - j * .075; g.fillStyle = j < 3 ? '#ffc060' : '#b0a0ae'; g.fillRect(Math.round(x - dx * (5 * k + j * 3)), Math.round(y - dy * (5 * k + j * 3)), 1, 2); }
    g.globalAlpha = 1;
    Q.line(x - dx * 5 * k, y - dy * 5 * k, x + dx * k, y + dy * k, '#a9a2b0', 2.6 * k);
    Q.line(x - dx * 6 * k - dy * 2 * k, y - dy * 6 * k + dx * 2 * k, x - dx * 6 * k + dy * 2 * k, y - dy * 6 * k - dx * 2 * k, '#77707f', 1);
    g.fillStyle = '#ff5230'; g.fillRect(Math.round(x + dx * 2 * k), Math.round(y + dy * 2 * k), 2, 2);
    if (b.kill === undefined || dt <= 0) continue;
    const left = b.kill - t;
    if (b.type === 0 && left < 1.15) {                           // зенитная ракета с дымным следом
      if (!b.fired) { b.fired = true; sfx('fire', { pan: b.gx / W * 2 - 1, vol: .35 }); add({ k: 'flash', x: b.gx, y: b.gy, life: .3, r: 14 }); }
      const bez = u => [lerp(lerp(b.gx, b.gx, u), lerp(b.gx, b.kx, u), u), lerp(lerp(b.gy, b.ky + (b.gy - b.ky) * .1, u), lerp(b.ky + (b.gy - b.ky) * .1, b.ky, u), u)];
      const u = clamp(1 - left / 1.15, 0, 1), [mx, my] = bez(u * u * .5 + u * .5), [qx, qy] = bez(Math.max(0, u * u * .5 + u * .5 - .06));
      Q.line(qx, qy, mx, my, '#eae6f0', 2); g.fillStyle = '#ffd060'; g.fillRect(Math.round(qx) - 1, Math.round(qy) - 1, 3, 3);
      for (b.acc += dt; b.acc > .035; b.acc -= .035) add({ k: 'smoke', x: qx + rnd(-1, 1), y: qy + rnd(-1, 1), vx: rnd(1, 4), vy: rnd(-3, 1), life: rnd(.9, 1.5), r: 1.8, c: '#8d8590' });
    } else if (b.type === 1 && left < 1.5 && left > .3) {        // две трассирующие очереди с разных крыш
      for (b.acc += dt; b.acc > .075; b.acc -= .075) for (const gx of [b.gx, clamp(2 * b.kx - b.gx, 8, W - 8)]) {
        const gy = roofAt(gx), tx = b.kx + rnd(-9, 9), ty = b.ky + rnd(-9, 9), d = Math.hypot(tx - gx, ty - gy) || 1;
        R.shots.push({ x: gx, y: gy, vx: (tx - gx) / d * 260, vy: (ty - gy) / d * 260, left: d / 260 });
        if (Math.random() < .5) sfx('gun', { pan: gx / W * 2 - 1, vol: .3 });
      }
    } else if (b.type === 2 && left < 1.4) {                     // зенитные разрывы всё ближе к бомбе
      for (b.acc += dt; b.acc > .2; b.acc -= .2) {
        const s = 6 + left * 16, fx = x + rnd(-s, s), fy = y + rnd(-s, s);
        add({ k: 'flash', x: fx, y: fy, life: .2, r: 9 }); add({ k: 'fire', x: fx, y: fy, life: .3, r: 3.5 }); add({ k: 'smoke', x: fx, y: fy, vx: 3, vy: -2, life: 1.6, r: 3.5, c: '#57505c' });
        sfx('gun', { pan: fx / W * 2 - 1, vol: .4 });
      }
    }
  }
  for (let i = R.shots.length - 1; i >= 0; i--) {
    const q = R.shots[i]; q.x += q.vx * dt; q.y += q.vy * dt; q.left -= dt;
    if (q.left <= 0) { R.shots.splice(i, 1); continue; }
    Q.line(q.x - q.vx * .045, q.y - q.vy * .045, q.x, q.y, '#ffc040', 1); g.fillStyle = '#fff6c0'; g.fillRect(q.x | 0, q.y | 0, 2, 2);
  }
  for (let i = R.p.length - 1; i >= 0; i--) {
    const p = R.p[i]; p.t += dt; const u = p.t / p.life;
    if (u >= 1) { R.p.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt;
    if (p.k === 'smoke') { g.globalAlpha = .6 * (1 - u); DISC.ell(p.x, p.y, p.r * (.7 + u), p.r * (.6 + u * .8), p.c || '#3a2c36'); }
    else if (p.k === 'fire') { g.globalAlpha = 1 - u * u; DISC.ell(p.x, p.y, p.r * (1 - u * .5), p.r * (1 - u * .5), u < .2 ? '#fff6c8' : u < .45 ? '#ffb526' : u < .75 ? '#e0440e' : '#7a1c10'); }
    else if (p.k === 'flash') { g.globalCompositeOperation = 'lighter'; g.globalAlpha = .45 * (1 - u); DISC.ell(p.x, p.y, p.r, p.r * .75, '#ff8a20'); DISC.ell(p.x, p.y, p.r * .5, p.r * .4, '#ffd890'); if (u < .3) { g.globalAlpha = 1 - u * 3; DISC.ell(p.x, p.y, p.r * .24, p.r * .2, '#fffbe8'); } g.globalCompositeOperation = 'source-over'; }
    else if (p.k === 'ring') { g.globalAlpha = 1 - u; const r = p.r * (.25 + .75 * u); g.fillStyle = '#ffe7b0'; for (let a = 0; a < 6.28; a += .2) g.fillRect(p.x + Math.cos(a) * r | 0, p.y + Math.sin(a) * r | 0, 1, 1); }
    else if (p.k === 'deb') { for (p.acc += dt; p.acc > .06; p.acc -= .06) R.p.unshift({ k: 'smoke', x: p.x, y: p.y, vx: 1, vy: -3, g: 0, t: 0, life: .9, r: 1.3 }), i++; g.fillStyle = '#ffb040'; g.fillRect(p.x - 1 | 0, p.y - 1 | 0, 2, 2); }
    else { g.globalAlpha = 1 - u * u; g.fillStyle = u < .45 ? '#ffe28a' : '#ff6a1a'; g.fillRect(p.x | 0, p.y | 0, 1, 1); }
    g.globalAlpha = 1;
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
    if (e.e === 'boom') {
      if (e.big) { megaBoom(e.x, e.y); sfx('boom'); sfx('crash'); shake = Math.max(shake, 10); }
      else { boom(e.x, e.y, 18, 7); part({ k: 'flash', x: e.x, y: e.y, life: .18, a: .4 }); sfx('boom'); shake = Math.max(shake, 2); }
    }
    if (e.e === 'hit') { boom(e.x, e.y + 6, 6, 4); sfx('hit'); }
    if (e.e === 'stage') { banner = { t: 0, i: e.stage }; shake = 4; if (e.stage) { launchStrike(e.stage); G.line = { i: e.stage, at: G.t + 1.2 }; } }
  }
  drawCity(stateT + T_FIRE, 1, dt);
  drawAir(G.t, dt);
  g.globalAlpha = (W > H ? .48 : .36) * clamp(stateT - .6, 0, 1); g.fillStyle = '#07030a'; g.fillRect(-8, -8, W + 16, GY - 2); g.globalAlpha = 1;   // приглушаем фон, чтобы бомбы читались
  drawRaid(G, dt);                                                 // дальние бомбы: только для вида, поверх затемнения
  drawAmbient(G, dt);                                              // очереди, зарева и дым — позади бомб
  drawStrike(dt);
  drawBombs(G);
  const u = clamp(stateT / 1.3, 0, 1);
  if (u < 1) { const k = lerp(heroK(), HERO_GAME, u); drawHero(lerp(W / 2, G.x - 16 * HERO_GAME, u), lerp(Math.min(H - 4, GY + 14), GY + 9, u), k, { t: stateT, hell: true, walk: stateT * 1.2, hand: [-20, -50] }); }
  else drawGunner(G.x, GY + 9, stateT, moveT > 0, kickL);
  drawParts(dt);
  const ln = G.line;
  if (ln && G.t >= ln.at) {
    const age = G.t - ln.at;
    speechBubble(L().war[ln.i], G.x, GY + 9 - 100 * HERO_GAME, 1, Math.floor(age * 22), Math.min(W - 10, 130), clamp((4.6 - age) / .5, 0, .93));
    if (age > 4.6) G.line = null;
  }
  drawHud(G, dt);
  if (stateT < .5) { g.globalAlpha = 1 - stateT * 2; g.fillStyle = '#ff7a1a'; g.fillRect(-8, -8, W + 16, H + 16); g.globalAlpha = 1; }
  if (G.dead) { scene = { x: clamp(G.dead.x, W * .22, W * .78) }; setState('nuke'); stopMusic(); sfx('nuke'); parts = []; shake = 9; endTry(); }
  else if (G.won) {                                          // без склейки: бомбы лопаются, стрелок сам идёт к трону
    for (const b of G.bombs) boom(b.x, b.y, 10, 5);
    if (G.bombs.length) sfx('boom');
    const from = G.x; setState('throne'); scene = { from }; save({ used: 0, until: 0 }); game = null;
  }
}
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
function drawHud(G, dt) {
  const st = safe ? safe.t : 0;
  const name = Math.max(2, Math.round((st + 26) / SC - 3.5)), top = name + 11;       // название — на одной линии с кнопками
  const bw = Math.min(W - 80 / SC - 12, 120), bx = (W - bw) >> 1;
  if (!audioBad) {                                  // каждые 4 секунды: название трека ↔ название группы
    const ph = G.t % 4, label = Math.floor(G.t / 4) % 2 ? CFG.band : L().title;
    const col = muted ? '#6f6872' : '#d9c9a8', nx = Math.round((W - textW(label, 1) - 9) / 2);
    g.globalAlpha = clamp(Math.min(ph, 4 - ph) / .3, 0, 1);
    g.fillStyle = '#000'; g.fillRect(nx + 1, name + 6, 3, 2); g.fillRect(nx + 4, name + 1, 1, 6);
    g.fillStyle = col; g.fillRect(nx, name + 5, 3, 2); g.fillRect(nx + 2, name, 1, 6); g.fillRect(nx + 3, name + 1, 2, 1); g.fillRect(nx + 4, name + 2, 1, 2);   // нотка
    text(g, label, nx + 9, name, col, 1, 'left');
    g.globalAlpha = 1;
  }
  g.fillStyle = '#000'; g.fillRect(bx - 1, top + 2, bw + 2, 6);
  g.fillStyle = '#2a1418'; g.fillRect(bx, top + 3, bw, 4);
  g.fillStyle = ['#8bd13f', '#ffb020', '#e8261a'][G.stage]; g.fillRect(bx, top + 3, Math.round(bw * clamp(G.t / G.D, 0, 1)), 4);
  g.fillStyle = '#f4ead0'; g.fillRect(bx + Math.round(bw / 3), top + 1, 1, 8); g.fillRect(bx + Math.round(bw * 2 / 3), top + 1, 1, 8);
  const by = Math.max(Math.round(H * .24), top + 22);
  banner.t += dt;
  if (banner.t < 2.6 && (banner.t > .5 || Math.sin(banner.t * 30) > 0)) {
    text(g, L().stage[banner.i], W / 2, by, '#ff3b22', 3, 'center', '#300');
    if (banner.i === 0) text(g, L().dontLet, W / 2, by + 28, '#f4ead0', 1, 'center');
  }
  if (!touchUI && G.t < 8) {                                    // подсказка управления для ПК
    text(g, L().hint[0], W / 2, by + 42, '#f4ead0', 1, 'center');
    text(g, L().hint[1], W / 2, by + 52, '#f4ead0', 1, 'center');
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
  const sc = Math.max(1, Math.min(3, Math.floor((W - 8) / Math.max(...L().dead.map(m => textW(m, 1))))));
  const y = H * .4;
  g.globalAlpha = clamp(stateT / .8, 0, 1);
  L().dead.forEach((s, i) => text(g, s, W / 2 + (hash(Math.floor(stateT * 14) + i) > .9 ? 1 : 0), y + i * sc * 11, '#d3170f', sc, 'center', '#3a0503'));
  const n = triesLeft();
  if (stateT > 1.2) text(g, n ? L().attempts(n) : L().comeBack(CFG.lockSec), W / 2, y + sc * 30, '#908894', 1, 'center');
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
  const veil = scene.veil ? 1 - (stateT - (scene.veilAt || 0)) / 1.6 : 0;          // мягкий возврат из кошмара
  if (veil > 0) { g.globalAlpha = clamp(veil, 0, 1); g.fillStyle = scene.veil; g.fillRect(-8, -8, W + 16, H + 16); g.globalAlpha = 1; }
  if (stateT >= 7.2 && !scene.asked && !scene.answer) { scene.asked = true; scene.talkUntil = stateT + (speak(L().askSpeech) || 2.6); }
  const q = scene.yn, show = q && q.ready && !scene.answer;
  for (const k of ['yes', 'no']) {
    const b = ui[k]; if (b.hidden === !!show) b.hidden = !show;
    if (show) { const [x, y, w, h] = q[k]; Object.assign(b.style, { left: (x - w / 2) * SC + 'px', top: (y - h / 2) * SC + 'px', width: w * SC + 'px', height: h * SC + 'px' }); }
  }
  if (!scene.answer) return;
  const t = stateT - scene.at;
  if (scene.answer === 'yes') {                                  // взгляд на YES, экран плавно гаснет
    if (t > 1) dive(clamp((t - 1) / 2.4, 0, 1));
    if (t > 3.5) { if (scene.end) startNightmare(); else startRoad(0); }
    return;
  }
  if (scene.end) {                                               // «Отказаться»: тьма редеет в тёплый свет
    if (t > .8) { g.globalAlpha = clamp((t - .8) / 2.2, 0, 1); g.fillStyle = '#f3dcc0'; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    if (t > 3.2) startDawn();
    return;
  }
  const beat = Math.floor(t * 5); if (t < 2 && beat !== scene.beat) { scene.beat = beat; sfx('laugh'); }
  if (t > 4.3) burn(clamp((t - 4.3) / 3.2, 0, 1));
  if (t > 7.7) leave();
}
/* камера проваливается в левый зрачок черепа */
function dive(u) {
  if (!scene.snap) { scene.snap = mk(W, H); ctx2(scene.snap).drawImage(cv, 0, 0); scene.eye = eyeL || [W / 2, H / 2]; }
  const [ex, ey] = scene.eye, e = u * u * (3 - 2 * u), z = Math.exp(Math.log(46) * u * u), tx = lerp(ex, W / 2, e), ty = lerp(ey, H * .45, e);
  g.fillStyle = '#000'; g.fillRect(-8, -8, W + 16, H + 16);
  g.save(); g.translate(tx, ty); g.scale(z, z); g.translate(-ex, -ey); g.drawImage(scene.snap, 0, 0); g.restore();
  const r = Math.max(0, u - .25) * Math.max(0, u - .25) * Math.hypot(W, H) * 2.4;          // чёрная дыра зрачка растёт
  if (r > 0) { g.globalAlpha = .55; DISC.ell(tx, ty, r * 1.25, r * 1.25, '#4fae18'); g.globalAlpha = 1; DISC.ell(tx, ty, r, r, '#030204'); }
  if (u > .9) { g.globalAlpha = (u - .9) * 10; g.fillStyle = '#000'; g.fillRect(-8, -8, W + 16, H + 16); g.globalAlpha = 1; }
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
  if (state !== 'throne' || paused || scene.answer || !scene.yn || !scene.yn.ready) return;
  scene.answer = v; scene.at = stateT; ui.yes.hidden = ui.no.hidden = true;
  if (v === 'no' && !scene.end) speak(L().noSpeech, 's', 1.3);                   // голос браузера должен стартовать прямо в обработчике нажатия
  else hush();
}
function leave() { close(); window.scrollTo({ top: 0, behavior: 'instant' }); }
/* ============ УРОВЕНЬ 2: ЗАЕЗД НА ДЖИПЕ — изометрия ============ */
let RA = null;   // спрайты и проекция под текущий экран

/* проекция: u — вдоль дороги вперёд (вправо-вверх), v — поперёк (вниз-вправо), z — высота */
function roadView() {
  const tall = H > W * 1.05;
  const Ux = tall ? .707 : .894, Uy = tall ? -.707 : -.447, Vx = tall ? .707 : .894, Vy = tall ? .707 : .447;
  const LW = tall ? 20 : 23, ox = Math.round(W * (tall ? .2 : .24));
  const oy = Math.round(Math.min(H - 34, H * (tall ? .56 : .6) + (W * .5 - ox) * (-Uy / Ux)));
  return { tall, Ux, Uy, Vx, Vy, LW, half: LW * 1.5 + 3, ox, oy, fog: tall ? 330 : 270 };
}
const rx = (u, v) => RA.ox + u * RA.Ux + v * RA.Vx;
const ry = (u, v, z = 0) => RA.oy + u * RA.Uy + v * RA.Vy - z;

/* перо в мировых координатах: origin — экранная точка начала отсчёта спрайта */
function iso(c, ox, oy, V = RA) {
  const P = Pen(c);
  const pt = (u, v, z = 0) => [ox + u * V.Ux + v * V.Vx, oy + u * V.Uy + v * V.Vy - z];
  const flat = (pts, z, col) => P.poly(pts.map(q => pt(q[0], q[1], z)), col);
  const box = (u0, u1, v0, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  /* призма по контуру: видны только грани, повёрнутые к зрителю */
  const prism = (foot, z0, z1, top, side, end) => {
    let area = 0; for (let i = 0; i < foot.length; i++) { const a = foot[i], b = foot[(i + 1) % foot.length]; area += a[0] * b[1] - b[0] * a[1]; }
    for (let i = 0; i < foot.length; i++) {
      const a = foot[i], b = foot[(i + 1) % foot.length], s = area > 0 ? 1 : -1;
      const nu = (b[1] - a[1]) * s, nv = -(b[0] - a[0]) * s;
      if (nu * V.Uy + nv * V.Vy <= 0) continue;
      P.poly([pt(a[0], a[1], z0), pt(b[0], b[1], z0), pt(b[0], b[1], z1), pt(a[0], a[1], z1)], Math.abs(nu) > Math.abs(nv) ? end : side);
    }
    if (top) flat(foot, z1, top);
  };
  const onV = (v, u0, u1, z0, z1, col) => P.poly([pt(u0, v, z0), pt(u1, v, z0), pt(u1, v, z1), pt(u0, v, z1)], col);   // грань вдоль дороги
  const onU = (u, v0, v1, z0, z1, col) => P.poly([pt(u, v0, z0), pt(u, v1, z0), pt(u, v1, z1), pt(u, v0, z1)], col);   // грань поперёк
  const seg = (a, b, col, t = 1) => { const p = pt(...a), q = pt(...b); P.line(p[0], p[1], q[0], q[1], col, t); };
  return { P, pt, flat, box, prism, onV, onU, seg };
}

/* спрайт по габаритам: возвращает холст и точку привязки (центр основания) */
function sprite(u0, u1, v0, v1, h, draw, rim = [190, 140, 130]) {
  const V = RA; let x0 = 0, x1 = 0, y0 = 0, y1 = 0;
  for (const u of [u0, u1]) for (const v of [v0, v1]) for (const z of [0, h]) {
    const x = u * V.Ux + v * V.Vx, y = u * V.Uy + v * V.Vy - z;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const ax = Math.ceil(-x0) + 3, ay = Math.ceil(-y0) + 3, c = mk(ax + Math.ceil(x1) + 4, ay + Math.ceil(y1) + 4), x = ctx2(c);
  draw(iso(x, ax, ay), x, ax, ay);
  if (rim !== false) outline(x, null, rim);
  return { c, ax, ay };
}
const put = (s, u, v, z = 0, to = g) => to.drawImage(s.c, Math.round(rx(u, v) - s.ax), Math.round(ry(u, v, z) - s.ay));

/* ---------- машины ---------- */
const disk = (I, u, v, z, r, col) => I.P.poly(Array.from({ length: 14 }, (_, i) => { const a = i / 14 * 6.283; return I.pt(u + Math.cos(a) * r, v, z + Math.sin(a) * r); }), col);
function wheel(I, u, v, r = 4) {
  disk(I, u, v - 2, r, r, '#0a080e'); disk(I, u, v - .5, r, r, '#0a080e'); disk(I, u, v + 1.5, r, r, '#1d1a24');
  disk(I, u, v + 1.6, r, r * .66, '#8b8694');
}
/* колёса крутятся: поверх готовой машины на ближней стороне каждый кадр рисуются диски со спицами */
function spinWheels(s, u, v, z, a) {
  const I = iso(g, RA.ox, RA.oy);
  for (const [du, dv, r] of s.spin) {
    const cu = u + du, cv2 = v + dv + 1.6, cz = z + r;
    disk(I, cu, cv2, cz, r * .7, '#c6c1d2');
    for (let k = 0; k < 3; k++) { const q = a + k * 2.094; I.seg([cu, cv2, cz], [cu + Math.cos(q) * r * .7, cv2, cz + Math.sin(q) * r * .7], '#26222e'); }
    const [hx, hy] = I.pt(cu, cv2, cz); g.fillStyle = '#fff'; g.fillRect(Math.round(hx - .5), Math.round(hy - .5), 1, 1);
    const [bx, by] = I.pt(cu + Math.cos(a) * r * .9, cv2, cz + Math.sin(a) * r * .9); g.fillStyle = '#8b8694'; g.fillRect(Math.round(bx - .5), Math.round(by - .5), 1, 1);   // блик на шине — видно вращение
  }
}
const BLUE = { top: '#4f8fe0', side: '#2f68b4', end: '#22508c', dark: '#173761', lite: '#8ec4ff' };
function driverSeat(I) {
  const P = I.P;
  I.prism(I.box(-5, 0, -6, -1), 8, 15, '#4a5038', '#39402c', '#2c321f');          // торс в куртке
  I.seg([-3, -1, 14], [3, -3, 11], '#39402c', 2);                                 // рука на руле
  const [hx, hy] = I.pt(-2, -3.5, 19);
  P.ell(hx, hy, 3.6, 3.6, '#2b2c22'); P.ell(hx - .6, hy - 1, 2.6, 2.2, '#565b41');   // капюшон и каска
  P.R(hx, hy - 1, 2, 2, '#cfe8c4'); P.R(hx + 3, hy - 1, 1, 2, '#8fb08a');            // линзы противогаза
  P.ell(hx + 2.4, hy + 2.6, 1.7, 1.7, '#7b806a');                                     // фильтр
}
function jeepSprite(o = {}) {
  const C = o.burnt ? { top: '#2c2a33', side: '#211f28', end: '#17151d', dark: '#0f0d14', lite: '#4a4652' } : BLUE;
  return sprite(-19, 18, -11, 11, 30, I => {
    wheel(I, -10, -8); wheel(I, 10, -8);
    I.prism(I.box(-16, 16, -8, 8), 3, 6, C.dark, C.dark, C.dark);                     // рама и бампер
    I.prism(I.box(-15, 5, -8, 8), 6, 11, C.top, C.side, C.end);                       // кузов
    I.flat(I.box(-12, 3, -6, 6), 11, '#141823');                                      // открытый салон
    I.prism(I.box(5, 14, -7, 7), 6, 11, C.top, C.side, C.end);                        // капот
    I.seg([6, -3, 11], [13, -3, 11], C.lite); I.seg([6, 3, 11], [13, 3, 11], C.lite);
    I.prism(I.box(8, 12, -10, -7.5), 6, 9, C.top, C.side, C.end); I.prism(I.box(8, 12, 7.5, 10), 6, 9, C.top, C.side, C.end);   // крылья
    if (!o.burnt) {
      const x = I.P;
      I.onU(4, -7, 7, 11, 19, 'rgba(150,205,240,.38)');                               // лобовое стекло
      I.seg([4, -7, 11], [4, -7, 19], C.lite); I.seg([4, 7, 11], [4, 7, 19], C.lite); I.seg([4, -7, 19], [4, 7, 19], C.lite);
      if (!o.empty) driverSeat(I);
      I.prism(I.box(-12, -8, 1, 6), 8, 14, '#2a2633', '#1d1a25', '#15131c');          // сиденье
      I.seg([-10, -7, 11], [-10, -7, 20], '#0e0c14'); I.seg([-10, 7, 11], [-10, 7, 20], '#0e0c14'); I.seg([-10, -7, 20], [-10, 7, 20], '#2b2735');
      I.seg([-12, 4, 10], [-9, 5, 23], '#565e36', 3); I.seg([-9, 5, 23], [-8.5, 5, 25], '#1d2014', 3);   // базука
    }
    I.onV(8, -6, -2, 7, 10, C.dark);                                                  // вырез двери
    I.seg([-15, 8, 10], [5, 8, 10], C.lite);
    wheel(I, -10, 8.5, 4.4); wheel(I, 10, 8.5, 4.4);
    const [sx, sy] = I.pt(-16, 0, 9); I.P.ell(sx, sy, 3.6, 4.6, '#0c0a10'); I.P.ell(sx, sy, 1.5, 2, '#77727f');   // запаска
    I.onU(-15.2, -7.5, -5, 7, 9.5, o.burnt ? '#2a1010' : '#ff4a30'); I.onU(-15.2, 5, 7.5, 7, 9.5, o.burnt ? '#2a1010' : '#ff4a30');
    I.onU(16.2, -5, -2.5, 6, 8, '#fff3b0'); I.onU(16.2, 2.5, 5, 6, 8, '#fff3b0');
  }, [150, 180, 255]);
}
const PAINT = [['#b04038', '#85292a', '#5f1c22'], ['#c2902e', '#936a1f', '#664916'], ['#a9a595', '#7d7a6c', '#57554c'], ['#4f7d54', '#3a5e40', '#28422e']];
function carBox(I, col, yaw, wreck) {
  const [top, side, end] = col, cs = Math.cos(yaw), sn = Math.sin(yaw);
  const F = (u0, u1, v0, v1) => I.box(u0, u1, v0, v1).map(([u, v]) => [u * cs - v * sn, u * sn + v * cs]);
  const R = (u, v) => [u * cs - v * sn, u * sn + v * cs];
  const wh = (u, v) => { const p = R(u, v); wheel(I, p[0], p[1], wreck ? 3.6 : 4); };
  wh(-9, -6.5); wh(9, -6.5);
  I.prism(F(-15, 15, -7, 7), 3, 8, top, side, end);
  I.prism(F(-8, 6, -6.5, 6.5), 8, 13, null, wreck ? '#141218' : '#6f9cc0', wreck ? '#0e0c12' : '#8fc0e4');     // окна
  I.prism(F(-7, 4, -6.5, 6.5), 12, 14, top, side, end);                                                        // крыша
  const post = (u, v) => { const p = R(u, v); I.seg([p[0], p[1], 8], [p[0], p[1], 12], side); };
  post(-7, 6.5); post(-1, 6.5); post(5, 6.5); post(-7, -6.5);
  if (wreck) {
    I.prism(F(7, 13, -6, 6), 8, 11, '#3a2a28', '#24181a', '#1a1012');               // вспученный капот
    for (let i = 0; i < 9; i++) { const p = R(-14 + hash(i) * 28, -6 + hash(i + 7) * 12), q = I.pt(p[0], p[1], 8 + hash(i + 3) * 4); I.P.R(q[0], q[1], 2, 1, i % 2 ? '#1a1014' : '#c8622e'); }
  }
  wh(-9, 7); if (!wreck) wh(9, 7);
  const a = R(-15.2, -4.5), b = R(-15.2, 4.5);
  if (!wreck) { for (const p of [a, b]) { const q = I.pt(p[0], p[1], 6); I.P.R(q[0] - 1, q[1] - 1, 2, 2, '#ff4a30'); } }
  else { const p = R(17, 9), q = I.pt(p[0], p[1], 0); I.P.ell(q[0], q[1], 3.4, 2.6, '#0c0a10'); I.P.ell(q[0], q[1], 1.2, 1, '#6a6572'); }   // оторванное колесо
}
const carSpriteIso = col => sprite(-16, 16, -10, 10, 18, I => carBox(I, col, 0, false), [170, 160, 210]);
const wreckSprite = (col, yaw) => sprite(-22, 24, -18, 18, 18, I => carBox(I, col.map((c, i) => ['#5b4a48', '#3d3032', '#2a2024'][i]).map((c, i) => i === 0 && col[0] !== '#a9a595' ? col[1] : c), yaw, true), [240, 130, 60]);
const busSprite = col => sprite(-25, 25, -10, 10, 24, I => {
  const [top, side, end] = col;
  wheel(I, -16, -7); wheel(I, 15, -7);
  I.prism(I.box(-24, 24, -8, 8), 3, 19, top, side, end);
  for (let u = -21; u < 18; u += 8) I.onV(8, u, u + 5.5, 11, 16, '#e7b86a');
  I.onV(8, 19, 23, 6, 16, '#8fc0e4'); I.onV(8, -24, 24, 8, 9, '#c9c2ae');
  I.onU(-24.2, -6, 6, 11, 16, '#4a6a88'); I.onU(-24.2, -7, -5, 5, 8, '#ff4a30'); I.onU(-24.2, 5, 7, 5, 8, '#ff4a30');
  I.prism(I.box(-14, 8, -5, 5), 19, 21, '#8a8578', '#6a665c', '#4f4c44');
  wheel(I, -16, 8); wheel(I, 15, 8);
}, [170, 160, 210]);
const craterSprite = () => sprite(-16, 16, -13, 13, 8, I => {
  const ring = (r, z, col) => I.flat(Array.from({ length: 12 }, (_, i) => { const a = i / 12 * 6.283, k = .82 + hash(i + r) * .36; return [Math.cos(a) * r * k, Math.sin(a) * r * k * .8]; }), z, col);
  ring(13, 0, '#3b2a24'); ring(10, 0, '#0d0708'); ring(6, 0, '#8a2408'); ring(3, 0, '#ffb020');
  for (let i = 0; i < 9; i++) { const a = i * 2.3, u = Math.cos(a) * (11 + hash(i) * 4), v = Math.sin(a) * (9 + hash(i + 4) * 3); I.prism(I.box(u - 2, u + 2, v - 1.5, v + 1.5), 0, 2 + hash(i + 9) * 4, '#4a3c3a', '#2c2224', '#1d1618'); }
}, false);
function armorSprite(kind) {                                  // военная техника на обочине
  return sprite(-22, 30, -10, 10, 24, I => {
    const top = '#6d7446', side = '#4c5230', end = '#363a22';
    if (kind) { for (const u of [-14, -4, 6, 14]) wheel(I, u, -7); }
    I.prism(I.box(-19, 19, -7, 7), 3, 11, top, side, end);
    if (kind) {                                               // бронетранспортёр
      I.prism(I.box(-6, 8, -5, 5), 11, 16, top, side, end); I.seg([6, 0, 14], [24, 0, 16], '#2c301c', 2);
      for (const u of [-14, -4, 6, 14]) wheel(I, u, 7);
    } else {                                                  // танк
      I.prism(I.box(-19, 19, -9, -5), 0, 7, '#2a2c22', '#181a12', '#121308'); I.prism(I.box(-19, 19, 5, 9), 0, 7, '#2a2c22', '#181a12', '#121308');
      for (let u = -15; u < 18; u += 6) I.onV(9.2, u - 1.5, u + 1.5, 2, 5, '#55584a');
      I.prism(I.box(-9, 6, -5, 5), 11, 16, top, side, end); I.seg([6, 0, 14], [29, 0, 15], '#2c301c', 2);
    }
    I.onV(7.2, -16, -10, 6, 9, '#2c301c');
  }, [220, 150, 110]);
}

/* ---------- здания ---------- */
function building(seed, kind, dim) {
  const w = 30 + (hash(seed) * 24 | 0), d = 22, floors = kind === 'ruin' ? 2 + (hash(seed + 1) * 2 | 0) : 3 + (hash(seed + 1) * 4 | 0), h = floors * 9 + 4;
  const tone = [['#4a4756', '#3b3947', '#262430'], ['#475066', '#33384a', '#222636'], ['#5c4e56', '#453a42', '#2c242c'], ['#50575a', '#3a3f42', '#262a2c']][hash(seed + 2) * 4 | 0];
  const fires = [], wins = [];
  const s = sprite(0, w, -d, 0, h + 14, (I, c, ax, ay) => {
    const burnt = kind !== 'ok';
    const top = burnt ? '#2b2024' : tone[0], face = burnt ? '#261c21' : tone[1], side = burnt ? '#160f13' : tone[2];
    I.prism(I.box(0, w, -d, 0), 0, h, top, face, side);
    I.flat(I.box(2, w - 2, -d + 2, -2), h, burnt ? '#120c0f' : '#2a2833');
    const win = (quad, id, onFace) => {
      const r = hash(id);
      let col = burnt ? '#070507' : r > .7 ? (r > .93 ? '#8fb6e8' : r > .82 ? '#e9a64a' : '#c9813a') : '#14121f';
      if (burnt && r > .8) col = r > .9 ? '#ffb02a' : '#c8420c';
      quad(col);
      if (burnt && r > .8) wins.push(onFace);
    };
    for (let f = 0; f < floors; f++) {
      const z = 4 + f * 9;
      I.onV(.1, 0, w, z + 6.5, z + 7.5, side);
      for (let u = 4, k = 0; u + 5 < w; u += 9, k++) { I.onV(.2, u - 1, u + 6, z - .5, z + 6, burnt ? '#332629' : tone[0]); win(col => I.onV(.3, u, u + 5, z + .5, z + 5, col), seed * 97 + f * 13 + k, [u + 2.5, 0, z + 3]); }
      for (let v = -d + 4, k = 0; v + 5 < 0; v += 9, k++) win(col => I.onU(-.2, v, v + 5, z + .5, z + 5, col), seed * 61 + f * 7 + k, [0, v + 2.5, z + 3]);
    }
    I.onV(.4, w * .5 - 4, w * .5 + 4, 0, 8, '#0d0a12');
    if (!burnt) {
      I.prism(I.box(w * .3, w * .3 + 9, -d + 5, -d + 13), h, h + 6, tone[0], tone[1], tone[2]);
      for (let a = 0; a < 3; a++) { const u = 5 + hash(seed + a * 9) * (w - 10), v = -3 - hash(seed + a) * 14; I.seg([u, v, h], [u, v, h + 6 + hash(a) * 7], side); }
    } else {                                                        // рваный верх, проломы, копоть
      c.globalCompositeOperation = 'destination-out';
      const cuts = kind === 'ruin' ? 9 : 4;
      for (let n = 0; n < cuts; n++) {
        const u = hash(seed * 3 + n) * w, v = -hash(seed * 5 + n) * d, r = 4 + hash(seed + n * 11) * (kind === 'ruin' ? 9 : 6);
        const [x, y] = I.pt(u, n % 2 ? 0 : v, h);
        I.P.poly([[x - r, y - r], [x - r * .4, y + r * .8], [x, y + r * .3], [x + r * .5, y + r * 1.3], [x + r, y - r], [x, y - r * 2]], '#000');
      }
      c.globalCompositeOperation = 'source-over';
      for (let n = 0; n < 3; n++) { let u = 4 + hash(seed + n * 21) * (w - 8), z = h * (.3 + hash(seed + n) * .5); for (let q = 0; q < 4; q++) { const nu = u + (hash(seed + q * 7 + n) - .5) * 8, nz = z - 3 - hash(q + n) * 5; I.seg([u, .3, z], [nu, .3, nz], '#060305'); u = nu; z = nz; } }
    }
    if (kind === 'ruin') for (let n = 0; n < 22; n++) { const u = hash(seed + n) * w, v = hash(seed + n + 40) * 9 - 3, r = 1.5 + hash(n + seed * 2) * 3; I.prism(I.box(u - r, u + r, v - r * .7, v + r * .7), 0, 1 + hash(n + 3) * 5, ['#4a3c42', '#5c5058', '#3a2c2e'][n % 3], '#2a2026', '#1a1418'); }
    if (kind !== 'ok') { const n = kind === 'ruin' ? 2 : 2 + (hash(seed + 5) * 2 | 0); for (let k = 0; k < n; k++) fires.push([4 + hash(seed + k * 17) * (w - 8), -4 - hash(seed + k * 23) * (d - 8), kind === 'ruin' ? 4 + hash(k) * 8 : h - 5 - hash(seed + k) * 5]); }
  }, dim ? false : kind === 'ok' ? [150, 160, 220] : [240, 140, 70]);
  if (dim) { const x = s.c.getContext('2d'); x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(10,7,18,' + dim + ')'; x.fillRect(0, 0, s.c.width, s.c.height); x.globalCompositeOperation = 'source-over'; }
  return Object.assign(s, { w, d, h, kind, fires, wins });
}
const rubble = (seed, big) => sprite(-18, 18, -12, 12, big ? 22 : 12, I => {
  const n = big ? 26 : 14;
  if (hash(seed + 1) > .5) {                                        // остаток стены с проёмами
    const L2 = 10 + hash(seed) * 8, h = big ? 12 + hash(seed + 2) * 9 : 6 + hash(seed + 2) * 5;
    I.prism(I.box(-L2, L2, -5, -2), 0, h, '#4a3a40', '#33262c', '#1f171b');
    for (let u = -L2 + 3; u < L2 - 4; u += 7) I.onV(-1.8, u, u + 3.5, h * .3, h * .7, '#08050a');
    for (let k = 0; k < 4; k++) { const [x, y] = I.pt(-L2 + hash(seed + k) * L2 * 2, -3, h); I.P.poly([[x - 3, y - 2], [x, y + 3], [x + 3, y - 2]], '#17141d'); }
  }
  for (let i = 0; i < n; i++) {
    const u = (hash(seed + i) - .5) * 30, v = (hash(seed + i + 50) - .5) * 18, r = 1.5 + hash(i + seed * 3) * (i < 4 ? 5.5 : 2.6), a0 = hash(seed * 7 + i) * 6.3, m = 3 + (hash(i * 3 + seed) * 3 | 0);
    const foot = Array.from({ length: m }, (_, k) => { const a = a0 + k / m * 6.283, q = r * (.55 + hash(seed + i * 9 + k) * .75); return [u + Math.cos(a) * q, v + Math.sin(a) * q * .7]; });
    I.prism(foot, 0, .5 + hash(i + seed) * (i < 4 ? 3 : 2), ['#3f343a', '#4d434c', '#33282c', '#533b32', '#45404a'][(hash(seed + i * 5) * 5) | 0], '#251d22', '#171216');
  }
  for (let i = 0; i < (big ? 5 : 3); i++) { const u = (hash(seed + i * 41) - .5) * 24, v = (hash(seed + i * 43) - .5) * 14; I.seg([u, v, 1], [u + (hash(i + seed) - .5) * 18, v + (hash(i * 5 + seed) - .5) * 12, 3 + hash(i * 7 + seed) * 7], i & 1 ? '#0c0709' : '#5a3426', 1); }
}, false);

/* ---------- природа ---------- */
const pine = (seed, s, dim) => {
  const h = (20 + hash(seed) * 16) * s, r = h * .3;
  const o = sprite(-r, r, -r, r, h + 4, I => {
    const [x, y] = I.pt(0, 0, 0), P = I.P;
    P.R(x - 1, y - h * .2, 2, h * .22, '#2a1c14');
    for (let k = 0; k < 4; k++) { const by = y - h * .14 - k * h * .19, bw = r * (1.15 - k * .2); P.poly([[x - bw, by], [x, by - h * .34], [x + bw, by]], k % 2 ? '#17301f' : '#1d3a26'); P.poly([[x, by - h * .34], [x + bw, by], [x + bw * .2, by - 1]], '#102318'); }
  }, false);
  if (dim) { const c = o.c.getContext('2d'); c.globalCompositeOperation = 'source-atop'; c.fillStyle = 'rgba(8,8,20,' + dim + ')'; c.fillRect(0, 0, o.c.width, o.c.height); }
  return o;
};
const bush = seed => sprite(-9, 9, -7, 7, 8, I => { for (let i = 0; i < 6; i++) { const [x, y] = I.pt((hash(seed + i) - .5) * 12, (hash(seed + i + 9) - .5) * 8, 2 + hash(i) * 2); I.P.ell(x, y, 2.5 + hash(i + seed) * 2, 2 + hash(i) * 1.5, ['#1c2c1a', '#27391f', '#3a3a1c'][i % 3]); } }, false);
const bale = () => sprite(-8, 8, -6, 6, 9, I => { I.prism(I.box(-7, 7, -5, 5), 0, 8, '#a08434', '#7a6226', '#57451a'); I.seg([-7, 5.2, 4], [7, 5.2, 4], '#c9ac52'); I.seg([-2, -5, 8], [-2, 5, 8], '#57451a'); I.seg([3, -5, 8], [3, 5, 8], '#57451a'); }, false);
const PYH = 74;
const pylon = () => sprite(-14, 14, -20, 20, PYH + 6, I => {
  const col = '#6a6878', leg = (a, b) => I.seg(a, b, col);
  const at = k => { const z = PYH * k, r = 10 - 7.5 * k; return [[-r, -r, z], [r, -r, z], [r, r, z], [-r, r, z]]; };
  for (let k = 0; k < 5; k++) { const a = at(k / 5), b = at((k + 1) / 5); for (let i = 0; i < 4; i++) { leg(a[i], b[i]); leg(a[i], b[(i + 1) % 4]); leg(b[i], b[(i + 1) % 4]); } }
  for (const z of [PYH - 14, PYH - 2]) { leg([0, -18, z], [0, 18, z]); leg([0, -18, z], [0, 0, z + 5]); leg([0, 18, z], [0, 0, z + 5]); }
}, false);

/* ---------- небо: вертолёт, самолёт, ракета ---------- */
function flyerArt() {
  const heli = mk(46, 22), h = ctx2(heli), P = Pen(h);
  P.poly([[18, 8], [34, 9], [40, 13], [38, 17], [20, 18], [15, 14]], '#565c3c'); P.poly([[31, 10], [37, 12], [39, 15], [31, 15]], '#9cc4dc');
  P.poly([[2, 9], [18, 11], [18, 14], [2, 11]], '#474c30'); P.poly([[0, 4], [4, 9], [6, 12], [2, 12]], '#474c30');
  P.R(20, 20, 20, 1, '#2a2c20'); P.R(23, 17, 1, 3, '#2a2c20'); P.R(35, 17, 1, 3, '#2a2c20'); P.R(26, 5, 3, 4, '#2a2c20'); P.R(22, 11, 3, 3, '#1a1c12');
  outline(h, null, [200, 150, 150]);
  const jet = mk(52, 22), j = ctx2(jet), Q = Pen(j);
  Q.poly([[4, 10], [12, 9], [40, 9], [51, 11], [40, 13], [8, 13]], '#77778a'); Q.poly([[2, 3], [8, 4], [15, 10], [6, 10]], '#5c5c70');
  Q.poly([[20, 12], [34, 12], [20, 21], [15, 21]], '#5c5c70'); Q.poly([[24, 9], [33, 9], [25, 3], [22, 3]], '#4a4a5e'); Q.poly([[36, 9], [42, 9], [45, 11], [37, 11]], '#9cc4dc');
  Q.R(3, 11, 4, 2, '#ffb020');
  outline(j, null, [190, 160, 200]);
  return { heli, jet };
}
/* фигура водителя целиком — для вылета через стекло; lost: что ему оторвало */
function bodySprite(lost) {
  const c = mk(14, 26), x = ctx2(c), P = Pen(x);
  P.cap(6, 16, 4, 23, 3, 2.6, '#474b33'); P.R(2, 22, 4, 3, '#17141a');
  if (lost !== 'leg') { P.cap(8, 16, 10, 23, 3, 2.6, '#565b3e'); P.R(8, 22, 4, 3, '#17141a'); }
  P.poly([[4, 8], [10, 8], [10, 17], [4, 17]], '#4a5038'); P.R(4, 14, 6, 1, '#1d1a16');
  P.cap(4, 9, 1, 15, 2.6, 2, '#3c422c'); if (lost !== 'arm') P.cap(10, 9, 13, 13, 2.6, 2, '#3c422c');
  if (lost === 'leg') { P.ell(8.5, 18, 2.2, 2, '#8a0c12'); P.R(8, 18, 2, 3, '#c8161c'); }
  if (lost === 'arm') { P.ell(10.5, 10, 2, 2.2, '#8a0c12'); P.R(10, 10, 3, 2, '#c8161c'); }
  P.ell(7, 5, 3.8, 3.8, '#565b41'); P.R(5, 4, 2, 2, '#cfe8c4'); P.R(8, 4, 2, 2, '#cfe8c4'); P.ell(7, 8, 1.8, 1.6, '#7b806a');
  P.R(5, 12, 3, 3, '#6e080e');                                  // кровь на куртке
  outline(x, null, [240, 170, 110]);
  return c;
}
function limbSprite(kind) {
  const c = mk(8, 13), x = ctx2(c), P = Pen(x);
  if (kind === 'leg') { P.cap(3.5, 2.5, 3.5, 9, 3, 2.6, '#565b3e'); P.R(2, 8, 5, 3, '#17141a'); }
  else { P.cap(3.5, 2.5, 4, 9, 2.6, 2.2, '#3c422c'); P.R(3, 9, 3, 2, '#a98a76'); }
  P.R(2, 1, 4, 2, '#b0121a');
  outline(x, null, [240, 170, 110]);
  return c;
}

/* затемнение дали: дым пожаров впереди и по краям (точками, в пиксельном стиле) */
function hazeLayer(col) {
  const c = mk(W, H), x = c.getContext('2d'), V = RA, det = V.Ux * V.Vy - V.Vx * V.Uy;
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  x.fillStyle = col;
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const dx = px - V.ox, dy = py - V.oy, u = (dx * V.Vy - V.Vx * dy) / det, v = (V.Ux * dy - V.Uy * dx) / det;
    const a = Math.max((u - V.fog) / 110, (-v - 175) / 120, (60 - py) / 90);
    if (a > 0 && Math.min(a, .92) * 16 > bayer[(py & 3) * 4 + (px & 3)] + .5) x.fillRect(px, py, 1, 1);
  }
  return c;
}

const blockSprite = seed => sprite(-13, 13, -9, 9, 14, I => {          // завал на полосе: плиты, балка, арматура
  I.flat([[-13, -6], [-4, -9], [11, -7], [13, 5], [2, 9], [-11, 6]], 0, '#2a242b');
  for (let i = 0; i < 9; i++) {
    const u = (hash(seed + i) - .5) * 18, v = (hash(seed + i * 7) - .5) * 11, a = hash(seed + i * 3) * 3.14, l = 3 + hash(seed + i * 5) * 4, w = 2 + hash(seed + i * 11) * 2;
    const foot = [[l, w], [-l, w], [-l, -w], [l, -w]].map(([x, y]) => [u + x * Math.cos(a) - y * Math.sin(a), v + x * Math.sin(a) + y * Math.cos(a)]);
    I.prism(foot, 0, 2 + hash(seed + i * 13) * 6, i % 3 ? '#8d8590' : '#a55a40', '#4f4852', '#36313a');
  }
  I.seg([-11, 4, 3], [9, -6, 11], '#b9602c', 2); for (const [u, v] of [[-5, -3], [4, 3], [7, -1]]) I.seg([u, v, 4], [u + 4, v + 2, 12], '#c9c4d8');
}, [255, 190, 110]);
const fallSprite = () => sprite(-12, 12, -9, 9, 18, I => {            // кусок перекрытия с балкой — падает сверху
  I.prism(I.box(-9, 9, -7, 7), 0, 6, '#9a929c', '#57505a', '#3d3842');
  I.prism(I.box(-12, 12, -2, 1), 6, 9, '#c4692f', '#8a431c', '#5e2c12');
  for (const u of [-5, 2, 7]) I.seg([u, 4, 6], [u + 3, 6, 15], '#c9c4d8');
  for (const u of [-6, -1, 4]) I.onV(7, u, u + 3, 2, 4, '#1a1620');
}, [255, 190, 110]);
function buildRoadArt() {
  RA = roadView(); RA.key = W + 'x' + H;
  const kinds = ['ok', 'burn', 'ruin'];
  RA.build = [0, .34, .55].map((dim, row) => kinds.map((k, ki) => [0, 1, 2].map(n => building(11 + n * 7 + ki * 31 + row * 101, k, dim))));
  RA.rubble = [0, 1, 2, 3].map(n => rubble(5 + n * 13, false)); RA.heap = [0, 1, 2, 3].map(n => rubble(71 + n * 17, true));
  RA.cars = PAINT.map(carSpriteIso); RA.buses = PAINT.map(busSprite);
  for (const s of RA.cars) s.spin = [[-9, 7, 4], [9, 7, 4]];
  for (const s of RA.buses) s.spin = [[-16, 8, 4.2], [15, 8, 4.2]];
  RA.wrecks = PAINT.map((c, i) => wreckSprite(c, [.45, -.38, .62, -.55][i]));
  RA.crater = craterSprite();
  RA.block = [blockSprite(3), blockSprite(29), blockSprite(57)]; RA.fall = fallSprite();
  RA.army = [armorSprite(0), armorSprite(1)];
  RA.jeep = jeepSprite(); RA.jeep.spin = [[-10, 8.5, 4.4], [10, 8.5, 4.4]]; RA.husk = jeepSprite({ burnt: true });
  RA.pines = [0, 1, 2].map(n => [pine(n + 1, 1, 0), pine(n + 8, 1.1, .3), pine(n + 15, 1.15, .52)]);
  RA.smallPines = [0, 1, 2].map(n => pine(n + 30, .5, 0));
  RA.bush = [0, 1, 2].map(n => bush(n * 7 + 3)); RA.bale = bale(); RA.pylon = pylon();
  RA.fly = flyerArt(); RA.bodies = { arm: bodySprite('arm'), leg: bodySprite('leg') }; RA.limbs = { arm: limbSprite('arm'), leg: limbSprite('leg') };
  RA.haze = [hazeLayer('#1c080c'), hazeLayer('#080a16')];
}

/* ---------- мир ---------- */
const zoneOf = s => s < roadDist(ROAD.len[0]) ? 0 : s < roadDist(ROAD.len[0] + ROAD.len[1]) ? 1 : 2;   // 0,2 — город, 1 — леса и поля
const isForest = s => { const a = roadDist(ROAD.len[0]), f = (s - a) / (roadDist(ROAD.len[0] + ROAD.len[1]) - a); return f < .16 || (f > .43 && f < .55) || f > .87; };
const onScreen = (x, y, pad = 90) => x > -pad && x < W + pad && y > -40 && y < H + pad;
/* обойти ячейки вдоль дороги на расстоянии v: от дальних к ближним */
function cells(D, v, size, fn) {
  for (let i = Math.floor((D + 760) / size); i >= Math.floor((D - 420) / size); i--) {
    const u = i * size - D; if (onScreen(rx(u, v), ry(u, v))) fn(i, u, i * size);
  }
}
const inCross = i => hash(i * 5.17 + 2) > .86;                       // ячейка дальнего ряда — пустая поперечная улица
const GM = 48; let gc = null;
function drawGround(D, t) {
  const V = RA; let dx = 0, dy = 0;
  if (gc && gc.V === V && gc.c.width === W + GM * 2 && gc.c.height === H + GM * 2) { dx = Math.round(-(D - gc.D) * V.Ux); dy = Math.round(-(D - gc.D) * V.Uy); }
  else gc = { c: mk(W + GM * 2, H + GM * 2), V, D: 1e12 };
  if (gc.D === 1e12 || Math.abs(dx) > GM - 10 || Math.abs(dy) > GM - 10) { const x = gc.c.getContext('2d'); x.setTransform(1, 0, 0, 1, GM, GM); paintGround(D, x); gc.D = D; dx = dy = 0; }
  g.drawImage(gc.c, dx - GM, dy - GM);
}
function paintGround(D, g) {
  const V = RA, I = iso(g, V.ox, V.oy);
  g.fillStyle = '#15121b'; g.fillRect(-GM - 8, -GM - 8, W + GM * 2 + 16, H + GM * 2 + 16);
  const cut = [-1e6, roadDist(ROAD.len[0]), roadDist(ROAD.len[0] + ROAD.len[1]), 1e6];
  for (let z = 0; z < 3; z++) {
    const u0 = Math.max(-500, cut[z] - D), u1 = Math.min(900, cut[z + 1] - D); if (u1 <= u0) continue;
    const city = z !== 1;
    I.flat(I.box(u0, u1, -700, 700), 0, city ? '#17141d' : '#1d180f');
  }
  for (let i = Math.floor((D - 400) / 80); i < (D + 700) / 80; i++) {          // пятна лесной земли
    const s = i * 80; if (zoneOf(s) === 1 && isForest(s)) { I.flat(I.box(s - D, s + 81 - D, -700, -V.half - 4), 0, '#0e150f'); I.flat(I.box(s - D, s + 81 - D, V.half + 30, 700), 0, '#101710'); }
  }
  cells(D, -V.half - 45, 64, (i, u, s) => { if (zoneOf(s) !== 1 && inCross(i)) { I.flat(I.box(u + 8, u + 56, -500, -V.half), 0, '#232029'); for (let v = -V.half - 30; v > -400; v -= 26) I.flat(I.box(u + 31, u + 33, v - 12, v), 0, '#57513f'); } });
  // мусор, борозды, трава
  for (let row = -14; row <= 14; row++) {
    const v = row * 17; if (Math.abs(v) < V.half + 6) continue;
    cells(D, v, 23, (i, u, s) => {
      const r = hash(i * 7.3 + row * 3.1), [x, y] = I.pt(u + r * 18, v + hash(i + row) * 14);
      if (zoneOf(s) !== 1) { g.fillStyle = r > .7 ? '#2b2530' : '#0e0c13'; g.fillRect(x | 0, y | 0, r > .9 ? 3 : 2, 1); }
      else if (isForest(s)) { g.fillStyle = r > .6 ? '#1d2c1a' : '#0a0f0a'; g.fillRect(x | 0, y | 0, 1, 2); }
      else { I.seg([u, v, 0], [u + 17, v, 0], row & 1 ? '#3a2f18' : '#2b2313'); if (r > .72) { g.fillStyle = '#7a6a30'; g.fillRect(x | 0, y - 2 | 0, 1, 2); } }
    });
  }
  // дорога
  for (let z = 0; z < 3; z++) {
    const u0 = Math.max(-500, cut[z] - D), u1 = Math.min(900, cut[z + 1] - D); if (u1 <= u0) continue;
    const city = z !== 1, shoulder = city ? 9 : 6;
    I.flat(I.box(u0, u1, -V.half - shoulder, V.half + shoulder), 0, city ? '#34303b' : '#3b2f1d');
    I.flat(I.box(u0, u1, -V.half, V.half), 0, city ? '#23212b' : '#252329');
    for (const v of [-V.half, V.half]) I.flat(I.box(u0, u1, v - .8, v + .8), 0, city ? '#6b6674' : '#57503c');
  }
  cells(D, 0, 30, (i, u) => { for (const v of [-V.LW / 2, V.LW / 2]) I.flat(I.box(u, u + 14, v - .7, v + .7), 0, '#a59a72'); });
  cells(D, 0, 17, (i, u) => {                                                  // выбоины, трещины, стекло
    const r = hash(i * 3.9), v = (hash(i + 17) - .5) * V.half * 1.8, [x, y] = I.pt(u, v);
    g.fillStyle = r > .8 ? '#121017' : r > .5 ? '#2d2a36' : '#1b1921'; g.fillRect(x | 0, y | 0, r > .9 ? 3 : 2, 1);
    if (r > .95) I.seg([u, v, 0], [u + 9, v + 4, 0], '#121017');
  });
}

/* разрушенный участок: расколотый асфальт на последнем этапе (рисунок, не преграда) */
function drawCracks(D) {
  const V = RA, I = iso(g, V.ox, V.oy), from = roadDist(ROAD.len[0] + ROAD.len[1]) + 120;
  cells(D, 0, 46, (i, u, s) => {
    if (s < from || hash(i * 9.7) < .25) return;
    let v = (hash(i + 5) - .5) * V.half * 1.7, a = u;
    for (let k = 0; k < 4; k++) {
      const nu = a + 5 + hash(i * 3 + k) * 8, nv = clamp(v + (hash(i * 7 + k) - .5) * 14, -V.half, V.half);
      I.seg([a, v, 0], [nu, nv, 0], '#0a080d', 1); I.seg([a, v + 1.4, 0], [nu, nv + 1.4, 0], '#4a4553', 1); a = nu; v = nv;
    }
  });
}

/* дальняя сторона: ряды домов или деревьев, техника, ЛЭП */
function drawFar(D, t, dt, seen) {
  const V = RA;
  for (let row = 2; row >= 0; row--) {
    const v = -(V.half + 18 + row * 66);
    cells(D, v, 64, (i, u, s) => {
      const z = zoneOf(s); if (z === 1) return;
      if (inCross(i)) return;
      const r = hash(i * 3.7 + row * 11.3);
      const kind = z === 0 ? (r < .36 ? 0 : r < .68 ? 1 : .68 <= r && r < .9 ? 2 : -1) : (r < .14 ? 0 : r < .62 ? 1 : r < .93 ? 2 : -1);
      if (kind < 0) { put(V.heap[i & 3], u + 30, v - 8); return; }
      const b = V.build[row][kind][(i * 7 + row) % 3 < 0 ? 0 : ((i * 7 + row) % 3)];
      const bx = Math.round(rx(u + 4, v) - b.ax), by = Math.round(ry(u + 4, v) - b.ay);
      g.drawImage(b.c, bx, by);
      for (let k = 0; k < b.fires.length; k++) {
        const f = b.fires[k], fx = rx(u + 4 + f[0], v + f[1]), fy = ry(u + 4 + f[0], v + f[1], f[2]), fl = flames[2];
        g.globalAlpha = row ? .75 : 1; g.drawImage(fl.c, Math.round(fx - fl.w / 2), Math.round(fy - fl.h + 6)); g.drawImage(flames[2].c, Math.round(fx - fl.w / 2) + 7, Math.round(fy - fl.h + 9)); g.globalAlpha = 1;
        if (Math.random() < dt * .5) part({ k: 'smoke', x: fx, y: fy - 18, vy: -14, vx: 6, life: 3, r: 1 });
      }
      if (row === 0) {
        for (let k = 0; k < b.wins.length; k += 2) { const w = b.wins[k]; if (hash(Math.floor(t * 8) + k + i) > .55) { g.fillStyle = '#ffd24a'; g.fillRect(rx(u + 4 + w[0], v + w[1]) - 1 | 0, ry(u + 4 + w[0], v + w[1], w[2]) | 0, 2, 2); } }
        seen.push({ u: u + 4, v, b, i });
      }
    });
    cells(D, v - 4, 25, (i, u, s) => {                                  // лес стеной
      if (zoneOf(s) !== 1 || !isForest(s)) return;
      for (let k = 0; k < 2; k++) put(V.pines[(i + k * 2 + row) % 3 < 0 ? 0 : (i + k * 2 + row) % 3][row], u + hash(i * 9 + k + row) * 18, v - k * 28 - hash(i + k * 5) * 16);
    });
    cells(D, v - 10, 90, (i, u, s) => {                                 // поля: стога, одинокие деревья
      if (zoneOf(s) !== 1 || isForest(s)) return;
      const r = hash(i * 2.9 + row);
      if (row === 2) { if (r > .35) put(V.pines[(i & 1)][2], u, v - 20); }
      else if (r > .66) put(V.bale, u, v - 20 - row * 8); else if (r < .14) put(V.pines[2][row], u, v - 30);
    });
    if (row === 1) drawPylons(D);
  }
  // обочина дальней стороны: техника и солдаты
  cells(D, -V.half - 8, 64, (i, u, s) => {
    if (zoneOf(s) === 1) { if (hash(i * 8.1) > .6) put(V.bush[i % 3 < 0 ? 0 : i % 3], u, -V.half - 14); return; }
    if (!inCross(i) && hash(i * 6.3 + 5) > .78) {
      put(V.army[i & 1], u + 30, -V.half - 14);
      for (let k = 0; k < 2; k++) { const su = u + 4 + k * 8, x = rx(su, -V.half - 12) | 0, y = ry(su, -V.half - 12) | 0;
        g.fillStyle = '#0b0a0e'; g.fillRect(x - 2, y - 11, 5, 8); g.fillRect(x - 2, y - 3, 2, 3); g.fillRect(x + 1, y - 3, 2, 3); g.fillStyle = '#565b41'; g.fillRect(x - 1, y - 13, 3, 3); g.fillStyle = '#2a2a2e'; g.fillRect(x, y - 9, 7, 1);
        if (Math.sin(t * 23 + i + k * 2.4) > .86) { g.fillStyle = '#fff2b0'; g.fillRect(x + 7, y - 10, 3, 3); }
      }
    } else if (hash(i * 4.4) > .5) put(V.rubble[i & 3], u + 20, -V.half - 10);
  });
}
function drawPylons(D) {
  const V = RA, v = -(V.half + 66), step = 210, tops = [];
  cells(D, v, step, (i, u, s) => { if (zoneOf(s) === 1 && !isForest(s)) { put(V.pylon, u, v); tops.push({ i, u }); } });
  for (const a of tops) {
    if (!tops.some(b => b.i === a.i + 1)) continue;
    for (const [dv, z] of [[-18, PYH - 14], [18, PYH - 14], [-18, PYH - 2], [18, PYH - 2]]) {
      g.fillStyle = '#4c4a5c';
      for (let k = 0; k <= 46; k++) { const f = k / 46, u = a.u + step * f; g.fillRect(rx(u, v + dv) | 0, ry(u, v + dv, z - 16 * f * (1 - f)) | 0, 1, 1); }
    }
  }
}
/* ближняя сторона: всё низкое у дороги, чтобы не закрывать машины */
function drawNear(D, t, dt) {
  const V = RA;
  [[14, 46], [44, 52], [86, 58], [134, 64], [186, 70]].forEach(([off, size], row) => {
    const v = V.half + off + 6;
    cells(D, v, size, (i, u, s) => {
      const r = hash(i * 9.7 + row * 4.3), uu = u + r * 16, vv = v + hash(i + row * 7) * 12;
      if (zoneOf(s) !== 1) {
        if (row === 0 && r > .9) { const x = rx(uu, vv) | 0, y = ry(uu, vv) | 0; g.fillStyle = '#0c0a12'; g.fillRect(x, y - 24, 2, 24); g.fillRect(x - 6, y - 25, 8, 2); g.fillStyle = hash(Math.floor(t * 7) + i) > .7 ? '#ffe2a0' : '#3a2a14'; g.fillRect(x - 6, y - 23, 3, 2); return; }
        if (r < .2) return;
        if (row > 1 && r > .62) { const b = V.build[r > .82 ? 1 : 0][2][i % 3 < 0 ? 0 : i % 3]; put(b, uu, vv + 14); } else put(row > 0 && r > .45 ? V.heap[i & 3] : V.rubble[i & 3], uu, vv);
        if (r > .84 && row > 0) { const fl = flames[2], x = rx(uu, vv), y = ry(uu, vv, 5); g.drawImage(fl.c, Math.round(x - fl.w / 2), Math.round(y - fl.h + 7)); if (Math.random() < dt * .4) part({ k: 'smoke', x, y: y - 14, vy: -12, vx: 5, life: 2.5, r: 0 }); }
      } else if (isForest(s)) {
        if (row === 0) { if (r > .4) put(V.bush[i % 3 < 0 ? 0 : i % 3], uu, vv); }
        else { put(row === 1 ? V.smallPines[i % 3 < 0 ? 0 : i % 3] : V.pines[i % 3 < 0 ? 0 : i % 3][0], uu, vv + (row > 1 ? 8 : 0)); if (row > 1) put(V.smallPines[(i + 1) % 3 < 0 ? 0 : (i + 1) % 3], uu + 24, vv - 10); }
      } else {
        if (row === 0) { g.fillStyle = '#4a3820'; const x = rx(uu, V.half + 13) | 0, y = ry(uu, V.half + 13) | 0; g.fillRect(x, y - 6, 2, 6); if (r > .3) { const x2 = rx(u + size, V.half + 13) | 0, y2 = ry(u + size, V.half + 13) | 0; Pen(g).line(x, y - 4, x2, y2 - 4, '#3a2c18'); } }
        else if (scene.marks.some(m => m.stick && Math.abs(m.s - s - 8) < 34)) return; else if (r > .72) put(V.bale, uu, vv); else if (r < .3) put(V.bush[i & 1], uu, vv);
      }
    });
  });
}

/* ---------- заезд: состояние ---------- */
const movesQ = [];
function newRoadScene(stage) { return { R: newRoad(stage), D: roadDist(roadStart(stage)), t: 0, air: [], flyers: [], marks: [], tracers: [], done: {}, crash: null, finish: null, jeepU: 0, fadeIn: 1 }; }
function startRoad(stage = 0) {
  setState('road'); scene = newRoadScene(stage); movesQ.length = 0; parts = []; shake = 0; banner = { t: 0, i: stage };
  showPads(); startMusic(1);
}
function flyer(kind, o = {}) {
  const dir = o.dir || (Math.random() < .5 ? 1 : -1);
  scene.flyers.push(Object.assign({ kind, dir, x: dir > 0 ? -50 : W + 50, y: Math.max(46, H * (.14 + Math.random() * .16)), v: (kind === 'jet' ? 150 : 42) * dir }, o));
}
/* ракета летит в точку мира (s,v); stick — не взрывается, а втыкается в поле */
function missile(s, v, o = {}) { scene.air.push(Object.assign({ s, v, t: 0, dur: 1.1, stick: false, from: null }, o)); sfx('fire'); }
const impactAhead = (sec, ahead) => roadDist(Math.min(roadTotal(), scene.R.t + sec)) + ahead;
function events() {
  const S = scene, R = S.R, st = R.stage, tt = R.t - roadStart(st), once = (key, at, fn) => { if (tt >= at && tt < at + 1 && !S.done[key]) { S.done[key] = 1; fn(); } };
  if (st === 1) {
    once('h1', 2, () => flyer('heli', { dir: 1 })); once('p1', 7, () => flyer('jet', { dir: -1 }));
    once('r1', 11, () => missile(impactAhead(1.2, RA.tall ? 180 : 220), -(RA.half + 28), { dur: 1.2 }));
    once('h2', 19, () => flyer('heli', { dir: -1 })); once('p2', 24, () => flyer('jet', { dir: 1 }));
    once('r2', 27, () => missile(impactAhead(1.3, RA.tall ? 125 : 190), RA.half + (RA.tall ? 30 : 34), { dur: 1.3, stick: true }));   // эта втыкается по эту сторону дороги — рядом, чтобы разглядеть
    once('h3', 34, () => { flyer('heli', { dir: 1 }); flyer('heli', { dir: 1, x: -110, y: Math.max(64, H * .34) }); });
    once('p3', 40, () => flyer('jet', { dir: -1 })); once('h4', 46, () => flyer('heli', { dir: -1 }));
  }
  if (st === 2) for (let k = 0; k < 6; k++) once('j' + k, 2 + k * 9, () => {
    flyer('jet', { dir: k & 1 ? 1 : -1 });
    missile(impactAhead(1.5, 90 + k * 22), -(RA.half + 34 + (k % 3) * 26), { dur: 1.5 });
  });
  for (const row of R.rows) if (row.strike && !row.jet && row.ta - R.t < ROAD.track + .5) { row.jet = true; flyer('jet', {}); sfx('fire'); }
}
const ROAD_V = lane => (lane - 1) * RA.LW;
const itemU = (row, it) => (roadDist(row.ta) - scene.D) * (moving(it.type) ? ROAD.carSpeed : 1) + (ROAD.jeep + ROAD.width[it.type]) / 2 - 5;

function drawRocketShape(x, y, dx, dy, t, k = 1) {
  const P = Pen(g, x, y, k), l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; x = y = 0;
  P.line(x - dx * 15, y - dy * 15, x, y, '#b9b4c4', 3); P.line(x, y, x + dx * 3, y + dy * 3, '#d8392a', 3);
  P.line(x - dx * 15 - dy * 4, y - dy * 15 + dx * 4, x - dx * 10, y - dy * 10, '#77727f', 2); P.line(x - dx * 15 + dy * 4, y - dy * 15 - dx * 4, x - dx * 10, y - dy * 10, '#77727f', 2);
  if (t) { P.line(x - dx * 16, y - dy * 16, x - dx * (22 + t * 6), y - dy * (22 + t * 6), '#ffb020', 3); P.line(x - dx * 17, y - dy * 17, x - dx * 19, y - dy * 19, '#fff3b0', 3); }
}
function drawMarks(t, dt) {                                        // воронки и застрявшие ракеты в полях
  for (const m of scene.marks) {
    const u = m.s - scene.D; if (u < -420) continue;
    const x = rx(u, m.v), y = ry(u, m.v);
    if (m.stick) {
      const P = Pen(g); P.ell(x, y, 11, 5, '#0d0908'); P.ell(x, y - 1, 7, 3, '#4a3620');
      drawRocketShape(x + 2, y - 3, .38, .92, 0, 1.7);
      P.ell(x + 2, y - 1, 6, 2.5, '#1a120c');
      if (Math.random() < dt * 4) part({ k: 'smoke', x: x - 3, y: y - 16, vy: -11, vx: 4, life: 2, r: 0 });
    } else {
      put(RA.crater, u, m.v); const fl = flames[1];
      if (m.age < 9) g.drawImage(fl.c, Math.round(x - fl.w / 2), Math.round(y - fl.h + 6));
      m.age += dt; if (Math.random() < dt * 3) part({ k: 'smoke', x, y: y - 12, vy: -14, vx: 5, life: 3, r: 1 });
    }
  }
}
function drawSkyThings(t, dt) {
  const S = scene;
  for (let i = S.air.length - 1; i >= 0; i--) {
    const m = S.air[i]; m.t += dt; const p = clamp(m.t / m.dur, 0, 1), u = m.s - S.D, x1 = rx(u, m.v), y1 = ry(u, m.v);
    const x = x1 - (1 - p) * 90, y = y1 - (1 - p) * (y1 + 30);
    if (p < 1) {
      Pen(g).ell(x1, y1, 2 + p * 5, 1 + p * 2.5, 'rgba(0,0,0,.5)');
      drawRocketShape(x, y, 90, y1 + 30, .5 + Math.random() * .5);
      if (Math.random() < dt * 40) part({ k: 'smoke', x: x - 10, y: y - 22, vy: -4, vx: -3, life: .9, r: 0 });
    } else {
      S.air.splice(i, 1); S.marks.push({ s: m.s, v: m.v, stick: m.stick, age: 0 });
      if (m.stick) { for (let k = 0; k < 18; k++) part({ k: 'spark', c: k & 1 ? '#7a6030' : '#3a2c1c', x: x1, y: y1, vx: (Math.random() - .5) * 60, vy: -20 - Math.random() * 60, g: 160, life: .7, s: 2 }); shake = 2; sfx('hit'); }
      else { boom(x1, y1 - 4, 44, 14); shake = 7; sfx('boom'); }
    }
  }
  for (let i = S.flyers.length - 1; i >= 0; i--) {
    const f = S.flyers[i]; f.x += f.v * dt;
    if (f.x < -140 || f.x > W + 140) { S.flyers.splice(i, 1); continue; }
    const art = RA.fly[f.kind], bob = f.kind === 'heli' ? Math.sin(t * 3 + i) * 2 : 0, x = Math.round(f.x), y = Math.round(f.y + bob);
    g.globalAlpha = .3; Pen(g).ell(x, Math.min(H - 8, y + H * .34), art.width * .36, 4, '#000'); g.globalAlpha = 1;
    g.save(); g.translate(x, y); if (f.dir < 0) g.scale(-1, 1);
    g.drawImage(art, -art.width / 2, -art.height / 2);
    if (f.kind === 'heli') {
      const w = Math.floor(t * 30) % 2 ? 24 : 13; g.fillStyle = '#c9c4d8'; g.fillRect(4 - w, -7, w * 2, 1);
      g.fillRect(-23, -8 + (Math.floor(t * 30) % 2) * 3, 1, 8); if (Math.sin(t * 8) > .6) { g.fillStyle = '#ff3b2a'; g.fillRect(-20, -4, 2, 2); }
    } else if (Math.random() < dt * 40) part({ k: 'smoke', x: x - f.dir * 28, y, vy: 0, vx: -f.dir * 10, life: .8, r: 0 });
    g.restore();
  }
}
/* перестрелка из окон через дорогу */
function drawShootout(t, dt, seen) {
  const S = scene, zone = zoneOf(S.D + 200);
  const hot = zone !== 1 && hash(Math.floor(S.D / 620) * 4.7 + 1) > .34;
  if (hot && seen.length && Math.random() < dt * 9) {
    const q = seen[Math.random() * seen.length | 0], b = q.b, u = q.u + 4 + Math.random() * (b.w - 8), z = 8 + Math.random() * (b.h - 12);
    const tu = q.u + (Math.random() - .3) * 90, tv = RA.half + 20 + Math.random() * 60, back = Math.random() < .42;
    const a = { s: S.D + u, v: q.v, z }, c = { s: S.D + tu, v: tv, z: 5 + Math.random() * 6 };
    S.tracers.push({ a: back ? c : a, b: back ? a : c, t: 0, c: back ? '#ff9a6a' : '#ffe48a' });
    if (Math.random() < .25) sfx('gun');
  }
  for (let i = S.tracers.length - 1; i >= 0; i--) {
    const r = S.tracers[i]; r.t += dt * 3.4; if (r.t > 1.15) { S.tracers.splice(i, 1); continue; }
    const at = f => { const s = lerp(r.a.s, r.b.s, f) - S.D, v = lerp(r.a.v, r.b.v, f); return [rx(s, v), ry(s, v, lerp(r.a.z, r.b.z, f))]; };
    const p = at(clamp(r.t, 0, 1)), q = at(clamp(r.t - .14, 0, 1)); Pen(g).line(q[0], q[1], p[0], p[1], r.c);
    if (r.t < .2) { const m = at(0); g.fillStyle = '#fff6c8'; g.fillRect(m[0] - 1 | 0, m[1] - 1 | 0, 3, 3); }
  }
}
/* свет фар */
function headlights(v) {
  const I = iso(g, RA.ox, RA.oy);
  g.globalAlpha = .09; I.flat([[16, v - 5], [88, v - 17], [88, v + 17], [16, v + 5]], 0, '#ffe9a8'); g.globalAlpha = .07; I.flat([[16, v - 4], [52, v - 9], [52, v + 9], [16, v + 4]], 0, '#fff4c8'); g.globalAlpha = 1;
}
function drawItem(row, it, u, t, dt, R) {
  const v = ROAD_V(it.lane);
  if (it.type === 'car' || it.type === 'bus') {                // попутные: едут медленнее нас, колёса крутятся
    const s = (it.type === 'car' ? RA.cars : RA.buses)[it.col]; put(s, u, v); spinWheels(s, u, v, 0, -t * 9 - row.id);
  }
  else if (it.type === 'wreck') {
    put(RA.wrecks[it.col], u, v);
    const fl = flames[2], x = rx(u + 7, v), y = ry(u + 7, v, 9);
    g.drawImage(fl.c, Math.round(x - fl.w / 2), Math.round(y - fl.h + 6));
    if (Math.random() < dt * 3) part({ k: 'smoke', x, y: y - 12, vy: -16, vx: 4, life: 2.2, r: 1 });
    if (Math.sin(t * 9 + row.id) > .5) { g.fillStyle = '#ffb020'; g.fillRect(rx(u - 14, v + 6) | 0, ry(u - 14, v + 6, 7) | 0, 2, 2); }     // аварийка
  }
  else if (it.type === 'crater') {
    put(RA.crater, u, v);
    if (Math.random() < dt * 2.5) part({ k: 'smoke', x: rx(u, v), y: ry(u, v, 5), vy: -10, vx: 4, life: 1.8, r: 0 });
  }
  else if (it.type === 'rubble') put(RA.block[(row.id + it.lane) % 3], u, v);
  else if (it.type === 'fall') drawFalling(it, u, v, t, dt);
}
/* конструкция летит сверху: на асфальте растёт тень и мигает метка, потом удар и пыль */
function drawFalling(it, u, v, t, dt) {
  const k = clamp((u - 115) / 170, 0, 1), z = Math.pow(k, 1.5) * 84, I = iso(g, RA.ox, RA.oy);
  if (z > 0) {
    it.high = true;
    g.globalAlpha = .25 + .4 * (1 - k); I.flat([[u - 11, v - 7], [u + 11, v - 7], [u + 11, v + 7], [u - 11, v + 7]], 0, '#000'); g.globalAlpha = 1;
    g.fillStyle = Math.floor(t * 9) % 2 ? '#ff2a12' : '#ffd060';
    for (const [du, dv] of [[-13, -9], [13, -9], [13, 9], [-13, 9]]) { const q = I.pt(u + du, v + dv); g.fillRect(q[0] - 1 | 0, q[1] - 1 | 0, 3, 3); }
    put(RA.fall, u, v, z);
    if (Math.random() < dt * 14) part({ k: 'spark', c: '#8d8590', x: rx(u, v) + (Math.random() - .5) * 16, y: ry(u, v, z), vx: 0, vy: -10, g: 180, life: .6, s: 2 });
  } else {
    if (it.high && !it.landed && !scene.crash) {
      it.landed = true; shake = Math.max(shake, 3); sfx('collapse', { vol: .7 }); sfx('clatter', { at: .08 });
      for (let i = 0; i < 9; i++) part({ k: 'smoke', x: rx(u, v) + (Math.random() - .5) * 30, y: ry(u, v, 2) + (Math.random() - .5) * 10, vy: -7, vx: (Math.random() - .5) * 26, life: 1, r: i & 1 });
    }
    put(RA.fall, u, v);
  }
}

/* ---------- война вокруг трассы: разрывы, дымовые завесы, туман в конце ---------- */
function roadAmbient(dt) {
  const S = scene, R = S.R, st = R.stage, rnd = (a, b) => a + Math.random() * (b - a);
  if (!S.war) S.war = { shell: 3, screen: 4, screens: [], queue: [] };
  const w = S.war, calm = R.t > roadTotal() - 2.5;
  if (!S.crash && !S.finish && !calm) {
    if ((w.shell -= dt) <= 0) {                                 // разрывы рядом с трассой; на последнем этапе — сериями
      w.shell = st === 0 ? rnd(5, 8) : st === 1 ? rnd(2.6, 4.4) : rnd(2.2, 3.6);
      for (let i = 0, n = st === 2 ? 3 : 1; i < n; i++) w.queue.push({ at: i * .28 });
    }
    if (st > 0 && (w.screen -= dt) <= 0) {                      // дымовая завеса поперёк дальней части дороги
      w.screen = rnd(8, 12);
      w.screens.push({ s: S.D + 420, puffs: Array.from({ length: 22 }, () => ({ du: rnd(-55, 55), v: rnd(-RA.half - 26, RA.half + 26), z: rnd(4, 26), r: rnd(9, 19) })) });
    }
  }
  for (let i = w.queue.length - 1; i >= 0; i--) {
    const q = w.queue[i]; if ((q.at -= dt) > 0) continue;
    w.queue.splice(i, 1);
    const side = Math.random() < .5 ? -1 : 1, u = rnd(30, 260), v = side * (RA.half + rnd(24, 64)), x = rx(u, v), y = ry(u, v);
    boom(x, y - 4, 22, 9); shake = Math.max(shake, 3); sfx('boom', { pan: x / W * 2 - 1, vol: .7 });
    S.marks.push({ s: S.D + u, v, stick: false, age: 5.5 });
  }
}
function drawScreens(t) {                                        // завеса редеет, когда подъезжаешь: преграды всегда видно заранее
  const w = scene.war; if (!w) return;
  for (let i = w.screens.length - 1; i >= 0; i--) {
    const sc = w.screens[i], u = sc.s - scene.D;
    if (u < 40) { w.screens.splice(i, 1); continue; }
    for (const p of sc.puffs) {
      const pu = u + p.du, a = clamp((pu - 120) / 80, 0, 1); if (!a) continue;
      const x = rx(pu, p.v) + Math.sin(t * .7 + p.du) * 3, y = ry(pu, p.v, p.z);
      g.globalAlpha = .3 * a; DISC.ell(x, y, p.r, p.r * .72, '#6d6874'); g.globalAlpha = .18 * a; DISC.ell(x - 3, y - 4, p.r * .62, p.r * .48, '#a49ea9');
    }
  }
  g.globalAlpha = 1;
}
function drawFog(t, a) {
  if (a <= 0) return;
  g.globalAlpha = a * .8; g.fillStyle = '#b9b5c2'; g.fillRect(-8, -8, W + 16, H + 16);
  for (let i = 0; i < 16; i++) {
    const x = ((hash(i) * (W + 160) - t * (14 + hash(i + 4) * 22)) % (W + 160) + W + 160) % (W + 160) - 80;
    g.globalAlpha = a * .22; DISC.ell(x, hash(i + 9) * H, 34 + hash(i + 2) * 40, 13 + hash(i + 7) * 16, '#dedbe4');
  }
  g.globalAlpha = 1;
}
function roadSound(dt) {
  const S = scene, R = S.R, slow = S.finish ? clamp(1 - S.finish.t / 2.4, 0, 1) : 1;
  const rumble = loopSound('rumble'); if (rumble) rumble.set([.5, .34, .2][R.stage] * (.3 + .7 * slow));       // гул боя остаётся позади
  if (S.crash) { if (loops.engine) loops.engine.stop(.4); return; }
  const eng = loopSound('engine');
  if (eng) eng.set(.05 * (.35 + .65 * slow), (30 + ROAD.v[R.stage] * .42) * (.45 + .55 * slow) * (1 + Math.sin(S.t * 2.3) * .025 + (Math.abs(R.y - R.lane) > .05 ? .1 : 0)));
}

/* прицел ведёт джип, замирает на его полосе, и туда падает ракета */
const STRIKE_U = (ROAD.jeep) / 2 - 4;
function drawStrikes(t, dt) {
  const S = scene, R = S.R;
  for (const row of R.rows) {
    if (!row.strike) continue;
    const left = row.ta - R.t; if (left > ROAD.track) continue;
    const locked = row.lane !== null, lane = locked ? row.lane : R.lane, v = ROAD_V(lane);
    const u = roadDist(row.ta) - S.D + STRIKE_U;
    if (!row.boom) {
      // пока прицел ведёт — он держится перед джипом; замер — и остаётся на асфальте
      const I = iso(g, RA.ox, RA.oy), au = locked ? u : ROAD.v[2] * ROAD.lock + STRIKE_U, x = rx(au, v), y = ry(au, v);
      const k = locked ? 1 : 1 + (left - ROAD.lock) * .7;
      g.fillStyle = locked ? (Math.floor(t * 16) % 2 ? '#ff2a12' : '#fff0c0') : (Math.floor(t * 7) % 2 ? '#ffb020' : '#7a4a10');
      for (const r of [13, 6]) for (let a = 0; a < 6.28; a += .18) { const q = I.pt(au + Math.cos(a) * r * k, v + Math.sin(a) * r * k * .8); g.fillRect(q[0] | 0, q[1] | 0, 2, 2); }
      for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) I.seg([au + du * 9 * k, v + dv * 7 * k, 0], [au + du * 19 * k, v + dv * 15 * k, 0], g.fillStyle, 1);
      const p = clamp(1 - left / .65, 0, 1);
      if (p > 0) {
        Pen(g).ell(x, y, 2 + p * 6, 1 + p * 3, 'rgba(0,0,0,.55)');
        drawRocketShape(x - (1 - p) * 70, y - (1 - p) * (y + 30), 70, y + 30, .5 + Math.random() * .5, 1.5);
        if (Math.random() < dt * 40) part({ k: 'smoke', x: x - (1 - p) * 70 - 14, y: y - (1 - p) * (y + 30) - 30, vy: -4, vx: -3, life: .9, r: 0 });
      }
    } else if (u > -420) {
      put(RA.crater, u, v);
      if (left > -1.2) { const fl = flames[0]; g.drawImage(fl.c, Math.round(rx(u, v) - 14), Math.round(ry(u, v) - 34), 28, 38); }
      else { const fl = flames[2]; g.drawImage(fl.c, Math.round(rx(u, v) - 8), Math.round(ry(u, v) - 16)); }
      if (Math.random() < dt * 4) part({ k: 'smoke', x: rx(u, v), y: ry(u, v, 16), vy: -18, vx: 5, life: 2.5, r: 1 });
    }
  }
}
function blast(row) {
  const u = roadDist(row.ta) - scene.D + STRIKE_U, v = ROAD_V(row.lane), x = rx(u, v), y = ry(u, v, 4);
  boom(x, y, 60, 15); boom(x + 10, y - 8, 20, 8); shake = 9; sfx('boom'); sfx('crash');
}

/* ---------- авария ---------- */
function startCrash(item, row) {
  const S = scene, v = ROAD_V(S.R.y), bits = [];
  const add = (len, wid, h, col, o = {}) => bits.push(Object.assign({ u: (Math.random() - .5) * 20, v: v + (Math.random() - .5) * 12, z: 6 + Math.random() * 8, vu: -30 + Math.random() * 110, vv: (Math.random() - .5) * 110, vz: 45 + Math.random() * 105, yaw: Math.random() * 6.3, spin: (Math.random() - .5) * 14, len, wid, h, col }, o));
  add(10, 13, 2, [BLUE.top, BLUE.side, BLUE.end]); add(9, 3, 6, [BLUE.top, BLUE.side, BLUE.end]); add(9, 3, 6, [BLUE.side, BLUE.end, BLUE.dark]);
  add(8, 8, 2, [BLUE.lite, BLUE.side, BLUE.end]); add(14, 2, 2, ['#8d9a58', '#6c7544', '#474e2c']);
  for (let i = 0; i < 4; i++) add(6, 4, 5, ['#2a2730', '#100e14', '#1a1720'], { wheel: true });
  for (let i = 0; i < 14; i++) add(1 + Math.random() * 4, 1 + Math.random() * 2, 1 + Math.random() * 2, i % 3 ? [BLUE.side, BLUE.end, BLUE.dark] : ['#3a3844', '#232129', '#17151d']);
  S.crash = { t: 0, v, bits, item, row, man: { u: 0, v: v - 4, z: 16, vu: 100, vv: -6, vz: 45, a: .5, down: false }, lost: Math.random() < .5 ? 'arm' : 'leg', limb: null, blood: [], mark: null };
  const x = rx(4, v), y = ry(4, v, 16);
  for (let i = 0; i < 46; i++) part({ k: 'spark', c: i % 3 ? '#cfeaff' : '#7fb4de', x, y, vx: 20 + Math.random() * 110, vy: -70 + Math.random() * 90, g: 170, life: .4 + Math.random() * .9, s: 1 + (i & 1) });   // стекло
  boom(rx(8, v), ry(8, v, 8), 56, 15); shake = 10; sfx('crash'); sfx('boom'); showPads();
  for (let i = 0; i < 9; i++) sfx('clatter', { at: .12 + i * .11 + Math.random() * .08, vol: 1 - i * .09, pan: Math.random() - .5 });
}
/* пятно крови на асфальте (в координатах дороги) */
function splat(C, u, v, r) { if (C.blood.length < 260) C.blood.push({ u, v, r, c: Math.random() < .3 ? '#7c0b10' : '#520509' }); }
function drawBlood() {
  const P = Pen(g);
  for (const b of scene.crash.blood) P.ell(rx(b.u, b.v), ry(b.u, b.v), b.r * 1.15, b.r * .7, b.c);
}
/* первый удар об асфальт: отрывает конечность */
function hitGround(C, m) {
  C.limb = { u: m.u - 2, v: m.v, z: 4, vu: 25 + Math.random() * 45, vv: (Math.random() < .5 ? -1 : 1) * (32 + Math.random() * 22), vz: 80, a: 0, spin: 13 };
  for (let i = 0; i < 9; i++) splat(C, m.u + (Math.random() - .5) * 16, m.v + (Math.random() - .5) * 13, 1 + Math.random() * 3);
  const x = rx(m.u, m.v), y = ry(m.u, m.v, 3);
  for (let i = 0; i < 34; i++) part({ k: 'spark', c: i % 3 ? '#a50f16' : '#d21c22', x, y, vx: (Math.random() - .3) * 90, vy: -15 - Math.random() * 75, g: 170, life: .35 + Math.random() * .5, s: 1 + (i & 1) });
  sfx('hit'); shake = 4;
}
function drawCrash(t, dt) {
  const C = scene.crash, V = RA; C.t += dt;
  const k = C.t < .75 ? .45 : 1, h = dt * k;                        // первые мгновения — замедленно
  put(V.husk, -3, C.v);
  const fl = flames[0], fx = rx(-4, C.v), fy = ry(-4, C.v, 10);
  g.drawImage(fl.c, Math.round(fx - fl.w / 2), Math.round(fy - fl.h + 9));
  if (Math.random() < dt * 8) part({ k: 'smoke', x: fx, y: fy - 22, vy: -20, vx: 6, life: 3, r: 2 });
  for (const b of C.bits) {
    b.vz -= 230 * h; b.u += b.vu * h; b.v += b.vv * h; b.z += b.vz * h; b.yaw += b.spin * h;
    if (b.z < 0) { b.z = 0; if (b.vz < -30) b.vz *= -.34; else b.vz = 0; b.vu *= .62; b.vv *= .62; b.spin *= .5; }
    if (b.z === 0) { const f = Math.pow(.08, h); b.vu *= f; b.vv *= f; b.spin *= f; }
  }
  const I = iso(g, V.ox, V.oy), cs = b => { const c = Math.cos(b.yaw), s = Math.sin(b.yaw); return I.box(-b.len / 2, b.len / 2, -b.wid / 2, b.wid / 2).map(([u, v]) => [b.u + u * c - v * s, b.v + u * s + v * c]); };
  for (const b of C.bits.slice().sort((a, c) => (a.v * V.Vy + a.u * V.Uy) - (c.v * V.Vy + c.u * V.Uy))) {
    if (b.z > 1) { g.globalAlpha = .35; I.flat(cs(b), 0, '#000'); g.globalAlpha = 1; }
    I.prism(cs(b), b.z, b.z + b.h, b.col[0], b.col[1], b.col[2]);
  }
  const m = C.man;
  if (!m.down) {
    m.vz -= 190 * h; m.u += m.vu * h; m.v += m.vv * h; m.z += m.vz * h; m.a += 9 * h;
    if (m.z <= 0) { m.z = 0; m.down = true; m.a = Math.PI * .56; m.vu = 92; hitGround(C, m); }
  } else if (m.vu > 3) {                                          // тело волочит по асфальту
    m.u += m.vu * h; m.v += m.vv * h; m.vu *= Math.pow(.2, h); m.vv *= Math.pow(.2, h);
    const last = C.mark;
    if (!last || Math.hypot(m.u - last.u, m.v - last.v) > 1.6) {
      C.mark = { u: m.u, v: m.v };
      splat(C, m.u - 6, m.v + (Math.random() - .5) * 3, 2.6 + Math.random() * 1.8);
      if (Math.random() < .5) splat(C, m.u - 4 + Math.random() * 6, m.v + (Math.random() - .5) * 15, .7 + Math.random());
    }
    if (Math.random() < dt * 16) part({ k: 'spark', c: '#9a0f14', x: rx(m.u, m.v), y: ry(m.u, m.v, 2), vx: (Math.random() - .5) * 40, vy: -Math.random() * 30, g: 130, life: .4, s: 2 });
  }
  const mx = rx(m.u, m.v), my = ry(m.u, m.v, m.z);
  g.globalAlpha = .4; Pen(g).ell(mx, ry(m.u, m.v), 9, 4, '#000'); g.globalAlpha = 1;
  if (m.down) { const spread = clamp((C.t - 1.6) / 2, 0, 1); Pen(g).ell(mx + 2, my + 1, 3 + spread * 10, 1.5 + spread * 4.5, '#4a060a'); }
  const l = C.limb;
  if (l) {                                                         // оторванная рука или нога летит отдельно
    if (l.z > 0 || l.vz > 0) { l.vz -= 200 * h; l.u += l.vu * h; l.v += l.vv * h; l.z += l.vz * h; l.a += l.spin * h;
      if (Math.random() < dt * 30) part({ k: 'spark', c: '#9a0f14', x: rx(l.u, l.v), y: ry(l.u, l.v, l.z), vx: (Math.random() - .5) * 14, vy: 0, g: 160, life: .35, s: 2 });
      if (l.z <= 0) { l.z = 0; l.vz = 0; for (let i = 0; i < 6; i++) splat(C, l.u + (Math.random() - .5) * 9, l.v + (Math.random() - .5) * 7, 1 + Math.random() * 2.4); sfx('hit'); }
    }
    g.save(); g.translate(Math.round(rx(l.u, l.v)), Math.round(ry(l.u, l.v, l.z) - 2)); g.rotate(l.a); g.drawImage(V.limbs[C.lost], -4, -6); g.restore();
  }
  g.save(); g.translate(Math.round(mx), Math.round(my - (m.down ? 4 : 10))); g.rotate(m.down ? m.a : m.a % (Math.PI * 2));
  if (l) g.drawImage(V.bodies[C.lost], -7, -13);
  else { g.drawImage(V.bodies[C.lost], -7, -13); g.drawImage(V.limbs[C.lost], C.lost === 'leg' ? -1 : 2, C.lost === 'leg' ? 1 : -6); }   // пока цел
  g.restore();
}

/* реплика над джипом: облачко встаёт над дорогой, чтобы не закрывать машины впереди */
const FUEL_AT = 2.8, FUEL_FOR = 5.4;
function driverSays() {
  const S = scene, R = S.R, at = R.t - FUEL_AT;
  if (R.stage !== 0 || S.crash || S.finish || at < 0 || at > FUEL_FOR) return;
  const V = RA, line = L().fuel, bw = Math.min(W - 10, V.tall ? 128 : 144), jx = rx(0, ROAD_V(R.y)), head = ry(0, ROAD_V(R.y), 28);
  const h = wrap(line, Math.floor((bw - 8) / 6)).length * 9 + 9, bx = clamp(jx - bw / 2, 5, W - bw - 5);
  const roadTop = V.oy + (bx + bw - V.ox) * (V.Uy / V.Ux) - V.half * (V.Vy - V.Vx * V.Uy / V.Ux);
  const hud = Math.max(2, Math.round(((safe ? safe.t : 0) + 26) / SC - 3.5)) + 24;
  const bottom = Math.round(Math.max(hud + h, Math.min(head - 12, roadTop - 4))), alpha = clamp(Math.min(at / .25, (FUEL_FOR - at) / .5), 0, 1);
  if (head - bottom > 14) { g.globalAlpha = alpha; for (let y = bottom + 11; y < head; y += 4) { const x = Math.round(lerp(clamp(jx, bx + 10, bx + bw - 10) + 1, jx, (y - bottom - 11) / (head - bottom - 11))); g.fillStyle = '#08060a'; g.fillRect(x - 1, y - 1, 4, 4); g.fillStyle = '#e9e1c6'; g.fillRect(x, y, 2, 2); } g.globalAlpha = 1; }
  speechBubble(line, jx, bottom + 14, 1, Math.floor(at * 30), bw, alpha);
}

/* ---------- экран заезда ---------- */
function roadHud(t, dt) {
  const S = scene, st = safe ? safe.t : 0, name = Math.max(2, Math.round((st + 26) / SC - 3.5)), top = name + 11;
  if (!audioBad) {
    const ph = t % 4, label = Math.floor(t / 4) % 2 ? CFG.road.band : CFG.road.title, col = muted ? '#6f6872' : '#d9c9a8', nx = Math.round((W - textW(label, 1) - 9) / 2);
    g.globalAlpha = clamp(Math.min(ph, 4 - ph) / .3, 0, 1) * .55; g.fillStyle = '#05030a'; g.fillRect(nx - 5, name - 3, textW(label, 1) + 19, 13);
    g.globalAlpha = clamp(Math.min(ph, 4 - ph) / .3, 0, 1);
    g.fillStyle = col; g.fillRect(nx, name + 5, 3, 2); g.fillRect(nx + 2, name, 1, 6); g.fillRect(nx + 3, name + 1, 2, 1); g.fillRect(nx + 4, name + 2, 1, 2);
    text(g, label, nx + 9, name, col, 1, 'left'); g.globalAlpha = 1;
  }
  // полоска пути с тремя этапами
  const R = S.R, total = roadTotal(), bw = Math.min(W - 80 / SC - 12, 120), bx = (W - bw) >> 1, bar = name + 13;
  g.fillStyle = '#000'; g.fillRect(bx - 1, bar - 1, bw + 2, 6); g.fillStyle = '#2a1418'; g.fillRect(bx, bar, bw, 4);
  g.fillStyle = ['#8bd13f', '#ffb020', '#e8261a'][R.stage]; g.fillRect(bx, bar, Math.round(bw * clamp(R.t / total, 0, 1)), 4);
  g.fillStyle = '#f4ead0'; for (let s = 1; s < 3; s++) g.fillRect(bx + Math.round(bw * roadStart(s) / total), bar - 2, 1, 8);
  const by = Math.max(Math.round(H * .22), top + 34);
  banner.t += dt;
  if (!S.crash && !S.finish && banner.t < 2.6 && (banner.t > .5 || Math.sin(banner.t * 30) > 0)) {
    text(g, L().stage[banner.i], W / 2, by, '#ff3b22', 3, 'center', '#300');
    const sub = banner.i === 0 ? [L().level, ...L().drive] : [];
    sub.forEach((s, i) => text(g, s, W / 2, by + 28 + i * 11, i ? '#f4ead0' : '#ffb020', 1, 'center'));
    if (banner.i === 0 && !touchUI) text(g, L().driveKeys, W / 2, by + 28 + sub.length * 11 + 4, '#908894', 1, 'center');
  }
}
function frameRoad(dt) {
  tickFire(dt);
  if (!RA || RA.key !== W + 'x' + H) buildRoadArt();
  const S = scene, R = S.R, V = RA;
  S.t += dt; const t = S.t;
  if (!S.crash && !S.finish) {
    const move = movesQ.shift() || 0;
    for (const e of stepRoad(R, move, dt)) {
      if (e.e === 'stage') { banner = { t: 0, i: e.stage }; }
      else if (e.e === 'lane') sfx('screech', { vol: .5 });
      else if (e.e === 'lock') sfx('hit');
      else if (e.e === 'blast') blast(e.row);
      else if (e.e === 'dead') startCrash(e.item, e.row);
      else if (e.e === 'done') { S.finish = { t: 0 }; showPads(); }
    }
    events();
    if (audio && !audioBad && !audio.paused && !audio.ended && (S.seek = (S.seek || 0) - dt) <= 0 && Math.abs(audio.currentTime - R.t) > .7 && audio.seekable.length && audio.seekable.end(audio.seekable.length - 1) > R.t) { S.seek = 3; try { audio.currentTime = R.t; } catch (e) {} }
  }
  const oldD = S.D;
  if (S.finish) { S.finish.t += dt; const slow = clamp(1 - S.finish.t / 2.4, 0, 1); S.D += ROAD.v[2] * slow * dt; S.jeepU += (30 + S.finish.t * 110) * dt; }
  else if (!S.crash) S.D = roadDist(R.t);
  const dD = S.D - oldD;
  for (const p of parts) { p.x -= dD * V.Ux; p.y -= dD * V.Uy; }       // дым и искры остаются на месте в мире

  drawGround(S.D, t);
  drawCracks(S.D);
  roadAmbient(dt); roadSound(dt);
  const seen = [];
  drawFar(S.D, t, dt, seen);

  // дорога: от верхней полосы к нижней, внутри полосы — от дальних к ближним
  const list = [];
  for (const row of R.rows) for (const it of row.items) { const u = itemU(row, it); if (u > -260 && u < 620) list.push({ u, key: it.lane, row, it }); }
  const jy = R.y;
  if (!S.crash) list.push({ u: S.jeepU, key: jy + .01, jeep: true });
  list.sort((a, b) => a.key - b.key || b.u - a.u);
  if (!S.crash) headlights(ROAD_V(jy)); else drawBlood();
  for (const o of list) {
    if (!o.jeep) { drawItem(o.row, o.it, o.u, t, dt, R); continue; }
    const v = ROAD_V(jy), bump = Math.sin(t * 24) > .6 ? 1 : 0;
    put(V.jeep, o.u, v, bump); spinWheels(V.jeep, o.u, v, bump, -t * (S.finish ? 19 : 14));
    if (Math.random() < dt * 14) part({ k: 'smoke', x: rx(o.u - 18, v), y: ry(o.u - 18, v, 5), vy: -4, vx: -12, life: .6, r: 0 });
  }
  drawStrikes(t, dt);
  if (S.crash) drawCrash(t, dt);
  drawShootout(t, dt, seen);
  drawNear(S.D, t, dt);
  drawMarks(t, dt);
  const z = zoneOf(S.D), mix = clamp((S.D - (roadDist(ROAD.len[0]) - 150)) / 300, 0, 1) - clamp((S.D - (roadDist(ROAD.len[0] + ROAD.len[1]) - 150)) / 300, 0, 1);
  if (mix < 1) { g.globalAlpha = (1 - mix) * .9; g.drawImage(V.haze[0], 0, 0); }
  if (mix > 0) { g.globalAlpha = mix * .9; g.drawImage(V.haze[1], 0, 0); }
  g.globalAlpha = 1;
  drawSkyThings(t, dt);
  drawParts(dt);
  drawScreens(t);
  if (!S.crash && !S.finish) drawFog(t, clamp((R.t - (roadTotal() - 7)) / 7, 0, 1) * .42);
  if (z !== 1 && Math.random() < dt * 14) part({ k: 'spark', x: Math.random() * W, y: Math.random() * H, vx: 6, vy: -14 - Math.random() * 20, life: 1 + Math.random() });
  driverSays();
  roadHud(t, dt);

  if (S.crash) {
    const ct = S.crash.t;
    if (ct < .14) { g.globalAlpha = .7 * (1 - ct / .14); g.fillStyle = '#ffe9c0'; g.fillRect(-8, -8, W + 16, H + 16); g.globalAlpha = 1; }
    if (ct > 2.9) {
      const a = clamp((ct - 2.9) / .8, 0, 1);
      g.globalAlpha = a * .5; g.fillStyle = '#000'; g.fillRect(-8, -8, W + 16, H + 16); g.globalAlpha = a;
      const sc = Math.max(1, Math.min(3, Math.floor((W - 8) / Math.max(...L().dead.map(m => textW(m, 1))))));
      L().dead.forEach((s, i) => text(g, s, W / 2 + (hash(Math.floor(ct * 14) + i) > .9 ? 1 : 0), Math.max(H * .17, (safe ? safe.t : 0) / SC + 44) + i * sc * 11, '#d3170f', sc, 'center', '#3a0503'));
      g.globalAlpha = 1;
    }
    if (ct > 5.6) { g.globalAlpha = clamp((ct - 5.6) / .5, 0, 1); g.fillStyle = '#000'; g.fillRect(-8, -8, W + 16, H + 16); g.globalAlpha = 1; }
    if (ct > 6.1 || (S.again && ct > 3.2)) { scene = newRoadScene(0); parts = []; shake = 0; movesQ.length = 0; banner = { t: 0, i: 0 }; showPads(); startMusic(1); }   // уровень с начала, трек тоже
  } else if (S.finish) {
    const ft = S.finish.t;
    drawFog(t, clamp(.42 + ft / 2 * .58, 0, 1));                 // машина уходит в туман
    if (ft > 1.3) { g.globalAlpha = clamp((ft - 1.3) / 1.2, 0, 1); g.fillStyle = '#cbc7d3'; g.fillRect(-8, -8, W + 16, H + 16); g.globalAlpha = 1; }
    if (ft > 2.7) { stopMusic(); toFinale(); }                  // часть 3: машина останавливается у трона
  }
  if (S.fadeIn > 0) { S.fadeIn -= dt * 1.4; g.globalAlpha = clamp(S.fadeIn, 0, 1); g.fillStyle = '#000'; g.fillRect(-8, -8, W + 16, H + 16); g.globalAlpha = 1; }
}

/* ============ ЧАСТЬ 3: ФИНАЛ ============ */
function toFinale() {
  if (!RA || RA.key !== W + 'x' + H) buildRoadArt();
  setState('throne'); scene = { end: true }; parts = []; shake = 0;
}
/* из кошмара — назад к двум кнопкам */
function backToChoice() { toFinale(); stateT = 10.6; scene.asked = true; scene.veil = '#000'; scene.veilAt = stateT; }
const between = (a, b) => a + Math.random() * (b - a);

/* «Продолжить»: зацикленный кошмар */
let fx = null;   // буферы искажений под размер экрана
function nightmareBuffers() {
  if (fx && fx.key === W + 'x' + H) return fx;
  fx = { key: W + 'x' + H, a: mk(W, H), b: mk(W, H), vig: mk(W, H) };
  const x = ctx2(fx.vig), gr = x.createRadialGradient(W / 2, H * .5, Math.min(W, H) * .24, W / 2, H * .5, Math.hypot(W, H) * .56);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(8,0,6,.92)'); x.fillStyle = gr; x.fillRect(0, 0, W, H);
  return fx;
}
/* лёгкое расслоение цветов: красный уезжает в одну сторону, синий с зелёным — в другую */
function chroma(dx) {
  const F = nightmareBuffers();
  for (const [c, tint] of [[F.a, '#ff0000'], [F.b, '#00ffff']]) { const x = ctx2(c); x.globalCompositeOperation = 'source-over'; x.drawImage(cv, 0, 0); x.globalCompositeOperation = 'multiply'; x.fillStyle = tint; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'source-over'; }
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighter'; g.drawImage(F.a, -dx, 0); g.drawImage(F.b, dx, 0); g.restore();
}
const LOOP_SEC = 20;
function startNightmare() {
  setState('nightmare'); parts = []; shake = 0;
  scene = { loop: 1, lt: 0, bombs: [], next: .3, flash: 0, nextFlash: 1, screech: 2.5, chord: 1.5, chunk: 0, ash: Array.from({ length: 90 }, () => [Math.random(), Math.random(), between(6, 26), Math.random() * 6]) };
  sfx('boom'); sfx('crash');
}
function frameNightmare(dt) {
  const S = scene, t = stateT;
  tickFire(dt); S.lt += dt;
  if (S.lt > LOOP_SEC) { S.loop++; S.lt = 0; S.bombs.length = 0; parts = []; sfx('nuke', { len: 1.6, vol: .5 }); }   // и всё сначала
  const rush = S.lt / LOOP_SEC;
  drawCity(t + 60, 1, dt, true);
  g.globalCompositeOperation = 'multiply'; g.globalAlpha = .65; g.fillStyle = '#6a3550'; g.fillRect(-8, -8, W + 16, H + 16); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  // дома крошатся: с крыш сыплются куски
  if ((S.chunk -= dt) <= 0 && roofs.length) {
    S.chunk = between(.12, .3); const r = roofs[Math.random() * roofs.length | 0], x = r.x + between(-r.w / 2, r.w / 2);
    for (let i = 0; i < 3; i++) part({ k: 'spark', c: i ? '#1a1018' : '#5a3a3a', x: x + between(-3, 3), y: r.y + between(0, 6), vx: between(-8, 8), vy: between(0, 25), g: 150, life: between(.6, 1.2), s: 3 });
    if (Math.random() < .25) part({ k: 'smoke', x, y: r.y, vy: -6, vx: 4, life: 2, r: 1 });
  }
  // бомбы со всех сторон
  if ((S.next -= dt) <= 0) {
    S.next = between(.22, .7) * (1.2 - rush * .6);
    S.bombs.push({ x: between(-10, W + 10), y: -14, vx: between(-30, 30), vy: between(60, 150), floor: between(BASE * .55, GY + 6), heavy: Math.random() < .12 });
  }
  for (let i = S.bombs.length - 1; i >= 0; i--) {
    const b = S.bombs[i]; b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 40 * dt;
    if (b.y >= b.floor) {
      S.bombs.splice(i, 1);
      if (b.heavy) { megaBoom(b.x, b.floor); shake = 10; sfx('boom', { pan: b.x / W * 2 - 1 }); sfx('crash', { vol: .8 }); }
      else { boom(b.x, b.floor, 14, 7); shake = Math.max(shake, 3); sfx('boom', { pan: b.x / W * 2 - 1, vol: between(.4, .9), len: between(.4, 1.1) }); }
      continue;
    }
    bombArt = bombArt || [bombSprite(false), bombSprite(true)];
    const art = bombArt[b.heavy ? 1 : 0]; g.save(); g.translate(b.x, b.y); g.rotate(Math.atan2(-b.vx, b.vy)); g.drawImage(art, -art.width / 2, -art.height / 2); g.restore();
  }
  // стрелок мечется из края в край и никуда не выбирается
  drawGunner(W / 2 + Math.sin(S.lt * 1.3) * Math.min(W * .34, 110), GY + 9, t, true, 0);
  drawParts(dt);
  for (const a of S.ash) {                                       // пепел
    a[1] += a[2] * dt / H; if (a[1] > 1) { a[1] = 0; a[0] = Math.random(); }
    g.fillStyle = a[3] > 5 ? '#ff6a1a' : '#8d8690'; g.fillRect((a[0] * W + Math.sin(t + a[3]) * 5) | 0, (a[1] * H) | 0, a[3] > 3 ? 2 : 1, 1);
  }
  if ((S.nextFlash -= dt) <= 0) { S.nextFlash = between(1.4, 2.8); S.flash = 1; }     // вспышки редкие, без стробоскопа
  if (S.flash > 0) { S.flash -= dt * 4; g.globalAlpha = .28 * clamp(S.flash, 0, 1); g.fillStyle = '#ffd9b0'; g.fillRect(-8, -8, W + 16, H + 16); g.globalAlpha = 1; }
  // дрожь воздуха полосами и расслоение цветов
  for (let k = 0; k < 3; k++) { const y = ((t * (23 + k * 17) + k * 90) % (H + 20)) | 0, h = 3 + k * 2; if (y + h < H) g.drawImage(cv, 0, y, W, h, Math.round(Math.sin(t * 9 + k) * (2 + rush * 3)), y, W, h); }
  chroma(1 + Math.round(rush * 1.5 + (shake > 5 ? 1 : 0)));
  g.drawImage(nightmareBuffers().vig, 0, 0);
  const top = Math.round(((safe ? safe.t : 0) + 62) / SC);
  text(g, L().loop(S.loop), W / 2, top, '#ff3b22', W > 150 ? 3 : 2, 'center', '#300');
  if (S.lt > 7 && Math.sin(t * 2.2) > -.3) text(g, L().noWay, W / 2 + (Math.random() > .93 ? 2 : 0), top + 28, '#d9c9a8', 1, 'center');
  text(g, L().pauseHint, W / 2, H - 10 - Math.round((safe ? safe.b : 0) / SC), '#908894', 1, 'center');
  if (S.lt < .35 && S.loop > 1) { g.globalAlpha = 1 - S.lt / .35; g.fillStyle = '#000'; g.fillRect(-8, -8, W + 16, H + 16); g.globalAlpha = 1; }
  if (t < .8) { g.globalAlpha = 1 - t / .8; g.fillStyle = '#000'; g.fillRect(-8, -8, W + 16, H + 16); g.globalAlpha = 1; }
  // звук: нарастающий гул, скрежет металла, тревожные ноты без разрешения
  const d = loopSound('dread'); if (d) d.set(.05 + rush * .1, 38 + rush * 20);
  if ((S.screech -= dt) <= 0) { S.screech = between(2.6, 5.5); const f = between(900, 2100); tone(f, f * between(.28, .5), between(.7, 1.5), .045, { type: 'sawtooth', echo: .23, pan: between(-1, 1) }); tone(f * 1.07, f * .41, .9, .03, { type: 'square', echo: .31 }); }
  if ((S.chord -= dt) <= 0) { S.chord = between(3.5, 6); const f = [196, 207.65, 233, 185][Math.random() * 4 | 0]; tone(f, f * .985, 2.6, .05, { attack: .9, type: 'triangle', echo: .4 }); tone(f * 1.0595, f * 1.04, 2.6, .045, { attack: 1.1, type: 'triangle', echo: .37 }); }
}

/* ---------- титры рассвета: информация 10 секунд, обращение автора 10 секунд, в конце табличка с Instagram ---------- */
const CREDITS_AT = 7, PAGE_IN = .8, PAGE_HOLD = 10, PAGE_OUT = .6;
function creditPages(bottom) {
  const wide = W > H, cx = Math.round(wide ? W * .58 : W / 2), edge = Math.ceil(((safe ? safe.r : 0) + 54) / SC);   // справа — крестик и пауза
  const room = wide ? 2 * (W - edge - cx) - 8 : W - 8;
  const top = Math.round(((safe ? safe.t : 0) + (wide ? 12 : 96)) / SC), max = bottom - top;
  const chars = Math.max(16, Math.floor(room / 6));
  const rows = (s, col, sc = 1) => wrap(s, Math.floor(chars / sc)).map(l => ({ s: l, col, sc, h: sc > 1 ? 18 : 10 }));
  const gap = { h: 4 };
  const paginate = blocks => {
    const pages = [[]]; let used = 0;
    for (const b of blocks) {
      const h = b.reduce((n, r) => n + r.h, 0), page = pages[pages.length - 1];
      if (page.length && used + 4 + h > max) { pages.push([...b]); used = h; }
      else { if (page.length) { page.push(gap); used += 4; } page.push(...b); used += h; }
    }
    return pages;
  };
  const C = L().credits, head = '#ffd58a', body = '#fff8ec';
  const pair = ([a, b]) => textW(a + ': ' + b, 1) <= room ? rows(a + ': ' + b, body) : [...rows(a, head), ...rows(b, body)];
  const smile = rows(C.last, '#ffe9b8'); smile[smile.length - 1].face = true;
  if (textW(smile[smile.length - 1].s, 1) + 16 > room) { smile[smile.length - 1].face = false; smile.push({ s: '', col: body, sc: 1, h: 13, face: true }); }
  return { cx, top, info: paginate([
    rows('PRAH TO ALL', '#ffe9b8', 2),
    C.who.flatMap(pair),
    [...rows(C.music[0], head), ...rows(C.music[1], body), ...rows(C.music[2], body)],
    pair(C.voice),
    [...rows(C.ai[0], head), ...rows(C.ai[1], body)],
    smile]), note: paginate(L().note.map((s, i) => rows(s, i === L().note.length - 1 ? '#ffd58a' : body, 1))) };
}
/* плачущий смайлик 13×13 */
function cryingFace(x, y) {
  const P = Pen(g, x, y);
  DISC.ell(x + 6.5, y + 6.5, 7, 7, '#3a2008'); DISC.ell(x + 6.5, y + 6.5, 6, 6, '#ffd23a');
  P.R(2, 4, 3, 1, '#3a2008'); P.R(8, 4, 3, 1, '#3a2008');                                   // зажмуренные глаза
  P.R(2, 5, 2, 6, '#4fb8ff'); P.R(9, 5, 2, 6, '#4fb8ff'); P.R(2, 11, 2, 2, '#bfe8ff'); P.R(9, 11, 2, 2, '#bfe8ff');   // слёзы
  P.R(5, 8, 3, 1, '#3a2008'); P.R(4, 9, 1, 1, '#3a2008'); P.R(8, 9, 1, 1, '#3a2008');       // грустный рот
}
function drawCredits(t, bottom) {
  if (t < CREDITS_AT) return;
  const c = creditPages(bottom), step = PAGE_IN + PAGE_HOLD + PAGE_OUT, pages = [...c.info, ...c.note];
  const at = t - CREDITS_AT, n = Math.floor(at / step);
  if (n >= pages.length) { authorPlate(c, bottom, clamp((at - pages.length * step) / 1.2, 0, 1)); return; }
  const page = pages[n], u = at - n * step, alpha = clamp(Math.min(u / PAGE_IN, (step - u) / PAGE_OUT), 0, 1);
  const height = page.reduce((s, r) => s + r.h, 0), wmax = Math.max(...page.map(r => r.s ? textW(r.s, r.sc) + (r.face ? 16 : 0) : 14));
  const y0 = Math.round(Math.max(c.top, c.top + (bottom - c.top - height) * .3));
  g.globalAlpha = .56 * alpha; g.fillStyle = '#140a16'; g.fillRect(Math.round(c.cx - wmax / 2) - 4, y0 - 5, wmax + 8, height + 8);
  g.globalAlpha = alpha;
  let y = y0;
  for (const r of page) {
    if (r.s !== undefined) {
      const w = r.s ? textW(r.s, r.sc) : -3, x = Math.round(c.cx - (w + (r.face ? 16 : 0)) / 2);
      if (r.s) text(g, r.s, x, y, r.col, r.sc, 'left', '#2a1424');
      if (r.face) cryingFace(x + w + 3, y - (r.s ? 3 : 1));
    }
    y += r.h;
  }
  g.globalAlpha = 1;
}

/* финал: табличка со ссылкой на Instagram автора */
const AUTHOR = '@0LD.GASMASK';
function authorPlate(c, bottom, alpha) {
  const L_ = L(), btnH = Math.ceil(48 / SC), title = wrap(L_.author, Math.max(12, Math.floor((W - 16) / 6)));
  const big = textW(AUTHOR, 2) + 16 <= W ? 2 : 1;
  const pw = Math.min(W - 6, Math.max(textW(AUTHOR, big) + 16, ...title.map(s => textW(s, 1) + 16), Math.ceil(230 / SC)));
  const ph = 9 + title.length * 10 + 4 + big * 7 + 9 + btnH + 7;
  const x = Math.round(c.cx - pw / 2), y0 = Math.round(Math.max(c.top, c.top + (bottom - c.top - ph) * .4));
  g.globalAlpha = .9 * alpha; g.fillStyle = '#140a16'; g.fillRect(x, y0, pw, ph);
  g.globalAlpha = alpha;
  g.fillStyle = '#c24c62'; g.fillRect(x, y0, pw, 1); g.fillRect(x, y0 + ph - 1, pw, 1); g.fillRect(x, y0, 1, ph); g.fillRect(x + pw - 1, y0, 1, ph);
  g.fillStyle = '#ffd58a'; for (const [dx, dy] of [[2, 2], [pw - 4, 2], [2, ph - 4], [pw - 4, ph - 4]]) g.fillRect(x + dx, y0 + dy, 2, 2);   // заклёпки
  let y = y0 + 8;
  for (const s of title) { text(g, s, c.cx, y, '#fff8ec', 1, 'center', '#2a1424'); y += 10; }
  y += 4; text(g, AUTHOR, c.cx, y, '#ffd58a', big, 'center', '#2a1424'); y += big * 7 + 9;
  g.globalAlpha = 1;
  scene.final = true;
  if (alpha > .5) {                                             // настоящая кнопка-ссылка внутри таблички
    ui.copy.hidden = true; ui.go.hidden = ui.prize.hidden = false; ui.go.textContent = L_.insta;
    Object.assign(ui.prize.style, { left: (x + 6) * SC + 'px', top: y * SC + 'px', width: (pw - 12) * SC + 'px' });
  }
}

/* «Отказаться»: мирный рассвет на смотровой площадке */
function startDawn() {
  setState('dawn'); parts = []; shake = 0;
  scene = { chirp: 3, chord: false, motes: Array.from({ length: 46 }, () => [Math.random(), Math.random(), between(2, 8), Math.random() * 6]) };
}
const mix = (a, b, k) => { const p = [1, 3, 5].map(i => Math.round(lerp(parseInt(a.substr(i, 2), 16), parseInt(b.substr(i, 2), 16), k))); return '#' + p.map(v => v.toString(16).padStart(2, '0')).join(''); };
function frameDawn(dt) {
  const S = scene, t = stateT, u = smooth(clamp(t / 9, 0, 1)), hz = Math.round(H * .6), Q = Pen(g);
  const night = ['#07060f', '#120f24', '#241a36', '#3a2440', '#4a2a3c'], day = ['#5a74a8', '#8d93bd', '#d2a7ac', '#f4b98a', '#ffdca0'];
  for (let y = 0, step = 3; y < hz + 6; y += step) { const f = clamp(y / hz, 0, .999) * 4, i = f | 0; g.fillStyle = mix(mix(night[i], night[i + 1], f - i), mix(day[i], day[i + 1], f - i), u); g.fillRect(-8, y - (y ? 0 : 8), W + 16, step + (y ? 0 : 8)); }
  const sx = W * .62, sy = hz + 22 - u * (H * .17 + 22), sr = clamp(Math.min(W, H) * .085, 10, 26);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 9; i++) {                                  // мягкие лучи
    const a = -3.14 + i * .39 + Math.sin(t * .11 + i) * .05, R = Math.hypot(W, H);
    g.globalAlpha = .045 * u * (.7 + .3 * Math.sin(t * .5 + i * 2)); g.fillStyle = '#ffd890'; g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + Math.cos(a - .07) * R, sy + Math.sin(a - .07) * R); g.lineTo(sx + Math.cos(a + .07) * R, sy + Math.sin(a + .07) * R); g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  for (const [k, a] of [[2.6, .16], [1.7, .3], [1.25, .55]]) { g.globalAlpha = a * u; DISC.ell(sx, sy, sr * k, sr * k, '#ffd27a'); }
  g.globalAlpha = 1; DISC.ell(sx, sy, sr, sr, mix('#8a3a30', '#fff2c8', u));
  for (let i = 0; i < 6; i++) {                                  // облака
    const x = ((hash(i + 40) * (W + 120) + t * (1.2 + hash(i) * 2)) % (W + 120)) - 60, y = H * (.1 + hash(i + 8) * .3), s = .7 + hash(i + 2);
    g.globalAlpha = .55; for (const [dx, dy, rx0, ry0] of [[0, 0, 18, 4], [12, -2, 11, 4], [-13, 1, 12, 3], [4, 3, 24, 3]]) DISC.ell(x + dx * s, y + dy * s, rx0 * s, ry0 * s, mix('#1c1430', '#ffd9c4', u)); g.globalAlpha = 1;
  }
  // дали: холмы и далёкий город, дым над ним редеет
  const ridge = (base, amp, f, seed, col) => { g.fillStyle = col; for (let x = -8; x < W + 8; x += 2) { const y = base + Math.sin(x * f + seed) * amp + Math.sin(x * f * 2.7 + seed * 3) * amp * .4; g.fillRect(x, y | 0, 2, H - y + 8); } };
  ridge(hz - 4, 7, .035, 1, mix('#1a1228', '#9a7a9c', u));
  for (let i = 0; i < Math.ceil(W / 11); i++) { const h = 6 + hash(i * 3) * 20, x = i * 11; g.fillStyle = mix('#130d1e', '#765a80', u); g.fillRect(x, hz + 4 - h, 8, h + 8); if (hash(i * 7) > .55) { g.fillStyle = mix('#ffb030', '#f0c8a0', u); g.fillRect(x + 2, hz + 7 - h, 2, 2); } }
  for (const fxr of [.18, .47, .83]) { const a = clamp(1 - t / 8, .12, 1); for (let k = 0; k < 7; k++) { g.globalAlpha = a * .35 * (1 - k / 7); DISC.ell(W * fxr + k * 4 + Math.sin(t * .4 + k) * 2, hz - 14 - k * 7, 4 + k * 1.6, 3 + k, '#4a3c50'); } }
  g.globalAlpha = 1;
  ridge(hz + 9, 6, .05, 4, mix('#100b18', '#5c4a66', u));
  ridge(hz + 24, 9, .028, 9, mix('#0a0710', '#37303f', u));
  // смотровая площадка: настил, перила, скамья
  const deck = Math.round(Math.min(H * .8, H - 52)), wood = mix('#140e10', '#4a3430', u), lite = mix('#2a1c1a', '#c88c5a', u), dark = mix('#08060a', '#22161a', u);
  g.fillStyle = dark; g.fillRect(-8, deck, W + 16, H - deck + 8);
  for (let y = deck + 3; y < H; y += 6) { g.fillStyle = wood; g.fillRect(-8, y, W + 16, 4); g.fillStyle = dark; for (let x = (y * 7) % 31; x < W; x += 31) g.fillRect(x, y, 1, 4); }
  g.fillStyle = wood; for (let x = 6; x < W; x += 24) g.fillRect(x, deck - 17, 3, 19);
  g.fillStyle = lite; g.fillRect(-8, deck - 19, W + 16, 1); g.fillStyle = wood; g.fillRect(-8, deck - 18, W + 16, 3); g.fillRect(-8, deck - 9, W + 16, 2);
  // водитель сидит спиной к нам и смотрит на солнце; противогаз снят, базука осталась в машине
  const mx = Math.round(W > H ? clamp(W * .12, 26, 70) : W * .5), my = deck + 12, body = mix('#0c0a10', '#2a2026', u), rim = mix('#2a2030', '#ffb870', u);
  Q.R(mx - 17, my - 8, 34, 3, lite); Q.R(mx - 15, my - 5, 3, 9, dark); Q.R(mx + 12, my - 5, 3, 9, dark);
  Q.poly([[mx - 10, my - 8], [mx - 9, my - 23], [mx - 5, my - 27], [mx + 5, my - 27], [mx + 9, my - 23], [mx + 10, my - 8]], body);
  const breath = Math.sin(t * 1.4) > .3 ? 1 : 0;
  DISC.ell(mx, my - 32 - breath, 5, 5.5, body); Q.R(mx - 2, my - 28 - breath, 4, 2, body);
  Q.line(mx - 8, my - 23, mx - 13, my - 9, body, 3); Q.line(mx + 8, my - 23, mx + 13, my - 9, body, 3);
  g.fillStyle = rim; g.fillRect(mx + 5, my - 34 - breath, 1, 4); g.fillRect(mx + 3, my - 37 - breath, 3, 1); g.fillRect(mx + 9, my - 23, 1, 12); g.fillRect(mx + 6, my - 27, 3, 1);
  DISC.ell(mx + 25, my - 2, 4, 4.5, '#2c3028'); Q.R(mx + 22, my - 4, 2, 2, '#9adcc0'); Q.R(mx + 26, my - 4, 2, 2, '#9adcc0'); DISC.ell(mx + 25, my + 2, 2, 2, '#15171a');
  for (let i = 0; i < 4; i++) {                                  // птицы
    if (t < 3 + i) break;
    const x = ((t - 3 - i) * (9 + i * 2) + i * 23) % (W + 40) - 20, y = H * (.2 + i * .045) + Math.sin(t + i) * 4, w = Math.sin(t * 6 + i * 2) > 0 ? 2 : -1;
    g.fillStyle = '#2a1c2e'; g.fillRect(x | 0, y | 0, 1, 1); g.fillRect(x - 2 | 0, y - w | 0, 2, 1); g.fillRect(x + 1 | 0, y - w | 0, 2, 1);
  }
  for (const m of S.motes) {                                     // пылинки и роса в лучах
    m[1] -= m[2] * dt / H; if (m[1] < 0) { m[1] = 1; m[0] = Math.random(); }
    g.globalAlpha = u * (.35 + .35 * Math.sin(t * 2 + m[3])); g.fillStyle = '#fff0c8'; g.fillRect((m[0] * W + Math.sin(t * .5 + m[3]) * 6) | 0, (m[1] * H) | 0, 1, 1);
  }
  g.globalAlpha = 1;
  if (t < 6) {                                                   // остатки дыма и темноты уплывают
    for (let i = 0; i < 18; i++) { const side = i & 1 ? 1 : -1; g.globalAlpha = .5 * clamp(1 - t / 6, 0, 1); DISC.ell(hash(i + 60) * W + side * t * t * 5, hash(i + 70) * H, 30 + hash(i) * 30, 16 + hash(i + 5) * 16, '#241c2c'); }
    g.globalAlpha = 1;
  }
  drawCredits(t, W > H ? H - Math.ceil(68 / SC) : deck + 12 - 40);      // не закрывая человека и кнопку
  if (t > 6 && ui.home.hidden) { ui.home.textContent = L().menu; ui.home.hidden = false; }
  if (t < 1.6) { g.globalAlpha = 1 - t / 1.6; g.fillStyle = '#f3dcc0'; g.fillRect(-8, -8, W + 16, H + 16); g.globalAlpha = 1; }
  // звук: сначала тишина, потом ветер, птицы и светлый аккорд
  if (t > 1.8) { const wind = loopSound('wind'); if (wind) wind.set(.16 * clamp((t - 1.8) / 3, 0, 1)); }
  if (t > 3 && (S.chirp -= dt) <= 0) {
    S.chirp = between(1.4, 3.6); const f = between(2300, 3300), pan = between(-.8, .8);
    for (let i = 0, n = 2 + Math.random() * 3 | 0; i < n; i++) tone(f, f * between(1.15, 1.45), .09, .022, { at: i * .14, attack: .015, pan });
  }
  if (t > 5.5 && !S.chord) { S.chord = true; [130.81, 261.63, 329.63, 392, 587.33].forEach((f, i) => tone(f, f, 10, i ? .045 : .07, { at: i * .22, attack: 2.2, type: i > 2 ? 'sine' : 'triangle' })); }
}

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
  else if (state === 'road') frameRoad(dt);
  else if (state === 'nightmare') frameNightmare(dt);
  else if (state === 'dawn') frameDawn(dt);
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
/* заезд: одно нажатие — одна полоса */
for (const [btn, d] of [[ui.ll, -1], [ui.lr, 1]]) {
  btn.addEventListener('pointerdown', e => { e.preventDefault(); if (state === 'road' && !paused) { movesQ.push(d); btn.classList.add('on'); } });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => btn.addEventListener(n, () => btn.classList.remove('on')));
  btn.addEventListener('contextmenu', e => e.preventDefault());
}
const LANE_KEYS = { ArrowLeft: -1, KeyA: -1, ArrowUp: -1, KeyW: -1, ArrowRight: 1, KeyD: 1, ArrowDown: 1, KeyS: 1 };   // влево — верхняя полоса, вправо — нижняя
addEventListener('keydown', e => {
  if (!dlg.open || state !== 'road' || !LANE_KEYS[e.code] || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault(); setTouch(false); if (!e.repeat && !paused) movesQ.push(LANE_KEYS[e.code]);
});
addEventListener('keydown', e => {
  if (!dlg.open || state !== 'game') return; const k = KEYS[e.code]; if (!k || e.ctrlKey || e.metaKey || e.altKey) return; e.preventDefault(); setTouch(false);
  if (k === 'fireHeld' && !e.repeat) input.fireDown = true; input[k] = true;
});
addEventListener('keyup', e => { const k = KEYS[e.code]; if (k && dlg.open) { input[k] = false; if (state === 'game') e.preventDefault(); } });

/* после аварии можно не ждать: тап или пробел — уровень заново */
const retry = () => { if (state === 'road' && !paused && scene.crash && scene.crash.t > 3.2) scene.again = true; };
dlg.addEventListener('pointerdown', e => { if (!e.target.closest('button,.pausebox')) retry(); });
addEventListener('keydown', e => { if (dlg.open && !e.repeat && (e.code === 'Space' || e.code === 'Enter')) retry(); });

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
dlg.addEventListener('contextmenu', e => { if (state === 'game' || state === 'road') e.preventDefault(); });
/* айфон: никакой лупы, выделения и зума щипком поверх игры */
dlg.addEventListener('touchstart', e => { if ((state === 'game' || state === 'road') && e.cancelable && (e.target === cv || e.target.closest('.pad,.fire'))) e.preventDefault(); }, { passive: false });
dlg.addEventListener('gesturestart', e => e.preventDefault());

/* ---------- пауза и громкость ---------- */
const PAUSABLE = { game: 1, road: 1, throne: 1, nightmare: 1, dawn: 1 };
let userPaused = false;
function drawVolume() { const n = Math.round(vol * 10); ui.pvol.textContent = '■'.repeat(n) + '□'.repeat(10 - n); }
function openPause() {
  if (!dlg.open || userPaused || !PAUSABLE[state] || dlg.classList.contains('burning')) return;
  userPaused = paused = true; input.left = input.right = input.fireHeld = mouseFire = false;
  if (audio) audio.pause(); if (actx) actx.suspend(); if (window.speechSynthesis) speechSynthesis.pause();
  ui.ptitle.textContent = L().pause; ui.presume.textContent = L().resume; ui.pvlabel.textContent = L().volume; ui.pmenu.textContent = L().menu;
  ui.pback.textContent = L().back; ui.pback.hidden = state !== 'nightmare'; drawVolume(); ui.pausebox.hidden = false; ui.presume.focus();
}
function closePause(resume = true) {
  if (!userPaused) return;
  userPaused = paused = false; last = 0; ui.pausebox.hidden = true;
  if (actx) actx.resume(); if (window.speechSynthesis) speechSynthesis.resume();
  if (resume && (state === 'game' || (state === 'road' && !scene.finish)) && audio && !audioBad) audio.play().catch(() => {});
}
ui.pause.onclick = () => openPause();
ui.presume.onclick = () => closePause();
ui.pmenu.onclick = () => { closePause(false); leave(); };
ui.pback.onclick = () => { closePause(false); backToChoice(); };
for (const [b, d] of [[ui.pminus, -.1], [ui.pplus, .1]]) b.onclick = () => {
  vol = clamp(Math.round((vol + d) * 10) / 10, 0, 1); try { localStorage.setItem('prah_vol', String(vol)); } catch (e) {}
  if (muted && vol > 0) { muted = false; try { localStorage.setItem('prah_mute', '0'); } catch (e) {} applyMute(); }
  applyVolume(); drawVolume();
};
addEventListener('keydown', e => { if (!dlg.open || e.code !== 'KeyP' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return; e.preventDefault(); if (userPaused) closePause(); else openPause(); });

document.addEventListener('visibilitychange', () => {
  if (!dlg.open) return;
  if (state === 'dawn' && scene.final && !userPaused) { if (actx) { if (document.hidden) actx.suspend(); else actx.resume(); } last = 0; return; }   // ушли в Instagram и вернулись — без паузы
  if (document.hidden && PAUSABLE[state]) { openPause(); return; }
  if (userPaused) return;
  if (document.hidden) { paused = true; if (audio) audio.pause(); input.left = input.right = input.fireHeld = false; }
  else if (paused) {
    text(g, L().paused, W / 2, H * .4, '#f4ead0', textW(L().paused, 2) < W - 8 ? 2 : 1, 'center');
    const go = () => { paused = false; last = 0; if ((state === 'game' || state === 'road') && audio && !audioBad) audio.play().catch(() => {}); removeEventListener('pointerdown', go, true); removeEventListener('keydown', go, true); };
    addEventListener('pointerdown', go, true); addEventListener('keydown', go, true);
  }
});

ui.x.onclick = () => { if (state === 'road' || state === 'nightmare' || state === 'dawn' || (state === 'throne' && scene.end)) leave(); else close(); };   // из заезда — на самый верх главной
ui.lang.querySelectorAll('button').forEach(b => { b.onclick = () => pickLang(b.dataset.l); });
ui.copy.onclick = copyLink;
applyLang();
if (ui.snd) ui.snd.onclick = () => { muted = !muted; try { localStorage.setItem('prah_mute', muted ? '1' : '0'); } catch (e) {} applyMute(); };
applyMute();
ui.skip.onclick = () => { if (state === 'intro' && !scene.pick) { stateT = T_FIRE; ui.skip.hidden = true; } };
ui.yes.onclick = () => answer('yes');
ui.no.onclick = () => answer('no');
for (const k of ['yes', 'no']) for (const ev of ['pointerenter', 'focus']) ui[k].addEventListener(ev, () => { if (state === 'throne') scene.sel = k; });
addEventListener('keydown', e => {
  if (!dlg.open || state !== 'throne' || paused || !scene.yn || scene.answer || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = ['ArrowLeft', 'KeyA', 'ArrowUp', 'KeyW'].includes(e.code) ? 'yes' : ['ArrowRight', 'KeyD', 'ArrowDown', 'KeyS'].includes(e.code) ? 'no' : null;
  if (k) { e.preventDefault(); scene.sel = k; }
  else if ((e.code === 'Enter' || e.code === 'Space') && scene.sel && !(e.target.closest && e.target.closest('button:not(.ans)'))) { e.preventDefault(); if (!e.repeat) answer(scene.sel); }
});
ui.home.onclick = () => leave();
opener.onclick = () => open();
})();
