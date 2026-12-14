// Challenge games + game log, headless: node tests/challenge-ui.mjs <url> [shotDir]
import { check } from '../../_profile/tools/challenge-check.mjs';
const play = (p) => p.evaluate(() => window.__ct.state().play);
// does whatever the game is waiting for me to do; true = I acted
const act = (p) => p.evaluate(() => {
  const { src, H } = window.__ct, S = src(); if (!S || S.v.winner) return false;
  const v = S.v, me = S.me;
  if (v.pending) {
    const c = [...Array(v.n).keys()].filter((i) => v.alive[i] && i !== me); S.ui.sel = c.slice(0, v.pending.picks); H['play-choose'](); return true;
  }
  if (v.stage !== 'day') return false;
  if (v.day.vote) { if (v.day.vote.votes[me] === undefined && (v.alive[me] || v.ghost[me])) { H['play-vote']({ yes: v.day.vote.on === me ? '0' : '1' }); return true; } return false; }
  H['play-end'](); return true;
});
await check({
  game: 'clocktower', url: process.argv[2], out: process.argv[3], localOnly: true,
  init: () => { try { for (const k of ['coach-offer:clocktower-first', 'coach:clocktower-first']) localStorage.setItem(k, '1'); if (!localStorage.getItem('clocktower:v1')) localStorage.setItem('clocktower:v1', JSON.stringify({ v: 1, tab: 'play', nb: null })); } catch (e) {} },
  ready: async (p) => { await p.waitForFunction(() => window.__ct); await p.addStyleTag({ content: '.coach-layer,.coach-offer{display:none!important}' }); await p.evaluate(() => { const s = window.__ct.state(); Object.assign(s.playSetup, { n: 6, level: 'easy', speed: 'fast' }); if (s.tab !== 'play') window.__ct.H.tab({ tab: 'play' }); }); },
  start: async (p) => { await p.click('[data-act="play-start"]'); await p.waitForSelector('#pCard .rolecard'); },
  off: async (p) => {
    for (let i = 0; i < 80 && !(await act(p)); i++) await p.waitForTimeout(150);
    await p.waitForTimeout(1500);
    return p.evaluate(() => document.querySelector('#undoBtn').hidden && !/Demon\?/.test(document.querySelector('#pRing').textContent) && !/%/.test(document.querySelector('#pRing').textContent));
  },
  move: async (p) => { for (let i = 0; i < 80; i++) { if (await act(p)) return; await p.waitForTimeout(150); } }, resume: async () => {},
  leave: async (p) => { if (!(await p.isVisible('[data-act="play-quit"]'))) await p.click('#gear'); await p.click('[data-act="play-quit"]'); },
  home: async (p) => { await p.waitForTimeout(300); },
  lost: () => { const s = JSON.parse(localStorage['clocktower:v1']); s.play = null; localStorage['clocktower:v1'] = JSON.stringify(s); },
  finish: async (p) => { for (let i = 0; i < 1500; i++) { if ((await play(p)).g.winner) return; await act(p); await p.waitForTimeout(60); } },
  finishMs: 8000, need: ['n', 'k', 'v', 'o'], x: ['alive', 'evilOut', 'goodOut', 'demonVotes', 'votesOnMe'],
  verify: async (g, p) => {
    const P = await play(p), G = P.g, won = G.winner === (G.evil[P.me] ? 'evil' : 'good');
    const ev = G.pub.filter((q) => (q.kind === 'exec' || q.kind === 'slaydeath') && G.evil[q.seat]).length;
    return g.r === (won ? 'w' : 'l') && g.k === Math.floor(G.t / 2) && g.x.alive === (G.alive[P.me] ? 1 : 0) && g.x.evilOut === ev && g.n === 6 ? true : JSON.stringify({ t: G.t, w: G.winner, ev });
  },
});