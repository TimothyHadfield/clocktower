// The "New to Clocktower?" card must be gone once an online room opens (2027-01-01: it stayed over the lobby and covered
// "Start game"). A stand-in online library answers, so no real room is made. Needs Playwright (from ~/.claude/tools).
// Run: node tests/offer-ui.mjs
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pw;
try { pw = createRequire(path.join(os.homedir(), '.claude/tools/package.json'))('playwright'); } catch (e) { console.log('SKIP: playwright not found'); process.exit(0); }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(path.join(ROOT, p), (e, b) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(b); });
});
await new Promise(res => srv.listen(0, '127.0.0.1', res));
const url = 'http://127.0.0.1:' + srv.address().port + '/';
const browser = await pw.webkit.launch();
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
for (const [zn, width, height] of [['phone', 393, 659], ['laptop', 1440, 900]]) {
  for (const how of ['create', 'join']) {
    const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: width < 900, serviceWorkers: 'block' });
    await ctx.route(u => !u.href.startsWith(url), r => r.abort());
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', e => errs.push(String(e)));
    await page.goto(url, { waitUntil: 'load' });
    await page.evaluate(() => {
      const room = () => {
        const on = {}, seats = n => Array.from({ length: n }, (_, i) => ({ kind: i ? 'empty' : 'human', name: 'Ann', online: true, isHost: !i }));
        const open = (isHost, n) => { on.change({ status: 'lobby', code: '42', isHost, mySeat: 0, seats: seats(n) }); return { ok: true }; };
        return { on(k, f) { on[k] = f; }, async createRoom(o) { return open(true, o.seats.length); }, async joinRoom() { return open(false, 7); }, async resume() { return false; }, leave() {} };
      };
      window.CTOnlineLib = { createOnline: room, findPlayers() {} };
      window.__ct.H.tab({ tab: 'play' });
    });
    await page.waitForSelector('.coach-offer', { timeout: 8000 }).catch(() => {});
    ok(await page.locator('.coach-offer').count() === 1, `${zn}, ${how}: the card shows on the Play screen`);
    await page.evaluate(h => { if (h === 'join') document.querySelector('#onCode').value = '42'; window.__ct.H['on-' + h](); }, how);
    await page.waitForSelector('[data-act="on-leave"]');
    await page.waitForTimeout(900);
    ok(await page.locator('.coach-offer').count() === 0, `${zn}, ${how}: the card is gone in the lobby`);
    if (how === 'create') {
      const free = await page.evaluate(() => {
        const b = document.querySelector('[data-act="on-start"]'); if (!b) return false; b.scrollIntoView({ block: 'center' });
        const r = b.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && b.contains(t);
      });
      ok(free, `${zn}: Start game can be tapped`);
    }
    ok(!errs.length, `${zn}, ${how}: no page errors ${errs.join(' | ')}`);
    await ctx.close();
  }
}
await browser.close(); srv.close();
console.log(fails ? fails + ' failed' : 'offer: all passed');
process.exit(fails ? 1 : 0);
