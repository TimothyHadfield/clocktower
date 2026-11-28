// Fit pass (2026-11-27): crowded 15-seat circles with 14-letter names must stay readable.
// Builds a late-game Play state (vote open, 5 dead, odds badges), a Town notebook and a Grimoire with
// reminders, opens each in WebKit at phone / sideways / laptop sizes and measures every seat's name.
// Needs Playwright (from ~/.claude/tools). Run: node tests/fit-ui.mjs
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pw;
try { pw = createRequire(path.join(os.homedir(), '.claude/tools/package.json'))('playwright'); } catch (e) { console.log('SKIP: playwright not found'); process.exit(0); }
const E = require(path.join(ROOT, 'js/engine.js'));
const B = require(path.join(ROOT, 'js/bots.js'));

const N = 15;
const LONG = ['Bartholomew Jr', 'Alexandria V.', 'Christopherson', 'Maximiliana R', 'Gwendolyn Rose', 'Evangeline M.', 'Montgomery IV', 'Jacqueline Ann', 'Sebastian Ward', 'Persephone Lee', 'Fitzgerald Oak', 'Wilhelmina Ivy', 'Constantine Ox', 'Anastasia Grey', 'Theodora Blake'];
function lateDay() {
  for (let seed = 100; seed < 500; seed++) {
    const me = seed % N, names = LONG.map((x, i) => (i === me ? 'You' : x));
    let s = E.createGame({ n: N, names, kinds: names.map((x, i) => (i === me ? 'you' : 'bot')), seed });
    const mem = {}, ctx = { humans: new Set(), mem, rng: B.mkRng(seed), level: 'hard', oddsFor: () => null };
    for (let k = 0; !s.winner && k < 8000; k++) {
      const dead = s.alive.filter(a => !a).length;
      if (s.stage === 'day' && s.t >= 6 && dead >= 4 && s.alive[me] && s.day.vote && s.day.vote.by !== me && s.day.vote.on !== me && s.day.vote.votes[me] === undefined) return { g: s, me, mem };
      const st = B.step(s, ctx); if (!st.acted) break; s = st.state;
    }
  }
  throw new Error('no late-game state');
}
const d = lateDay();
const play = { g: d.g, me: d.me, level: 'hard', levels: Array(N).fill('hard'), mem: d.mem, sel: [], mode: null, hist: [], fxId: 1, undo: [], helped: false, timer: 0, daily: null, tutorial: false, recorded: false, moved: true };
const nb = { n: N, names: LONG.slice(), claims: ['chef', 'empath', null, 'monk', 'slayer', null, 'mayor', 'virgin', null, 'soldier', 'ravenkeeper', null, 'librarian', 'investigator', null], sure: Array(N).fill(null), me: 0, meMayBeDrunk: true, t: 6, deaths: [], noms: [], infos: [], notes: Array(N).fill(''), nextId: 1 };
const TB15 = ['imp', 'poisoner', 'spy', 'baron', 'drunk', 'saint', 'recluse', 'butler', 'washerwoman', 'librarian', 'investigator', 'chef', 'empath', 'fortuneteller', 'monk'];
const rems = { 1: ['Poisoner: Poisoned'], 6: ['Washerwoman: Townsfolk', 'Investigator: Minion'], 13: ['Monk: Safe'] };
const st = { n: N, script: 'tb', chosen: TB15.slice(), gf: -1, bluffs: ['virgin', 'slayer', 'mayor'], view: 'grim', first: false, names: LONG.slice(),
  seats: TB15.map((id, i) => ({ role: id, thinks: id === 'drunk' ? 'undertaker' : null, dead: [2, 5, 10].includes(i), ghost: true, rem: rems[i] || [] })) };
const base = { v: 1, townView: 'circle', practice: null, playSetup: { n: 15, level: 'hard', speed: 'slow' }, rolesScript: 'tb', rolesQ: '', nb, st };
const SCREENS = { play: Object.assign({}, base, { tab: 'play', play }), town: Object.assign({}, base, { tab: 'town', play: null }), grim: Object.assign({}, base, { tab: 'st', play: null }) };
// [name, w, h, share of each name that must show]: a laptop shows every name whole; a phone shows at least
// 70% of it (two lines near the top/bottom, one wider line down the sides). 320 px and phone sideways keep
// one line per name (two would run into the next seat): only no scroll / no errors / >= 10 px there.
const SIZES = [['phone', 393, 659, 0.7], ['small', 320, 568, 0], ['sideways', 659, 393, 0], ['laptop', 1280, 800, 1], ['wide', 1440, 900, 1]];

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(path.join(ROOT, p), (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(b); });
});
await new Promise(res => srv.listen(0, '127.0.0.1', res));
const url = 'http://127.0.0.1:' + srv.address().port + '/';
const browser = await pw.webkit.launch();
let passes = 0, fails = 0;
const fail = m => { fails++; console.log('FAIL ' + m); };
for (const [scr, state] of Object.entries(SCREENS)) {
  for (const [zn, w, h, need] of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 900 });
    await ctx.addInitScript(s => { if (!sessionStorage.getItem('fit')) { localStorage.setItem('clocktower:v1', s); sessionStorage.setItem('fit', '1'); } }, JSON.stringify(state));
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForSelector('.ring .tok .nm');
    await page.waitForTimeout(600);
    const m = await page.evaluate(() => {
      const cv = document.createElement('canvas').getContext('2d');
      const names = [...document.querySelectorAll('.ring .tok .nm')].filter(e => e.offsetParent !== null).map(e => {
        const cs = getComputedStyle(e); cv.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
        const full = cv.measureText(e.textContent).width;
        const clipped = e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1;
        const lines = Math.max(1, Math.round(e.clientHeight / (parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2)));
        return { t: e.textContent, f: parseFloat(cs.fontSize), share: clipped ? Math.min(1, (e.clientWidth * lines) / full) : 1 };
      });
      return { names, sx: document.documentElement.scrollWidth - innerWidth, sy: document.documentElement.scrollHeight - innerHeight };
    });
    const tag = scr + '@' + zn + ' ';
    if (m.names.length !== N) fail(tag + 'expected ' + N + ' names, saw ' + m.names.length); else passes++;
    if (m.sx > 0 || m.sy > 0) fail(tag + 'page scrolls ' + m.sx + 'x' + m.sy); else passes++;
    if (errs.length) fail(tag + 'console: ' + errs[0]); else passes++;
    const small = m.names.filter(x => x.f < 10);
    if (small.length) fail(tag + small.length + ' names under 10 px'); else passes++;
    const cut = m.names.filter(x => x.share < need - 1e-6);
    if (cut.length) fail(tag + cut.length + ' names show under ' + need * 100 + '%: ' + cut.slice(0, 4).map(x => x.t + ' ' + Math.round(x.share * 100) + '%').join(', ')); else passes++;
    await ctx.close();
  }
}
await browser.close(); srv.close();
console.log(passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
