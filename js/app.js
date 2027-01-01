// Clocktower: notebook + Demon odds, a full Trouble Brewing game vs computer players,
// a Storyteller grimoire and the role reference. One state object, render() writes HTML,
// one delegated click handler (data-act).
(function () {
  'use strict';
  const CT = window.CT;
  const { ROLES, rolesOf, TYPE_NAME, adjustedCounts, nightOrder } = CT;
  const art = CT.art, E = CT.engine, B = CT.bots, SV = CT.solver;
  const KEY = 'clocktower:v1';
  const BUILD = 'v1.1 · 2026-12-16';
  const NAMES = ['Ann', 'Ben', 'Cara', 'Dev', 'Eli', 'Fay', 'Gus', 'Hana', 'Ivo', 'Jo', 'Kai', 'Lea', 'Max', 'Nia', 'Oz'];
  const TB = rolesOf('tb');
  const INFO_KINDS = ['washerwoman', 'librarian', 'investigator', 'chef', 'empath', 'fortuneteller', 'undertaker', 'ravenkeeper', 'slayer', 'virgin'];
  const FIRST_ONLY = new Set(['washerwoman', 'librarian', 'investigator', 'chef']);
  const DAY_KINDS = new Set(['slayer', 'virgin']);

  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (id, type) => art.roleIcon(id, type || (ROLES[id] && ROLES[id].type));
  const rname = id => (ROLES[id] ? ROLES[id].name : '');
  const rtype = id => (ROLES[id] ? ROLES[id].type : '');
  const pct = p => (p >= 0.995 ? '100%' : p < 0.005 && p > 0 ? '<1%' : Math.round(p * 100) + '%');
  // red (likely Demon) -> green (unlikely); tight range: 50%+ is full red
  const heat = p => 'hsl(' + Math.round(130 * (1 - Math.min(1, p / 0.5))) + ',72%,58%)';
  const phaseLabel = t => E.label(t);
  const isNight = t => t % 2 === 1;

  // ------------------------------------------------------------------ sounds + animations (js/fx.js, js/ctfx.js)
  const FXL = window.FX || null, CFX = CT.fx;
  if (FXL && CFX) { FXL.init({ game: 'clocktower', accent: '#6ea8fe' }); CFX.defineSounds(FXL); }
  let fxPrev = null, fxSkip = false; // fxSkip: going back with Undo makes no sound
  function fxFind(t, kind) {
    if (t && t.seat != null) {
      const tok = document.querySelector('#pRing .tok[data-seat="' + t.seat + '"]');
      // the token itself is positioned with a transform, so scale/shake its icon instead
      if (tok && kind === 'raise') return tok.querySelector('.hand');
      return tok && (kind === 'pop' || kind === 'shake') ? tok.querySelector('.ic') : tok;
    }
    if (t === 'card') return document.querySelector('#pCard .rolecard .ic');
    if (t === 'act') return document.querySelector('#pAct .votebox .btn:last-of-type');
    if (t === 'center') return document.querySelector('#pRing .center .big');
    return null;
  }
  function fxDrive(SRC, key) {
    if (!FXL || !CFX) return;
    const cur = SRC ? CFX.snap(SRC.v, key) : null;
    const list = cur && !fxSkip ? CFX.events(fxPrev, cur) : [];
    // the big moments: who was executed just now, and whether the game just ended
    const execs = new Set(list.length && fxPrev && cur && fxPrev.key === cur.key ? cur.pub.slice(fxPrev.pubLen).filter(x => x.kind === 'exec').map(x => x.seat) : []);
    const ended = list.length && cur && cur.winner && fxPrev && !fxPrev.winner;
    fxPrev = cur; fxSkip = false;
    CFX.play(list, { FX: FXL, find: fxFind });
    // physical touches, timed with the sounds: a life token turns over to its black side when its
    // player dies, and your character token turns face up when the game is dealt
    const T = window.TABLE;
    if (!T || !T.animOn() || !list.length) return;
    const k = FXL.settings && FXL.settings.animSpeed === 'fast' ? 0.55 : 1;
    let at = 0;
    for (const e of list) {
      const a = e.a;
      if (a && (a[0] === 'death' || (a[0] === 'pop' && a[1] === 'card' && e.s === 'cardDeal'))) {
        setTimeout(() => {
          const el = a[1] === 'card' ? document.querySelector('#pCard .ctok') : document.querySelector('#pRing .tok[data-seat="' + a[1].seat + '"]');
          if (!el) return;
          if (a[1] === 'card') { el.animate([{ transform: 'rotateY(180deg)' }, { transform: 'rotateY(0)' }], { duration: 550 * k, easing: 'cubic-bezier(.3,.7,.3,1)' }); return; }
          // an execution: the token is lifted up before the town, glows red, then turns over
          const big = execs.has(a[1].seat);
          const cls = big ? 'executed' : 'flipping';
          if (big) bigMoment('dread');
          el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
          el.addEventListener('animationend', () => el.classList.remove(cls), { once: true });
        }, Math.round(at * k));
      }
      at += e.gap || 0;
    }
    // game over: the Demon's token is revealed with a red glow, and the winner zooms in at the centre
    if (ended && SRC.v.roles) {
      setTimeout(() => {
        SRC.v.roles.forEach((r, i) => {
          if (r !== 'imp') return;
          const el = document.querySelector('#pRing .tok[data-seat="' + i + '"]');
          if (el) { el.classList.remove('revealed'); void el.offsetWidth; el.classList.add('revealed'); }
        });
        const c = document.querySelector('#pRing .center');
        if (c) { c.classList.remove('zoomin'); void c.offsetWidth; c.classList.add('zoomin'); }
        bigMoment(SRC.v.winner === 'evil' ? 'dread' : 'dawnburst');
      }, Math.round(Math.max(0, at - 300) * k));
    }
  }
  // a short wash over the whole Town Square: 'dread' (dark red, an execution or evil wins) or 'dawnburst' (gold)
  function bigMoment(kind) {
    const box = document.querySelector('#pRing .ring');
    if (!box) return;
    const w = document.createElement('div');
    w.className = 'moment ' + kind; w.setAttribute('aria-hidden', 'true');
    box.appendChild(w);
    w.addEventListener('animationend', () => w.remove(), { once: true });
    setTimeout(() => w.remove(), 3000);
  }
  function fxError() {
    if (!FXL) return;
    FXL.play('error');
    const a = document.querySelector('#pAct > *');
    if (a) FXL.shake(a);
  }

  // ------------------------------------------------------------------ shared kits: My stats, coach, install
  const CP = CT.profile || null, CC = CT.coach || null;
  let pfOk = false; // My stats are ready (set at start-up, before the first draw)
  const PF = () => (window.Profile && CP ? window.Profile : null);
  const CO = () => (window.COACH && CC ? window.COACH : null);
  let tour = null;

  // ------------------------------------------------------------------ state
  function defNb(n) {
    return { n, names: NAMES.slice(0, n), claims: Array(n).fill(null), sure: Array(n).fill(null), me: 0, meMayBeDrunk: true, t: 1, deaths: [], noms: [], infos: [], notes: Array(n).fill(''), nextId: 1 };
  }
  function defSt() { return { n: 8, script: 'tb', chosen: [], gf: -1, seats: null, bluffs: [], view: 'setup', first: true }; }
  let state = { v: 1, tab: 'play', townView: 'circle', nb: defNb(8), practice: null, st: defSt(), play: null, playSetup: { n: 8, level: 'hard' }, rolesScript: 'tb', rolesQ: '' };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const s = JSON.parse(raw); if (s && s.v === 1 && s.nb) state = Object.assign(state, s); }
  } catch (e) { /* private mode: start fresh */ }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage full or blocked */ } }

  // ------------------------------------------------------------------ solver worker
  // WV: the worker's build stamp (same as its importScripts in js/worker.js and data-extra on the pwa.js tag,
  // which keeps the worker and its scripts in the home-screen app's offline copy)
  const WV = 19;
  let worker = null;
  try { worker = new Worker('js/worker.js?v=' + WV); } catch (e) { worker = null; }
  const pending = {};
  let seq = 0;
  function runSolve(tag, input, cb) {
    const id = ++seq;
    pending[tag] = { id, cb, input };
    if (worker) worker.postMessage({ id, tag, input });
    else solveHere(tag, id, input);
    oddsBusy();
  }
  // No worker: the same job in small steps on the page, ~12 ms at a time, so taps still get through.
  // A newer job with the same tag stops an older one.
  function solveHere(tag, id, input) {
    let job;
    try { job = SV.start(input); } catch (e) { setTimeout(() => done({ id, tag, r: { error: 'Solver error: ' + e.message, pDemon: [], pEvil: [], pDrunk: [], pMinion: [], topTeams: [] } }), 0); return; }
    const slice = () => {
      const p = pending[tag];
      if (!p || p.id !== id) return;
      const t0 = Date.now();
      let more = true;
      while (more && Date.now() - t0 < 12) more = job.step();
      if (more) setTimeout(slice, 0); else done({ id, tag, r: job.result() });
    };
    setTimeout(slice, 0);
  }
  function done(d) {
    const p = pending[d.tag];
    if (!p || p.id !== d.id) return;
    delete pending[d.tag];
    p.cb(d.r);
    oddsBusy();
  }
  // odds that take a moment: the badges fade a little until the new numbers land (nothing moves)
  let busyTimer = null;
  function oddsBusy() {
    const busy = !!(pending.mine || pending.nb);
    clearTimeout(busyTimer);
    if (!busy) { document.documentElement.classList.remove('odds-busy'); return; }
    busyTimer = setTimeout(() => { if (pending.mine || pending.nb) document.documentElement.classList.add('odds-busy'); }, 250);
  }
  if (worker) {
    worker.onmessage = e => done(e.data);
    // the worker failed (didn't load, or crashed): finish every waiting job here instead, so a game
    // that was waiting on odds keeps going
    worker.onerror = () => {
      worker = null;
      Object.keys(pending).forEach(tag => { const p = pending[tag]; solveHere(tag, p.id, p.input); });
    };
  }

  // notebook odds
  let nbOdds = null, nbOddsKey = '', nbBusy = false;
  function nbInput(nb) {
    return {
      n: nb.n, claims: nb.claims, sure: nb.sure, me: nb.me, meMayBeDrunk: nb.meMayBeDrunk,
      deaths: nb.deaths.map(d => ({ seat: d.seat, t: d.t, how: d.how })),
      infos: nb.infos.map(x => Object.assign({}, x)),
    };
  }
  function requestNbOdds() {
    const input = nbInput(state.nb);
    const key = JSON.stringify(input);
    if (key === nbOddsKey) return;
    nbOddsKey = key; nbBusy = true;
    runSolve('nb', input, r => { nbOdds = r; nbBusy = false; if (state.tab === 'town' || state.tab === 'odds') render(); });
  }

  // ------------------------------------------------------------------ rendering helpers
  // The circle in parts, so the Play table can patch only what changed (see patchRing): a 15-seat
  // circle rebuilt whole on every computer move cost 200-450 ms on a slow phone.
  function ringParts(o) {
    // o: { n, tokens:[{seat, cls, ic, type, name, cl, badge, extra}], center, me (seat drawn at the near edge), hand (seat the clock hand points at), box }
    const n = o.n;
    // from your chair: your seat sits at the bottom, the others round the far side in seat order
    const deg = s => (o.me != null ? 90 + (360 * (s - o.me)) / n : -90 + (360 * s) / n);
    // 11+ seats: smaller tokens, and the claim + name stack under each token (like the name printed
    // on a real token), so neighbours' labels never collide
    const crowd = n >= 11;
    // sizes are in cqmin of the ring (its shorter side): the same as before on the round Town Square,
    // and an oval Grimoire (o.oval: the ring fills its whole box) sizes tokens by its short side
    const size = crowd ? Math.min(11.5, 128 / n) : Math.min(15, 150 / n);
    const P = {
      box: o.box || '',
      cls: 'ring ' + (o.cls || '') + (crowd ? ' crowd' : '') + (o.oval ? ' oval' : ''),
      style: '--ts:' + size + 'cqmin;--lw:' + (crowd && o.oval ? 'max(' + (200 / n).toFixed(1) + 'cqmin, min(' + (150 / n).toFixed(1) + 'cqw, 22cqmin))' : (crowd ? (200 / n).toFixed(1) : 24) + 'cqmin'),
      sky: !!o.sky,
      hand: o.hand != null && o.hand >= 0 ? '<span class="clockhand" style="rotate:' + (deg(o.hand) + 90).toFixed(1) + 'deg">' + CLOCKHAND + '</span>' : '',
      toks: [], center: o.center || '',
    };
    for (const t of o.tokens) {
      const a = deg(t.seat) * Math.PI / 180;
      const x = 50 + 39 * Math.cos(a), y = 50 + 37.5 * Math.sin(a);
      const labels = (t.cl ? '<span class="cl">' + esc(t.cl) + '</span>' : '') + '<span class="nm">' + esc(t.name) + '</span>';
      // where a crowded seat's small marks go (see .ring.crowd in styles.css): lft = left half of the
      // circle, vt = near the top or bottom (its neighbours sit beside it, not above and below)
      let h = '<button class="tok t-' + (t.type || 'x') + ' ' + (t.cls || '') + (t.type ? '' : ' empty') + (Math.cos(a) < -0.05 ? ' lft' : Math.cos(a) > 0.7 ? ' rgt' : '') + (Math.abs(Math.sin(a)) > 0.8 ? ' vt' : '') + '" style="left:' + x.toFixed(2) + '%;top:' + y.toFixed(2) + '%;width:' + size + 'cqmin;height:' + size + 'cqmin" data-act="' + o.act + '" data-seat="' + t.seat + '" aria-label="' + esc(t.name) + '">' +
        '<span class="ic">' + t.ic + '</span>' +
        (crowd ? '<span class="lb">' + labels + '</span>' : labels) +
        (t.badge ? '<span class="badge" style="background:' + t.badge.color + '">' + t.badge.text + '</span>' : '') +
        (t.dead ? '<span class="shroud">' + DEADIC + '</span>' : '') +
        (t.extra || '') + '</button>';
      // reminder tokens lie just inside the character token, towards the middle, as in a real Grimoire
      if (t.rems) {
        const c = Math.abs(Math.cos(a)), r = 27.5 - 8 * Math.abs(Math.sin(a)); // clear of the name under a top seat, of the token at the sides
        h += '<span class="reminders' + (c > 0.8 ? ' col' : '') + '" style="left:' + (50 + r * Math.cos(a)).toFixed(2) + '%;top:' + (50 + r * Math.sin(a)).toFixed(2) + '%">' + t.rems + '</span>';
      }
      P.toks.push(h);
    }
    return P;
  }
  function ringHTML(P) {
    return '<div class="ringbox ' + P.box + '"><div class="' + P.cls + '" style="' + P.style + '">' + (P.sky ? skyHTML() : '') + P.hand + P.toks.join('') +
      '<div class="center">' + P.center + '</div></div></div>';
  }
  function ring(o) { return ringHTML(ringParts(o)); }
  // Play: change only the tokens, centre, hand and ring classes that differ from what is on screen
  // (no reminders in Play, so each token is exactly one <button>). Anything structural rebuilds.
  // Returns true when something changed.
  function patchRing(el, P) {
    const key = P.box + '|' + P.style + '|' + P.sky + '|' + P.toks.length + '|' + (window.TABLE && window.TABLE.animOn() ? 1 : 0);
    const O = el._ring;
    const ringEl = O && el.querySelector('.ring');
    if (!O || O.key !== key || !ringEl || ringEl.parentNode.parentNode !== el) {
      el.innerHTML = ringHTML(P);
      el._ring = Object.assign({ key }, P, { toks: P.toks.slice() });
      return true;
    }
    let ch = false;
    if (O.cls !== P.cls) { ringEl.className = P.cls; O.cls = P.cls; ch = true; }
    if (O.hand !== P.hand) {
      const old = ringEl.querySelector(':scope > .clockhand');
      if (old) old.remove();
      if (P.hand) { const first = ringEl.querySelector(':scope > .tok') || ringEl.querySelector(':scope > .center'); first.insertAdjacentHTML('beforebegin', P.hand); }
      O.hand = P.hand; ch = true;
    }
    const btns = ringEl.querySelectorAll(':scope > .tok');
    for (let i = 0; i < P.toks.length; i++) {
      if (O.toks[i] === P.toks[i]) continue;
      if (btns[i]) btns[i].outerHTML = P.toks[i];
      O.toks[i] = P.toks[i]; ch = true;
    }
    if (O.center !== P.center) { const c = ringEl.querySelector(':scope > .center'); if (c) c.innerHTML = P.center; O.center = P.center; ch = true; }
    return ch;
  }
  // drawn for this site: an ornate clock hand, and a raised hand for a yes vote
  const CLOCKHAND = '<svg viewBox="0 0 20 100" preserveAspectRatio="none" aria-hidden="true"><path d="M10 0 L14 22 L11.5 26 L13 60 L10 100 L7 60 L8.5 26 L6 22 Z" fill="#d9b25f" stroke="#7a5a1c" stroke-width="1"/><circle cx="10" cy="22" r="3" fill="#7a5a1c"/></svg>';
  const HAND = '<span class="hand" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M7.5 12.5V6.2a1.4 1.4 0 0 1 2.8 0v4.6V3.9a1.4 1.4 0 0 1 2.8 0v6.9V5a1.4 1.4 0 0 1 2.8 0v6.5-3.3a1.4 1.4 0 0 1 2.8 0V15c0 4-2.8 7-6.8 7-2.6 0-4.3-1.2-5.6-3.2L3.6 14a1.4 1.4 0 0 1 2.3-1.6z"/></svg></span>';
  // an unclaimed seat: a hooded townsperson in dark ink
  const HOOD = art.roleIcon('hood').replace('currentColor', '#3a4260');
  const DEADIC = art.roleIcon('dead');
  // behind the Town Square: the town at the foot of the board, drifting fog, and the moon and stars at
  // night (all drawn here in CSS; see .sky in styles.css). The fog keeps its place across re-renders
  // (a negative delay from the clock, set on the page so the ring's HTML stays the same and a tap is never
  // lost to a re-render) and stands still when animations are off.
  function skyHTML() {
    const still = !(window.TABLE && window.TABLE.animOn());
    document.documentElement.style.setProperty('--fd', -((Date.now() / 1000) % 240).toFixed(1) + 's');
    return '<div class="sky' + (still ? ' still' : '') + '" aria-hidden="true"><span class="stars"></span><span class="moon"></span><span class="fog f1"></span><span class="fog f2"></span><span class="town"></span></div>';
  }
  const ctok = id => '<span class="ctok t-' + rtype(id) + '"><span class="ic">' + icon(id) + '</span></span>';
  function seg(act, items, cur, extra) {
    return '<div class="seg ' + (extra || '') + '">' + items.map(([v, l]) => '<button data-act="' + act + '" data-v="' + v + '" class="' + (String(cur) === String(v) ? 'on' : '') + '">' + l + '</button>').join('') + '</div>';
  }
  const helpBtn = key => '<button class="help" data-act="help" data-k="' + key + '" aria-label="Why?">?</button>';
  const sw = (act, on, extra) => '<button class="switch ' + (on ? 'on' : '') + '" data-act="' + act + '" ' + (extra || '') + ' role="switch" aria-checked="' + !!on + '"></button>';

  const HELP = {
    odds: ['How the odds work', 'Every possible line-up (who is the Imp, which Minion each evil player is, who is the Drunk) is checked against everything you logged. Line-ups that can\'t be true are dropped. The rest are weighed: good players claim their real role and give true info unless they are the Drunk or were poisoned; evil players can claim anything and make info up. A reading that matches is worth more than a made-up one, and every poisoning a line-up needs makes it less likely (×¼). The Spy and Recluse may show up either way. Odds are each player\'s share of the weighted line-ups.'],
    drunk: ['Could you be the Drunk?', 'The Drunk is told a Townsfolk role. If your role is a Townsfolk you can\'t be sure your info is right, so leave this on unless you know the Drunk isn\'t in play.'],
    sure: ['Sure good / evil', 'Use this when the game proved it (e.g. a Slayer shot or the Virgin). The odds then only keep line-ups that agree.'],
    level: ['Computer levels', 'Easy players vote and nominate mostly at random. Hard good players vote with the same odds you see; hard evil players bluff quiet roles, fake info, frame the most-suspected good player and kill trusted info roles.'],
    strong: ['How strong?', 'Measured by playing all-computer games of 8 players (200 per pairing): hard good beat hard evil 59% of the time; easy good beat hard evil 3%; hard good beat easy evil 60%; easy vs easy 10%. So the hard level matters most on the good side: it votes with the odds. At the end of each day the odds (from public claims only) put the real Demon at 19% on average, against 16% for a blind guess; good evil bluffs make the Demon hard to find.'],
    online: ['Online', 'Create a room and share its code. Friends open this page, tap Play and join. Any seat nobody takes is played by a computer, and the computer is always the Storyteller. Each player sees only their own role and info. The day ends when everyone has tapped End day.'],
    practice: ['Practice', 'A computer Storyteller plays a game with computer players, then hands you the town notebook as one good player would see it. Work out the Demon, then tap Reveal to see everyone\'s real role.'],
    counts: ['Setup counts', 'Players 5–15 set how many Townsfolk, Outsiders, Minions and the one Demon are in play. Some roles change the Outsider count: Baron +2, Godfather +1 or −1, Fang Gu +1, Vigormortis −1. Townsfolk fill the rest.'],
    timer: ['Day timer', 'Games against computers only. Each day gets this many minutes (counted while the game is on screen); when time runs out the day ends by itself, as if you tapped End day. A vote that is open finishes first. Online, the day ends when everyone taps End day.'],
    vote: ['Votes', 'A player goes on the block with at least half the living players voting yes (rounded up), and more votes than anyone so far today. A tie takes everyone off. Dead players have one vote left for the whole game.'],
  };

  // ------------------------------------------------------------------ top-level render
  function render() {
    updUndo();
    document.querySelectorAll('nav.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === state.tab));
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + state.tab));
    $('#headMid').innerHTML = '';
    if (state.tab === 'town') renderTown();
    else if (state.tab === 'odds') renderOdds();
    else if (state.tab === 'play') renderPlay();
    else if (state.tab === 'st') renderSt();
    else if (state.tab === 'roles') renderRoles();
    if (state.tab === 'town' || state.tab === 'odds') requestNbOdds();
  }

  // ------------------------------------------------------------------ TOWN (notebook)
  function topSuspect(odds, n, alive) {
    if (!odds || odds.error) return -1;
    let b = -1, bv = -1;
    for (let i = 0; i < n; i++) if ((!alive || alive[i]) && odds.pDemon[i] > bv) { bv = odds.pDemon[i]; b = i; }
    // a tie at the top means nobody stands out: name no suspect
    for (let i = 0; i < n; i++) if (i !== b && (!alive || alive[i]) && Math.abs(odds.pDemon[i] - bv) < 1e-9) return -1;
    return b;
  }
  function nbDead(nb) { const d = Array(nb.n).fill(null); for (const x of nb.deaths) if (!d[x.seat]) d[x.seat] = x; return d; }

  function renderTown() {
    const nb = state.nb;
    const dead = nbDead(nb);
    const odds = nbOdds && !nbBusy ? nbOdds : nbOdds;
    const top = topSuspect(odds, nb.n, dead.map(d => !d));
    const P = state.practice;
    const tokens = [];
    for (let i = 0; i < nb.n; i++) {
      const c = nb.claims[i];
      const revealed = P && P.revealed;
      const showRole = revealed ? P.truth.roles[i] : c;
      const p = odds && !odds.error ? odds.pDemon[i] : 0;
      tokens.push({
        seat: i, type: showRole ? rtype(showRole) : '', ic: showRole ? icon(showRole) : HOOD,
        name: nb.names[i], cl: revealed ? (c && c !== showRole ? 'said ' + rname(c) : rname(showRole)) : (c ? rname(c) : ''),
        cls: (i === nb.me ? 'me ' : '') + (dead[i] ? 'dead ' : '') + (nb.sure[i] ? 'sure-' + nb.sure[i] + ' ' : '') + (i === top && !revealed && p > 0 ? 'top' : ''),
        dead: !!dead[i],
        badge: odds && !odds.error && i !== nb.me && !revealed && !dead[i] ? { text: pct(p), color: heat(p) } : null,
      });
    }
    let center;
    if (P && P.revealed) {
      const d = P.truth.roles.indexOf('imp');
      center = '<div class="lbl">The Demon was</div><div class="big c-D">' + esc(nb.names[d]) + '</div><div class="sub">Odds had them at ' + pct(P.oddsAtReveal != null ? P.oddsAtReveal : 0) + '</div>';
    } else if (!odds || (nbBusy && !odds)) center = '<div class="lbl">Thinking</div><div class="dots"><i></i><i></i><i></i></div>';
    else if (odds.error) center = '<div class="lbl c-D">Nothing fits</div><div class="sub">' + esc(odds.error) + '</div>';
    else center = '<button data-act="tab" data-tab="odds" style="width:100%"><div class="lbl">Demon?</div>' + (top >= 0 ? '<div class="big">' + esc(nb.names[top]) + '</div><div class="pct" style="color:' + heat(odds.pDemon[top]) + '">' + pct(odds.pDemon[top]) + '</div>' : '<div class="sub">No one stands out</div>') + '<div class="sub">' + odds.lineups.toLocaleString() + ' line-ups fit</div></button>';

    $('#headMid').innerHTML = '<div class="stepper"><button data-act="phase" data-d="-1" aria-label="Earlier">‹</button><span>' + phaseLabel(nb.t) + '</span><button data-act="phase" data-d="1" aria-label="Later">›</button></div>';
    const banner = P ? '<div class="banner"><span class="grow"><b>Practice</b> · ' + (P.revealed ? 'Roles revealed.' : 'Who is the Demon?') + '</span>' +
      (P.revealed ? '<button class="btn small" data-act="practice-exit">Back to my game</button>' : '<button class="btn small warm" data-act="practice-reveal">Reveal</button>') + helpBtn('practice') + '</div>' : '';
    $('#v-town').innerHTML = banner +
      '<div class="townbar phone-only-row">' + seg('townview', [['circle', 'Circle'], ['log', 'Log']], state.townView, 'phone-only') + '</div>' +
      '<div class="split show-' + state.townView + '">' +
      '<div class="ringcol">' + ring({ n: nb.n, tokens, center, act: 'seat', me: nb.me, box: 'tbl-surface tbl-wood-dark', sky: true, cls: isNight(nb.t) ? 'night' : 'day' }) +
      '<div class="actions"><button class="btn" data-act="form" data-f="nom">' + plus() + 'Vote</button><button class="btn" data-act="form" data-f="death">' + plus() + 'Death</button><button class="btn" data-act="form" data-f="info">' + plus() + 'Info</button></div></div>' +
      '<div class="side nb-log"><div class="row"><h2 class="sec grow">Log</h2></div><div class="scroll grow" id="logScroll">' + logHTML(nb) + '</div></div>' +
      '</div>';
  }
  const plus = () => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
  const xIcon = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';

  function infoText(nb, x) {
    const N = i => nb.names[i] || '?';
    switch (x.kind) {
      case 'slayer': return 'shot ' + N(x.seat) + (x.died ? ': they died.' : ': nothing happened.');
      case 'virgin': return 'nominated by ' + N(x.seat) + (x.executed ? ': ' + N(x.seat) + ' was executed at once.' : ': nothing happened.');
      default: return E.describe({ names: nb.names }, x).replace(/^N\d+: /, '');
    }
  }
  function logHTML(nb) {
    const items = [];
    for (const x of nb.noms) items.push({ t: x.t, id: x.id, kind: 'nom', x });
    for (const x of nb.deaths) if (!x.nomId && !x.infoId) items.push({ t: x.t, id: x.id, kind: 'death', x });
    for (const x of nb.infos) items.push({ t: x.t, id: x.id, kind: 'info', x });
    if (!items.length) return '<div class="muted small" style="padding:10px 2px">Nothing logged yet. Tap a player to set their claim, or add a vote, death or info.</div>';
    items.sort((a, b) => a.t - b.t || a.id - b.id);
    let h = '', lastT = -1;
    for (const it of items) {
      if (it.t !== lastT) { h += '<div class="phase-h">' + phaseLabel(it.t) + '</div>'; lastT = it.t; }
      let ic, txt;
      if (it.kind === 'nom') {
        const x = it.x;
        ic = art.roleIcon('vote');
        txt = '<b>' + esc(nb.names[x.by]) + '</b> nominated <b>' + esc(nb.names[x.on]) + '</b> · ' + x.voters.length + ' vote' + (x.voters.length === 1 ? '' : 's') +
          (x.voters.length ? ' <span class="muted small">(' + x.voters.map(v => esc(nb.names[v])).join(', ') + ')</span>' : '') + (x.exec ? ' · <b class="c-D">executed</b>' : '');
      } else if (it.kind === 'death') {
        ic = art.roleIcon('dead');
        txt = '<b>' + esc(nb.names[it.x.seat]) + '</b> died' + ({ exec: ' (executed)', night: ' in the night', slayer: ' (Slayer)', other: '' }[it.x.how] || '');
      } else {
        const x = it.x;
        ic = icon(x.kind);
        txt = '<b>' + esc(nb.names[x.giver]) + '</b> <span class="muted">' + rname(x.kind) + '</span> ' + esc(infoText(nb, x));
      }
      h += '<div class="li"><span class="ic c-' + (it.kind === 'info' ? rtype(it.x.kind) : 'M') + '">' + ic + '</span><span class="grow small">' + txt + '</span><button class="x" data-act="del" data-kind="' + it.kind + '" data-id="' + it.id + '" aria-label="Delete">' + xIcon + '</button></div>';
    }
    return '<div class="list">' + h + '</div>';
  }

  // ------------------------------------------------------------------ ODDS
  function renderOdds() {
    const nb = state.nb, odds = nbOdds;
    const dead = nbDead(nb);
    let h = '<div class="row"><h2 class="sec grow">Who is the Demon?</h2>' + helpBtn('odds') + '</div>';
    if (!odds) { $('#v-odds').innerHTML = h + '<div class="muted">Working it out <span class="dots"><i></i><i></i><i></i></span></div>'; return; }
    if (odds.error) h += '<div class="banner evil">' + esc(odds.error) + '</div>';
    h += '<div class="small muted">' + odds.lineups.toLocaleString() + ' line-ups fit · ' + (odds.ms / 1000).toFixed(1) + ' s' + (nbBusy ? ' · updating…' : '') + '</div>';
    let rows = '<div class="ohead"><span></span><span>Player</span><span>Demon</span><span>Evil</span></div>';
    for (let i = 0; i < nb.n; i++) {
      const c = nb.claims[i];
      const pd = odds.pDemon[i] || 0, pe = odds.pEvil[i] || 0;
      rows += '<div class="orow" style="' + (dead[i] ? 'opacity:.55' : '') + '"><span class="ic c-' + (c ? rtype(c) : 'T') + '">' + (c ? icon(c) : art.tokenIcon('T')) + '</span>' +
        '<span style="min-width:0"><b>' + esc(nb.names[i]) + '</b>' + (i === nb.me ? ' <span class="tiny muted">you</span>' : '') + '<br><span class="tiny muted">' + (c ? rname(c) : 'no claim') + (dead[i] ? ' · dead' : '') + '</span></span>' +
        '<div class="bar"><i style="width:calc((100% - 40px) * ' + pd.toFixed(4) + ');background:' + heat(pd) + '"></i><b>' + pct(pd) + '</b></div>' +
        '<div class="bar"><i style="width:calc((100% - 40px) * ' + pe.toFixed(4) + ');background:' + heat(pe * 0.6) + '"></i><b>' + pct(pe) + '</b></div></div>';
    }
    let teams = '<h2 class="sec">Likely evil teams</h2><div class="list">';
    for (const tm of odds.topTeams.slice(0, 6)) {
      teams += '<div class="team"><span class="p" style="color:' + heat(tm.p) + '">' + pct(tm.p) + '</span><span class="small grow">' +
        '<span class="c-D">Imp</span> ' + esc(nb.names[tm.now]) + (tm.now !== tm.demon ? ' <span class="muted">(was ' + esc(nb.names[tm.demon]) + ')</span>' : '') +
        tm.minions.filter(m => m[0] !== tm.now).map(m => ' · <span class="c-M">' + rname(m[1]) + '</span> ' + esc(nb.names[m[0]])).join('') +
        (tm.drunk >= 0 ? ' · <span class="c-O">Drunk</span> ' + esc(nb.names[tm.drunk]) : '') + '</span></div>';
    }
    teams += '</div>';
    const drunks = odds.pDrunk.map((p, i) => [p, i]).filter(x => x[0] >= 0.05).sort((a, b) => b[0] - a[0]);
    if (drunks.length) teams += '<h2 class="sec" style="margin-top:8px">Maybe the Drunk</h2><div class="chips">' + drunks.map(([p, i]) => '<span class="chip">' + esc(nb.names[i]) + ' ' + pct(p) + '</span>').join('') + '</div>';
    $('#v-odds').innerHTML = h + '<div class="oddsgrid"><div class="scroll">' + rows + '</div><div class="scroll side">' + teams + '</div></div>';
  }

  // ------------------------------------------------------------------ PLAY (vs computer)
  let playTimer = null, pubCache = new Map(), myOdds = null, myOddsKey = '';
  function oddsFor(g) {
    const k = B.oddsKey(g);
    if (pubCache.has(k)) return pubCache.get(k);
    return undefined;
  }
  function requestPub(g) {
    const k = B.oddsKey(g);
    if (pending.pub && pending.pub.key === k) return;
    runSolve('pub', E.solverInput(E.view(g, -1), -1), r => { pubCache.set(k, r); if (pubCache.size > 40) pubCache.delete(pubCache.keys().next().value); scheduleTick(60); });
    pending.pub.key = k;
  }
  // where the game on screen comes from: a local game vs computers, or an online room
  let ON = null; // { room, snap, ui }
  function src() {
    if (ON && ON.snap && ON.snap.pub && ON.snap.mine) {
      const s = ON.snap;
      return { online: true, me: s.mySeat, ui: ON.ui, v: Object.assign({}, s.pub, s.mine, { seat: s.mySeat, pending: s.mine.pending || undefined }) };
    }
    const P = state.play;
    if (!P) return null;
    return { online: false, me: P.me, ui: P, v: E.view(P.g, P.me) };
  }
  function requestMine() {
    const S = src(); if (!S) return;
    const v = S.v;
    const input = E.solverInput(v, v.me.evil ? -1 : S.me);
    const key = JSON.stringify(input);
    if (key === myOddsKey) return;
    myOddsKey = key;
    runSolve('mine', input, r => { myOdds = r; if (state.tab === 'play') renderPlay(); });
  }
  function scheduleTick(ms) { clearTimeout(playTimer); playTimer = setTimeout(tick, ms); }
  // Settings → Day timer (vs computers only): each day gets the set minutes, counted only while you
  // look at the game; at 0 the day ends by itself (an open vote finishes first). The guided game has none.
  let tmrLast = 0;
  const timerOn = () => { const P = state.play; return !ON && !!P && !P.tutorial && !P.g.winner && P.g.stage === 'day' && (P.timer || 0) > 0; };
  function timerTick() {
    const now = Date.now(), dt = tmrLast ? Math.min(now - tmrLast, 2000) : 0;
    tmrLast = now;
    if (!timerOn()) return;
    const P = state.play, g = P.g;
    if (P.dayT !== g.t) { P.dayT = g.t; P.dayLeft = P.timer * 60000; }
    if (!document.hidden && state.tab === 'play') P.dayLeft -= dt;
    const el = document.getElementById('dayTmr');
    if (el) { const sec = Math.max(0, Math.ceil(P.dayLeft / 1000)); el.textContent = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); el.classList.toggle('low', sec <= 30); }
    if (B.timerDue(g, P.dayLeft) === 'end') { P.mode = null; P.timedOut = true; myAct({ type: 'endDay' }); toast('Time is up: the day ends.'); }
  }
  setInterval(timerTick, 1000);
  function tick() {
    const P = state.play;
    if (ON) { scheduleTick(1500); return; }
    // a tab in the background doesn't play on: the computers wait until you look again (and two
    // open tabs don't both move the same game)
    if (document.hidden) { scheduleTick(1000); return; }
    if (!P || P.g.winner) return;
    // the guided game: the computers wait while a lesson step is on screen
    if (P.tutorial && tour && tour.active) { const c = tour.current(); if (c && c.hold && (!c.when || c.when())) { scheduleTick(400); return; } }
    const ctx = { humans: new Set([P.me]), mem: P.mem, rng: Math.random, levels: P.levels, oddsFor };
    const before = P.g;
    const r = B.step(P.g, ctx);
    if (r.needOdds) { requestPub(P.g); return; }
    if (r.acted) {
      // remember what my odds said about every seat at the end of each day
      if (before.stage === 'day' && r.state.stage !== 'day' && myOdds && !myOdds.error) P.hist.push({ t: before.t, p: myOdds.pDemon.slice() });
      P.g = r.state; save();
      if (P.g.winner) recordPlay();
      if (state.tab === 'play') renderPlay();
      requestMine();
      scheduleTick(B.pause(r.state.stage, state.playSetup.speed));
    } else if (state.tab === 'play') renderPlay();
  }
  // kind: 'normal' (the setup's players + level), 'daily' (today's deal, the same for everyone) or
  // 'tutorial' (the guided first game: a fixed deal vs Easy computers, never counted)
  function startPlay(kind) {
    kind = kind || 'normal';
    abandonPlay();
    const S = state.playSetup;
    let n = S.n, level = S.level, me = Math.floor(Math.random() * n), seed = (Math.random() * 2 ** 31) | 0, roles;
    if (kind === 'daily' && PF() && CP) {
      n = CP.DAILY.n; level = CP.DAILY.level;
      seed = PF().daily.seed() >>> 0; me = seed % n;
    } else if (kind === 'tutorial' && CC) {
      n = CC.ROLES.length; level = 'easy'; me = CC.ME; seed = CC.SEED; roles = CC.ROLES;
    }
    const names = NAMES.slice(0, n).map((x, i) => (i === me ? 'You' : x));
    const g = E.createGame({ n, names, kinds: names.map((x, i) => (i === me ? 'you' : 'bot')), seed, roles });
    state.play = { g, me, level, levels: Array(n).fill(level), mem: {}, sel: [], mode: null, hist: [], fxId: Date.now(),
      undo: [], helped: false, timer: kind === 'tutorial' ? 0 : (state.playSetup.timer || 0), daily: kind === 'daily' ? PF().daily.date() : null, tutorial: kind === 'tutorial', recorded: false, moved: false, fresh: true };
    myOdds = null; myOddsKey = ''; pubCache = new Map();
    if (CO()) CO().closeOffer();
    if (tour) { if (kind === 'tutorial') { tour.reset(); tour.start(); } else tour.stop(); }
    if (state.tab !== 'play') { histPush({ ct: 'tab', tab: 'play' }); state.tab = 'play'; }
    save(); render(); requestMine(); scheduleTick(400);
  }
  // My stats: one result per game vs computers, at the end, or as a loss when you leave a game you moved in
  function recordPlay() {
    const P = state.play, pf = PF();
    if (!pf || !P || P.recorded || P.tutorial) return;
    if (!P.g.winner && !P.moved) return;
    P.recorded = true; save();
    try {
      const r = CP.result(P.g, P.me, { level: P.level || (P.levels && P.levels[0]), helped: P.helped, daily: !!P.daily });
      if (r.daily && P.daily !== pf.daily.date()) r.daily = false; // a Daily finished after midnight counts as a normal game
      r.log = Object.assign(CP.details(P.g, P.me), { abort: !P.g.winner });
      pf.recordResult(r);
    } catch (e) { /* stats never break the game */ }
  }
  function abandonPlay() { const P = state.play; if (!P || P.g.winner) return; recordPlay(); if (PF() && !P.recorded) PF().abandon(); }
  // The game log (kit 2.0) follows the table: opens the record, or carries it on after a reload (repeats are ignored)
  const isChal = () => !!(PF() && state.play && !ON && !state.play.tutorial && PF().isChallenge());
  // leaving a challenge game says what it costs first: true = it asked, and then() runs on yes
  function chalAsk(then) {
    const pf = PF(), o = pf && pf.openGame('g');
    if (!o || !o.c) return false;
    pf.confirmQuit('g').then(y => { if (y) then(); });
    return true;
  }
  function logSync() {
    const pf = PF(); if (!pf || !pfOk) return;
    try {
      if (ON) {
        const s = ON.snap;
        if (!s || !s.pub || !s.mine || !(s.mySeat >= 0)) return;
        const cpu = s.seats.filter(q => q.kind === 'computer').map(() => (s.options && s.options.level) || null);
        if (!s.pub.winner) pf.begin({ slot: 'online', key: s.code, mode: 'online', players: s.pub.n, variant: CP.variantOf(s.mine.me), opp: cpu });
        else if (pf.openGame('online')) pf.recordResult({ mode: 'online', level: null, won: s.pub.winner === (s.mine.me.evil ? 'evil' : 'good'), log: Object.assign(CP.details(src().v, s.mySeat), { slot: 'online' }) });
        return;
      }
      let room = null; try { room = localStorage.getItem('online.clocktower'); } catch (e) { /* blocked */ }
      if (!room) pf.settle(false, 'online');
      const P = state.play;
      if (!P || P.tutorial) { pf.settle(false); return; }
      if (P.recorded || P.g.winner) return;
      const lv = P.level || (P.levels && P.levels[0]);
      pf.begin({ key: String(P.fxId), mode: 'computer', level: lv, players: P.g.n, variant: CP.variantOf(E.view(P.g, P.me).me), opp: Array(P.g.n - 1).fill(lv), daily: !!P.daily, challenge: P.fresh ? undefined : false });
    } catch (e) { /* stats never break the game */ }
  }
  const quitCounts = () => { const P = state.play; return !!(P && !P.g.winner && P.moved && !P.tutorial && !P.recorded && PF()); };
  function canUndo() { const P = state.play; return !ON && state.tab === 'play' && !!P && !P.g.winner && !P.daily && !isChal() && !!P.undo && P.undo.length > 0; }
  function updUndo() { const b = $('#undoBtn'); if (b) { b.hidden = !(!ON && state.tab === 'play' && state.play && !state.play.g.winner && !state.play.daily && !isChal()); b.disabled = !canUndo(); } }
  function myAct(a) {
    const S = src();
    if (S && S.online) {
      const ui = ON.ui; ui.sel = []; ui.mode = null;
      ON.room.act(a).then(r => { if (r && !r.ok && r.message) { toast(r.message); fxError(); } });
      renderPlay(); return;
    }
    const P = state.play;
    const ns = E.apply(P.g, Object.assign({ seat: P.me }, a));
    if (ns.error) { toast(ns.error); fxError(); return; }
    // Undo: the table just before my move (the computers' memory too); not in the Daily
    if (!P.daily) { P.undo = (P.undo || []).concat([{ g: P.g, hist: P.hist.length, mem: JSON.parse(JSON.stringify(P.mem)), slayed: !!P.slayed }]).slice(-8); }
    P.moved = true;
    if (P.g.stage === 'day' && ns.stage !== 'day' && myOdds && !myOdds.error) P.hist.push({ t: P.g.t, p: myOdds.pDemon.slice() });
    P.g = ns; P.sel = []; P.mode = null;
    if (a.type === 'slay') P.slayed = true;
    save(); renderPlay(); requestMine(); scheduleTick(300);
    if (P.g.winner) recordPlay();
  }

  function renderPlay() {
    logSync();
    updUndo();
    if (CO()) setTimeout(() => CO().update(), 0);
    const SRC = src();
    if (ON && (!SRC || !SRC.online)) { fxPrev = null; renderLobby(); return; }
    if (!SRC) {
      fxPrev = null;
      $('#v-play').classList.remove('is-night');
      const S = state.playSetup;
      $('#v-play').innerHTML = '<div class="scroll grow"><div class="panel" style="max-width:520px;margin:0 auto;display:flex;flex-direction:column;gap:14px">' +
        '<div class="row"><span style="width:44px;height:44px;color:var(--dem)">' + icon('imp') + '</span><div class="grow"><b style="font-size:18px">Trouble Brewing</b><div class="small muted">The computer is the Storyteller. Other seats are computers or friends online.</div></div></div>' +
        '<div class="row"><span class="grow">Players</span><div class="stepper"><button data-act="ps-n" data-d="-1">−</button><span>' + S.n + '</span><button data-act="ps-n" data-d="1">+</button></div></div>' +
        '<div class="row"><span class="grow">Computer level ' + helpBtn('level') + '</span>' + seg('ps-level', [['easy', 'Easy'], ['hard', 'Hard']], S.level) + '</div>' +
        (PF() && pfOk ? PF().challengeHTML() : '') +
        '<button class="btn primary" data-act="play-start">Play vs computers</button>' +
        kitRow() +
        '<h2 class="sec" style="margin-top:4px">Online ' + helpBtn('online') + '</h2>' +
        '<input type="text" id="onName" placeholder="Your name" maxlength="14" autocomplete="off" value="' + esc(S.name || '') + '">' +
        '<div class="row"><button class="btn grow" data-act="on-create">Create room</button></div>' +
        '<div class="row"><input type="text" id="onCode" placeholder="Room code" maxlength="5" autocomplete="off" autocapitalize="characters" style="text-transform:uppercase"><button class="btn" data-act="on-join">Join</button></div>' +
        '<div class="row small muted">How strong are the computers? ' + helpBtn('strong') + '</div>' +
        '</div></div>';
      return;
    }
    const P = SRC.ui, me = SRC.me, v = SRC.v, g = v;
    // "tap a player to nominate / slay" ends when a vote opens, night falls or the game ends
    if (P.mode && (g.winner || g.stage !== 'day' || (g.day && g.day.vote))) P.mode = null;
    $('#headMid').innerHTML = '<b>' + (g.winner ? 'Game over' : phaseLabel(g.t)) + '</b>' + (isChal() ? PF().markHTML() : '');
    const over = !!g.winner;
    const odds = myOdds && !myOdds.error && (over || !isChal()) ? myOdds : null; // no Demon odds in a challenge
    const top = topSuspect(odds, g.n, g.alive);
    const tokens = [];
    for (let i = 0; i < g.n; i++) {
      const claim = v.claims[i] && v.claims[i].role;
      const mate = v.me.team && v.me.team.find(x => x.seat === i);
      const isTeam = !!mate;
      const shown = over ? g.roles[i] : (i === me ? v.me.role : (mate && mate.demon && !claim ? 'imp' : claim));
      const p = odds ? odds.pDemon[i] : 0;
      tokens.push({
        seat: i, type: shown ? rtype(shown) : '', ic: shown ? icon(shown) : HOOD,
        name: g.names[i], cl: over ? (claim && claim !== g.roles[i] ? 'said ' + rname(claim) : rname(g.roles[i])) : (claim ? rname(claim) : ''),
        cls: (i === me ? 'me ' : '') + (!g.alive[i] ? 'dead ' : '') + (P.sel.includes(i) ? 'sel ' : '') + (isTeam && i !== me && !over ? 'sure-evil ' : '') + (i === top && !over && i !== me ? 'top' : ''),
        dead: !g.alive[i], extra: (!g.alive[i] && g.ghost[i] ? '<span class="ghost" title="Has a vote"></span>' : '') + (!over && g.day && g.day.vote && g.day.vote.votes[i] ? HAND : ''),
        badge: odds && !over && i !== me && g.alive[i] ? { text: pct(p), color: heat(p) } : null,
      });
    }
    let center;
    if (over) center = '<div class="lbl">' + (g.winner === 'good' ? 'Good wins' : 'Evil wins') + '</div><div class="big ' + (g.winner === 'good' ? 'c-T' : 'c-D') + '">' + (g.winner === 'good' ? 'Good' : 'Evil') + '</div><div class="sub">' + esc(g.winReason) + '</div>';
    else if (g.stage === 'night') center = '<div class="lbl">' + phaseLabel(g.t) + '</div><div class="big" style="color:var(--warm)">' + (v.pending ? 'Your move' : 'Sleeping') + '</div>' + (v.pending ? '' : '<div class="dots"><i></i><i></i><i></i></div>');
    else if (g.day && g.day.vote) { const d = g.day.vote; const yes = Object.values(d.votes).filter(Boolean).length; center = '<div class="lbl">Vote</div><div class="big">' + esc(g.names[d.on]) + '</div><div class="sub">' + yes + ' yes · needs ' + v.threshold + '</div>'; }
    else center = '<div class="lbl">' + phaseLabel(g.t) + '</div>' + (g.day.block >= 0 ? '<div class="sub">On the block</div><div class="big c-D">' + esc(g.names[g.day.block]) + '</div>' : (top >= 0 ? '<div class="sub">Demon?</div><div class="big">' + esc(g.names[top]) + '</div><div class="pct" style="color:' + heat(odds.pDemon[top]) + '">' + pct(odds.pDemon[top]) + '</div>' : odds ? '<div class="sub">No one stands out</div>' : '<div class="dots"><i></i><i></i><i></i></div>'));

    const r = ROLES[v.me.role];
    let team = '';
    if (v.me.team) team = '<div class="tiny" style="color:var(--min)">Evil team: ' + v.me.team.filter(x => x.seat !== me).map(x => esc(g.names[x.seat]) + (x.demon ? ' (Demon)' : '')).join(', ') + (v.me.bluffs ? ' · Bluffs: ' + v.me.bluffs.map(rname).join(', ') : '') + '</div>';
    if (v.me.team) team = team.replace('class="tiny" style="color:var(--min)"', 'class="tiny evilteam"');
    const card = '<div class="rolecard" data-act="play-card" role="button" aria-label="Your character">' + ctok(r.id) + '<div class="grow"><div class="ttl">You are the ' + r.name + '</div><div class="ab">' + esc(r.ability) + '</div>' + team + '</div></div>';

    // actions
    let act = '';
    if (over) {
      const d = g.roles.indexOf('imp');
      let hist = '';
      if (P.hist.length && d >= 0) hist = '<div class="small muted">' + (g.evil[me] ? 'Town odds on ' : 'Your odds on ') + esc(g.names[d]) + ' (the Demon) each day</div><div class="hist">' + P.hist.map(h => { const p = h.p[d] || 0; return '<div style="height:' + Math.max(4, p * 100) + '%;background:' + heat(p) + '"><span>' + pct(p) + '</span></div>'; }).join('') + '</div>';
      act = '<div class="banner ' + (g.winner === 'good' ? 'good' : 'evil') + '"><b class="grow">' + (g.winner === (g.evil[me] ? 'evil' : 'good') ? 'You win!' : 'You lose.') + '</b>' +
        (g.grim ? '<button class="btn small" data-act="play-story">Story</button>' : '') +
        (!SRC.online && PF() && !P.tutorial ? '<button class="btn small pf-open" data-act="stats" aria-label="My stats">' + PF().avatarSVG(PF().avatar, 18) + '</button>' : '') +
        '<button class="btn small" data-act="' + (SRC.online ? 'on-leave' : 'play-new') + '">' + (SRC.online ? 'Leave room' : 'New game') + '</button></div>' + hist;
    } else if (g.stage === 'night') {
      if (v.pending) {
        const p = v.pending;
        act = '<div class="votebox"><div class="grow"><b>' + esc(p.prompt) + '</b><div class="small muted">' + (P.sel.length ? P.sel.map(i => esc(g.names[i])).join(' + ') : 'Tap ' + (p.picks === 2 ? 'two players' : 'a player') + ' in the circle.') + '</div></div><button class="btn primary" data-act="play-choose" ' + (P.sel.length === p.picks ? '' : 'disabled') + '>Confirm</button></div>';
      } else act = '<div class="votebox" style="border-color:var(--line)"><span class="grow muted">The town sleeps…</span><span class="dots"><i></i><i></i><i></i></span></div>';
    } else if (g.day.vote) {
      const d = g.day.vote;
      const canVote = g.alive[me] || g.ghost[me];
      const mine = d.votes[me];
      act = '<div class="votebox"><div class="grow"><b>' + esc(g.names[d.by]) + ' nominated ' + esc(g.names[d.on]) + '</b><div class="small muted">Needs ' + v.threshold + ' yes ' + helpBtn('vote') + (!g.alive[me] ? ' · ghost vote ' + (g.ghost[me] ? 'left' : 'used') : '') + '</div></div>' +
        (mine === undefined && canVote ? '<button class="btn" data-act="play-vote" data-yes="0">No</button><button class="btn warm" data-act="play-vote" data-yes="1">Yes</button>' : '<span class="small muted">' + (mine === undefined ? 'Waiting' : mine ? 'You voted yes' : 'You voted no') + '</span>') + '</div>';
    } else if (P.mode) {
      act = '<div class="votebox"><span class="grow"><b>' + (P.mode === 'nominate' ? 'Tap a player to nominate' : 'Tap a player to slay') + '</b></span><button class="btn" data-act="play-mode" data-m="">Cancel</button></div>';
    } else {
      const claimed = v.claims[me];
      const unshared = myUnshared(v);
      const amSlayer = v.me.role === 'slayer' && g.alive[me];
      act = '<div class="actbar">' +
        (g.alive[me] ? '<button class="btn" data-act="play-claim">' + (claimed ? 'Claim again' : 'Claim') + '</button>' : '') +
        (g.alive[me] && claimed && unshared.length ? '<button class="btn" data-act="play-share">Share info</button>' : '') +
        (g.alive[me] && !g.day.nominators.includes(me) ? '<button class="btn" data-act="play-mode" data-m="nominate">Nominate</button>' : '') +
        (amSlayer && !P.slayed ? '<button class="btn" data-act="play-mode" data-m="slay">Slay</button>' : '') +
        (SRC.online && v.done && v.done[me] ? '<span class="small muted" style="align-self:center">Waiting for the others…</span>' : (!SRC.online && !P.tutorial && P.timer ? '<button class="btn warm timed" data-act="play-end">End day<span id="dayTmr" class="daytmr"></span></button>' : '<button class="btn warm" data-act="play-end">End day</button>')) + '</div>';
    }
    // feed: public log + my private notes, oldest first
    const feed = [];
    let lastT = 0;
    const merged = g.pub.map((x, i) => ({ t: x.t, o: 0, i, x, pub: true })).concat(v.me.priv.map((x, i) => ({ t: x.t, o: 1, i, x, pub: false })));
    merged.sort((a, b) => a.t - b.t || a.o - b.o || a.i - b.i);
    for (const m of merged) {
      if (m.t !== lastT) { feed.push('<div class="f sys">' + phaseLabel(m.t) + '</div>'); lastT = m.t; }
      if (m.pub && (m.x.kind === 'dusk' || (m.x.kind === 'dawn' && false))) continue;
      feed.push('<div class="f ' + (m.pub ? '' : 'priv') + '">' + esc(m.x.text) + '</div>');
    }
    // update only the parts that changed, so a tap is never lost to a re-render
    const root = $('#v-play');
    // the table from your chair: the Town Square in the middle, your character sheet in front of you,
    // the Storyteller's prompts and your notes beside it
    if (!root.querySelector('#pCard')) {
      // phone: one column (circle, sheet, prompt, notes); laptop and phone sideways: the circle fills
      // the height on the left, sheet + prompt + notes beside it
      root.innerHTML = '<div class="split show-circle"><div class="ringcol"><div id="pRing" style="display:contents"></div></div>' +
        '<div class="side playside"><div id="pCard"></div><div id="pAct" style="display:contents"></div><div class="scroll grow feed" id="feed"></div></div></div>';
    }
    root.classList.toggle('is-night', !over && g.stage === 'night');
    const put = (id, html) => { const el = document.getElementById(id); if (el._h !== html) { el.innerHTML = html; el._h = html; return true; } return false; };
    // the notes stay scrolled to the newest line, also when the prompt above them changes height
    const fd = $('#feed'), atEnd = !fd._h || fd.scrollHeight - fd.scrollTop - fd.clientHeight < 12;
    put('pCard', card);
    const picking = !over && ((g.stage === 'night' && v.pending) || (g.stage !== 'night' && !g.day.vote && P.mode));
    patchRing(document.getElementById('pRing'), ringParts({ n: g.n, tokens, center, act: 'pseat', me, sky: true, hand: !over && g.day && g.day.vote ? g.day.vote.on : -1, cls: (over ? '' : g.stage === 'night' ? 'night' : 'day') + (picking ? ' picking' : '') }));
    put('pAct', act);
    if (document.getElementById('dayTmr')) { tmrLast = 0; timerTick(); }
    // the notes only ever grow during a game: add the new lines instead of rewriting them all
    let fch = false;
    const ol = fd._lines;
    if (ol && feed.length >= ol.length && ol.every((x, i) => x === feed[i])) {
      if (feed.length > ol.length) { fd.insertAdjacentHTML('beforeend', feed.slice(ol.length).join('')); fch = true; }
    } else { fd.innerHTML = feed.join(''); fch = true; }
    fd._lines = feed; fd._h = 1;
    if (fch || atEnd) { fd.scrollTop = fd.scrollHeight; requestAnimationFrame(() => { fd.scrollTop = fd.scrollHeight; }); }
    fxDrive(SRC, SRC.online ? 'on:' + (ON.snap.code || '') : 'local:' + P.fxId);
  }
  // ------------------------------------------------------------------ online room (shared _online layer)
  const ONKEY = 'clocktower:online';
  const kitRoom = () => { try { return !!localStorage.getItem('online.clocktower'); } catch (e) { return false; } };
  function onLib() { return window.CTOnlineLib || null; }
  function onOpen() {
    if (ON) return ON;
    const lib = onLib();
    if (!lib) { toast('Online is still loading. Try again.'); return null; }
    const room = lib.createOnline({ game: CT.onlineGame, gameId: 'clocktower', botDelayMs: 700 });
    ON = { room, snap: null, ui: { sel: [], mode: null, hist: [], slayed: false } };
    if (CO()) CO().closeOffer();   // "New to Clocktower?" stayed over the lobby and could cover Start game
    let prev = null;
    room.on('change', snap => {
      if (!ON || ON.room !== room) return;   // (a room we left, while already asking for the next one)
      if (snap.status === 'none' && ON.wait) return;   // still joining or coming back: no room yet, not "gone"
      const p = prev && prev.pub;
      if (p && snap.pub && p.stage === 'day' && snap.pub.stage !== 'day' && myOdds && !myOdds.error) ON.ui.hist.push({ t: p.t, p: myOdds.pDemon.slice() });
      prev = snap; ON.snap = snap;
      if (snap.status === 'closed' || snap.status === 'left' || snap.status === 'none') { if (snap.status === 'closed' && PF()) PF().cancel('online'); onDrop(snap.status === 'closed' ? 'The room was closed.' : ''); return; }
      if (state.tab === 'play') renderPlay();
      if (snap.pub && snap.mine) requestMine();
    });
    room.on('error', msg => toast(typeof msg === 'string' ? msg : (msg && msg.message) || 'Online error.'));
    return ON;
  }
  function onDrop(msg) {
    try { localStorage.removeItem(ONKEY); } catch (e) { /* ignore */ }
    ON = null; myOdds = null; myOddsKey = '';
    if (msg) toast(msg);
    if (state.tab === 'play') renderPlay();
  }
  function onName() { const el = $('#onName'); const n = (el ? el.value : state.playSetup.name || '').trim().slice(0, 14); state.playSetup.name = n; save(); return n; }
  // My stats, today's Daily game and the rules, under Play vs computers
  function kitRow() {
    const pf = PF();
    let h = '';
    if (pf) {
      let done = false; try { done = pf.daily.played(); } catch (e) { /* ignore */ }
      h += '<button class="btn pf-open" data-act="stats">' + pf.avatarSVG(pf.avatar, 22) + 'My stats</button>' +
        '<button class="btn" data-act="daily"' + (done ? ' aria-disabled="true"' : '') + '>' + (done ? 'Daily done' : 'Daily game') + '</button>';
    }
    if (CO() && CC) h += '<button class="btn" data-act="rules">Rules</button>';
    return h ? '<div class="row kitrow">' + h + '</div>' : '';
  }
  function renderLobby() {
    $('#v-play').classList.remove('is-night');
    const s = ON && ON.snap;
    let h = '<div class="scroll grow"><div class="panel" style="max-width:520px;margin:0 auto;display:flex;flex-direction:column;gap:12px">';
    if (!s || s.status === 'joining' || !s.seats) {
      h += '<div class="row"><span class="grow">Connecting</span><span class="dots"><i></i><i></i><i></i></span></div><button class="btn" data-act="on-leave">Cancel</button>';
    } else {
      h += '<div class="small muted">Room code</div><div style="font-size:40px;font-weight:800;letter-spacing:.18em">' + esc(s.code || '') + '</div>' +
        '<div class="small muted">Friends open this page, tap Play, and join with the code. Empty seats become computers.</div><div class="list">';
      s.seats.forEach((x, i) => {
        const kind = x.kind === 'empty' ? 'Empty' : x.kind === 'computer' ? 'Computer' : (x.name || 'Player');
        h += '<div class="li"><span class="grow"><b>' + esc(kind) + '</b>' + (i === s.mySeat ? ' <span class="tiny muted">you</span>' : '') + (x.isHost ? ' <span class="tiny muted">host</span>' : '') + (x.kind === 'human' && !x.online && i !== s.mySeat ? ' <span class="tiny c-D">offline</span>' : '') + '</span>' +
          (s.isHost && x.kind !== 'human' ? '<button class="btn small" data-act="on-seat" data-i="' + i + '" data-k="' + (x.kind === 'empty' ? 'computer' : 'empty') + '">' + (x.kind === 'empty' ? 'Make computer' : 'Open seat') + '</button>' : '') + '</div>';
      });
      h += '</div>' + (s.isHost ? '<button class="btn primary" data-act="on-start">Start game</button>' : '<div class="small muted">Waiting for the host to start…</div>') +
        '<button class="btn" data-act="on-leave">Leave room</button>';
    }
    $('#v-play').innerHTML = h + '</div></div>';
  }
  async function onCreate() {
    const name = onName() || 'Host';
    const o = onOpen(); if (!o) return;
    renderLobby();
    const n = state.playSetup.n;
    const r = await o.room.createRoom({ name, seats: ['human'].concat(Array(n - 1).fill('empty')), options: { level: state.playSetup.level } });
    if (!r.ok) { onDrop(r.message || 'Could not create the room.'); return; }
    try { localStorage.setItem(ONKEY, '1'); } catch (e) { /* ignore */ }
  }
  async function onJoin() {
    const el = $('#onCode'); const code = (el ? el.value : '').trim().toUpperCase();
    if (!/^([0-9]{2}|[A-Z0-9]{4,8})$/.test(code)) { toast('Type the room code.'); return; }
    const name = onName() || 'Guest';
    const o = onOpen(); if (!o) return;
    renderLobby();
    o.wait = 'join';
    const r = await o.room.joinRoom(code, name);
    o.wait = '';
    if (!r.ok) { if (ON === o || !r.left) onDrop(r.left ? '' : r.message || 'Could not join.'); return; }   // left = went away before the host answered
    try { localStorage.setItem(ONKEY, '1'); } catch (e) { /* ignore */ }
  }
  async function onResume() {
    let flag = null; try { flag = localStorage.getItem(ONKEY); } catch (e) { /* ignore */ }
    if (!flag && !kitRoom()) return;   // a reload without internet dropped our own mark, but the kit kept the room: try it again
    const o = onOpen(); if (!o) return;
    o.wait = 'resume';
    const back = await o.room.resume();
    o.wait = '';
    if (!back) { if (ON === o) onDrop(''); return; }
    try { localStorage.setItem(ONKEY, '1'); } catch (e) { /* ignore */ }
  }
  window.addEventListener('ct-online-ready', () => { onResume(); });
  if (onLib()) onResume();
  // "Find players": lists waiting rooms (a list-only room object, so nothing changes until Join is pressed).
  let finder = null;
  function addFind() {
    const lib = onLib(); if (!lib || !lib.findPlayers) return;
    lib.findPlayers({ online: () => (ON ? ON.room : (finder = finder || lib.createOnline({ game: CT.onlineGame, gameId: 'clocktower' }))), code: '#onCode', join: '[data-act="on-join"]', create: '[data-act="on-create"]' });
  }
  if (onLib()) addFind(); else window.addEventListener('ct-online-ready', addFind, { once: true });

  // ------------------------------------------------------------------ the story of the game (after Game over)
  // What the Storyteller saw: everyone's real character, then night by night who was poisoned, protected
  // and attacked, which info was true or false, and day by day the nominations and executions.
  function storyHTML(v) {
    const N = i => '<b>' + esc(v.names[i]) + '</b>';
    const R = i => '<span class="c-' + rtype(v.roles[i]) + '">' + rname(v.roles[i]) + '</span>';
    let h = '<div class="story-cast">' + v.roles.map((r, i) => '<span class="sc">' + ctok(r) + '<span>' + N(i) + '<br>' + R(i) +
      (v.thinks && v.thinks[i] && v.thinks[i] !== r && r === 'drunk' ? '<span class="tiny muted"> (thought ' + rname(v.thinks[i]) + ')</span>' : '') + '</span></span>').join('') + '</div>';
    const by = {};
    const add = (t, line) => { (by[t] = by[t] || []).push(line); };
    for (const x of v.grim || []) {
      if (x.kind === 'poison') add(x.t, N(x.seat) + ' poisoned ' + N(x.target) + '.');
      else if (x.kind === 'protect') add(x.t, N(x.seat) + ' protected ' + N(x.target) + (x.ok ? '.' : ' (no effect: ' + (v.roles[x.seat] === 'drunk' ? 'the Drunk' : 'poisoned') + ').'));
      else if (x.kind === 'attack') {
        const r = { killed: x.hit !== x.target ? 'it bounced off the Mayor to ' + N(x.hit) + ', who died.' : N(x.hit) + ' died.', monk: N(x.hit) + ' was safe (Monk).', soldier: N(x.hit) + ' was safe (Soldier).', poisoned: 'no effect (poisoned).', dead: 'they were already dead.', self: 'the Imp killed themself.' }[x.res] || '';
        add(x.t, N(x.seat) + ' attacked ' + N(x.target) + ': ' + r);
      } else if (x.kind === 'star') add(x.t, N(x.seat) + ' became the Imp' + (x.how === 'pass' ? ' (the star was passed).' : ' (Scarlet Woman).'));
      else if (x.kind === 'info') add(x.t, '<span class="' + (x.ok ? '' : 'c-D') + '">' + N(x.seat) + ' (' + rname(x.role) + '): ' + esc(x.text) + (x.ok ? '' : ' <b>False</b>: ' + (x.drunk ? 'the Drunk.' : 'poisoned.')) + '</span>');
    }
    for (const p of v.pub) {
      if (p.kind === 'tally') add(p.t, esc(v.names[p.on]) + ': ' + p.yes + ' vote' + (p.yes === 1 ? '' : 's') + (p.voters && p.voters.length ? ' <span class="muted">(' + p.voters.map(i => esc(v.names[i])).join(', ') + ')</span>' : '') + '.');
      else if (p.kind === 'exec') add(p.t, N(p.seat) + ', the ' + R(p.seat) + ', was executed' + (p.virgin ? ' (Virgin).' : '.'));
      else if (p.kind === 'slaydeath') add(p.t, N(p.seat) + ', the ' + R(p.seat) + ', was slain.');
      else if (p.kind === 'slay') add(p.t, N(p.by) + ' tried to slay ' + N(p.on) + '.');
      else if (p.kind === 'end') add(p.t, '<b>' + esc(p.text) + '</b>');
    }
    const ts = Object.keys(by).map(Number).sort((a, b) => a - b);
    for (const t of ts) h += '<div class="phase-h">' + phaseLabel(t) + '</div><div class="list story">' + by[t].map(l => '<div class="li small">' + l + '</div>').join('') + '</div>';
    return h;
  }

  function myUnshared(v) {
    const me = v.me.seat;
    return v.me.priv.filter(p => p.kind === 'info' && p.data && p.data.kind !== 'spy' && !v.shared.some(y => y.giver === me && y.kind === p.data.kind && y.t === p.data.t)).map(p => Object.assign({}, p.data));
  }

  // ------------------------------------------------------------------ STORYTELLER / GRIMOIRE
  function stRoles() { return rolesOf(state.st.script); }
  function stCounts() { const st = state.st; return adjustedCounts(st.n, st.chosen, st.gf); }
  function renderSt() {
    const st = state.st;
    const views = [['setup', 'Setup'], ['night', 'Night'], ['grim', 'Grimoire']];
    let h = '<div class="row">' + seg('st-view', views, st.view) + '<span class="grow"></span></div>';
    let main = '';
    if (st.view === 'setup') main = stSetupHTML();
    else if (st.view === 'night') main = stNightHTML();
    else main = stGrimHTML();
    h += '<div class="split" style="flex:1;min-height:0"><div class="ringcol scroll" style="min-height:0">' + main + '</div>' +
      (st.view !== 'night' ? '<div class="side scroll phone-hide">' + stNightHTML() + '</div>' : '') + '</div>';
    $('#v-st').innerHTML = h;
  }
  function stSetupHTML() {
    const st = state.st, c = stCounts();
    const have = { T: 0, O: 0, M: 0, D: 0 };
    for (const id of st.chosen) have[rtype(id)]++;
    const chip = (t, l) => '<span class="count-chip ' + (have[t] === c[t] ? 'ok' : 'bad') + '">' + l + ' ' + have[t] + '/' + c[t] + '</span>';
    let h = '<div class="row" style="flex-wrap:wrap"><span class="grow">Players</span><div class="stepper"><button data-act="st-n" data-d="-1">−</button><span>' + st.n + '</span><button data-act="st-n" data-d="1">+</button></div></div>' +
      '<div class="row">' + seg('st-script', [['tb', 'Trouble Brewing'], ['bmr', 'Bad Moon'], ['snv', 'Sects']], st.script) + '</div>' +
      '<div class="row" style="flex-wrap:wrap;gap:6px">' + chip('T', 'Townsfolk') + chip('O', 'Outsiders') + chip('M', 'Minions') + chip('D', 'Demon') + helpBtn('counts') + '</div>' +
      (c.notes.length ? '<div class="small" style="color:var(--warm)">' + c.notes.map(esc).join(' · ') + '</div>' : '') +
      (st.chosen.includes('godfather') ? '<div class="row"><span class="grow small">Godfather changes Outsiders by</span>' + seg('st-gf', [['-1', '−1'], ['1', '+1']], st.gf) + '</div>' : '') +
      '<div class="row"><button class="btn" data-act="st-random">Random</button><button class="btn" data-act="st-clear">Clear</button><button class="btn primary grow" data-act="st-deal">Deal to seats</button></div>';
    for (const t of ['T', 'O', 'M', 'D']) {
      h += '<h2 class="sec" style="margin-top:4px">' + TYPE_NAME[t] + '</h2><div class="rolegrid">' + stRoles().filter(r => r.type === t).map(r =>
        '<button class="rolebtn ' + (st.chosen.includes(r.id) ? 'on' : '') + '" data-act="st-toggle" data-id="' + r.id + '"><span class="ic c-' + t + '">' + icon(r.id) + '</span>' + r.name + '</button>').join('') + '</div>';
    }
    return '<div style="display:flex;flex-direction:column;gap:10px">' + h + '</div>';
  }
  function stNightHTML() {
    const st = state.st;
    // The Drunk (and Lunatic) wake as the role they think they are, so add those roles to the order.
    const thinks = st.seats ? st.seats.map(s => s.thinks).filter(Boolean) : [];
    const steps = nightOrder(st.chosen.concat(thinks), st.first, st.n);
    const who = id => (st.seats ? st.seats.map((s, i) => (s.role === id ? stName(i) : s.thinks === id ? stName(i) + ' (' + rname(s.role) + ')' : null)).filter(Boolean).join(', ') : '');
    let h = '<div class="row">' + seg('st-first', [['1', 'First night'], ['0', 'Other nights']], st.first ? '1' : '0') + '</div>';
    if (!st.chosen.length) return h + '<div class="muted small">Pick roles in Setup to see the night order.</div>';
    h += '<div class="list" style="gap:4px">' + steps.map((s, i) => '<div class="step"><span class="num">' + (i + 1) + '</span><span class="ic c-' + (s.marker ? 'M' : s.type) + '">' + icon(s.id) + '</span><div class="grow"><b>' + esc(s.name) + '</b>' + (who(s.id) ? ' <span class="tiny muted">' + esc(who(s.id)) + '</span>' : '') + '<div class="small muted">' + esc(s.text) + '</div></div></div>').join('') + '</div>';
    if (!steps.length) h += '<div class="muted small">Nobody wakes.</div>';
    return '<div style="display:flex;flex-direction:column;gap:10px">' + h + '</div>';
  }
  function stName(i) { return state.st.names && state.st.names[i] ? state.st.names[i] : NAMES[i]; }
  function stGrimHTML() {
    const st = state.st;
    if (!st.seats) return '<div class="muted small" style="padding:8px">Deal roles in Setup first.</div>';
    const tokens = st.seats.map((s, i) => ({
      seat: i, type: rtype(s.role), ic: icon(s.role), name: stName(i), cl: rname(s.role) + (s.thinks ? '\n→ ' + rname(s.thinks) : ''),
      cls: s.dead ? 'dead' : '', dead: s.dead, extra: (s.dead && !s.ghost ? '' : (s.dead ? '<span class="ghost"></span>' : '')) + '', rems: s.rem.length ? s.rem.map(remTok).join('') : '',
    }));
    // the three bluffs, shown as character tokens the way the Storyteller shows them to the Demon
    const center = '<div class="lbl">Bluffs</div><div class="bluffs">' + st.bluffs.map(id => '<span class="bt">' + ctok(id) + esc(rname(id)) + '</span>').join('') + '</div>';
    return '<div class="grimcol">' + ring({ n: st.seats.length, tokens, center, act: 'gseat', cls: 'grim', box: 'grimbox', oval: true }) + '<div class="small muted grimhint">Tap a seat for reminders, death and role changes.</div></div>';
  }
  // a reminder token: its character's symbol plus the word ("Poisoner: Poisoned" -> poison symbol, "Poisoned")
  function remTok(lab) {
    const k = lab.indexOf(': ');
    const r = k > 0 ? Object.values(ROLES).find(x => x.name === lab.slice(0, k)) : null;
    return '<span class="rem" title="' + esc(lab) + '">' + (r ? '<i class="c-' + r.type + '">' + icon(r.id) + '</i>' + esc(lab.slice(k + 2)) : esc(lab)) + '</span>';
  }
  function stRandom() {
    const st = state.st;
    const sh = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const R = stRoles();
    const demons = sh(R.filter(r => r.type === 'D')).slice(0, 1).map(r => r.id);
    const base = adjustedCounts(st.n, [], st.gf);
    const minions = sh(R.filter(r => r.type === 'M')).slice(0, base.M).map(r => r.id);
    st.gf = Math.random() < 0.5 ? -1 : 1;
    const c = adjustedCounts(st.n, demons.concat(minions), st.gf);
    const outs = sh(R.filter(r => r.type === 'O')).slice(0, c.O).map(r => r.id);
    const tfs = sh(R.filter(r => r.type === 'T')).slice(0, c.T).map(r => r.id);
    st.chosen = demons.concat(minions, outs, tfs);
  }
  function stDeal() {
    const st = state.st, c = stCounts();
    const have = { T: 0, O: 0, M: 0, D: 0 };
    for (const id of st.chosen) have[rtype(id)]++;
    if (['T', 'O', 'M', 'D'].some(t => have[t] !== c[t])) { toast('Counts don\'t match yet.'); return; }
    const a = st.chosen.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    const R = stRoles();
    const notIn = R.filter(r => (r.type === 'T') && !st.chosen.includes(r.id)).map(r => r.id);
    st.seats = a.map(id => {
      let thinks = null;
      if (id === 'drunk') thinks = notIn[Math.floor(Math.random() * notIn.length)];
      if (id === 'lunatic') thinks = st.chosen.find(x => rtype(x) === 'D');
      return { role: id, thinks, dead: false, ghost: true, rem: [] };
    });
    const pool = R.filter(r => (r.type === 'T' || r.type === 'O') && !st.chosen.includes(r.id) && !st.seats.some(s => s.thinks === r.id) && r.id !== 'drunk').map(r => r.id);
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    st.bluffs = pool.slice(0, 3);
    st.names = state.nb.n === st.n ? state.nb.names.slice() : NAMES.slice(0, st.n);
    st.view = 'grim';
  }

  // ------------------------------------------------------------------ ROLES
  function renderRoles() {
    const q = (state.rolesQ || '').toLowerCase();
    let h = '<div class="row" style="flex-wrap:wrap">' + seg('roles-script', [['tb', 'Trouble Brewing'], ['bmr', 'Bad Moon'], ['snv', 'Sects']], state.rolesScript) + '</div>' +
      '<input type="text" id="rolesQ" placeholder="Search roles" value="' + esc(state.rolesQ) + '" autocomplete="off">';
    let body = '';
    for (const t of ['T', 'O', 'M', 'D']) {
      const rs = rolesOf(state.rolesScript, t).filter(r => !q || r.name.toLowerCase().includes(q) || r.ability.toLowerCase().includes(q));
      if (!rs.length) continue;
      body += '<div class="phase-h">' + TYPE_NAME[t] + (t === 'O' || t === 'M' ? 's' : '') + '</div><div class="rolesgrid list">' + rs.map(r =>
        '<div class="li"><span class="ic c-' + t + '" style="width:32px;height:32px">' + icon(r.id) + '</span><div class="grow"><div class="ttl">' + r.name + '</div><div class="small muted">' + esc(r.ability) + '</div></div></div>').join('') + '</div>';
    }
    $('#v-roles').innerHTML = h + '<div class="scroll grow">' + (body || '<div class="muted">No match.</div>') + '</div>';
  }

  // ------------------------------------------------------------------ sheets
  let sheet = null; // { title, body(), foot() }
  // Back goes where you just were: each sheet (and each help page over it) is a history entry,
  // and so is each tab change
  let sheetDepth = 0, skipPop = 0;
  function histPush(o) { try { history.pushState(o, ''); } catch (e) { /* ignore */ } }
  // the Rules sheet and My stats (shared kits) are closed by Back too, so each holds one history entry: the profile kit
  // adds it (Profile.backStep), unless a sheet was open under them, which hands its entry over (returned as true)
  function kitHist() {
    const had = sheet ? sheetDepth : 0;
    closeSheet(); sheetDepth = 0;
    if (had > 1) { skipPop++; try { history.go(-(had - 1)); } catch (e) { skipPop--; } } else if (!had && !PF()) histPush({ ct: 'kit' });
    return had > 0;
  }
  function openSheet(s) { if (!sheet || s.prev) { histPush({ ct: 'sheet' }); sheetDepth++; } sheet = s; drawSheet(); }
  function closeSheet() { sheet = null; $('#sheetRoot').innerHTML = ''; }
  // closed by a button, a tap outside or Escape: drop its history entries too
  function dismissSheet() {
    closeSheet();
    if (sheetDepth > 0) { skipPop++; const d = sheetDepth; sheetDepth = 0; try { history.go(-d); } catch (e) { skipPop--; } }
  }
  function drawSheet() {
    if (!sheet) return;
    const old = document.querySelector('.sh-body');
    const st = old ? old.scrollTop : 0;
    const fresh = !old;
    $('#sheetRoot').innerHTML = '<div class="sheet-wrap" data-act="sheet-bg"' + (fresh ? '' : ' style="animation:none"') + '><div class="sheet" role="dialog" aria-modal="true"' + (fresh ? '' : ' style="animation:none"') + '><div class="sh-head"><h3>' + sheet.title + '</h3><button class="iconbtn" data-act="sheet-close" aria-label="Close">' + xIcon + '</button></div><div class="sh-body">' + sheet.body() + '</div>' + (sheet.foot ? '<div class="sh-foot">' + sheet.foot() + '</div>' : '') + '</div></div>';
    const fxSlot = document.getElementById('fxSlot'); if (fxSlot && FXL) FXL.renderSettings(fxSlot);
    const nb = document.querySelector('.sh-body'); if (nb) nb.scrollTop = st;
  }

  function seatChips(k, val, multi, opts) {
    const nb = (opts && opts.names) ? null : state.nb;
    const names = (opts && opts.names) || nb.names;
    const dead = opts && opts.dead ? opts.dead : (nb ? nbDead(nb) : []);
    return '<div class="chips">' + names.map((nm, i) => {
      const on = multi ? (val || []).includes(i) : val === i;
      return '<button class="chip ' + (on ? 'on' : '') + (dead[i] ? ' dead' : '') + '" data-act="f-set" data-k="' + k + '" data-v="' + i + '" data-multi="' + (multi ? 1 : 0) + '">' + esc(nm) + '</button>';
    }).join('') + '</div>';
  }
  function roleChips(k, val, list) {
    return '<div class="chips">' + list.map(r => '<button class="chip ' + (val === r.id ? 'on' : '') + '" data-act="f-set" data-k="' + k + '" data-v="' + r.id + '" data-str="1"><span class="ic c-' + r.type + '">' + icon(r.id) + '</span>' + r.name + '</button>').join('') + '</div>';
  }
  const fld = (label, inner, help) => '<label class="fld"><span class="row">' + label + (help ? ' ' + helpBtn(help) : '') + '</span>' + inner + '</label>';
  const fldDiv = (label, inner, help) => '<div class="fld" style="display:flex;flex-direction:column;gap:6px;font-size:13px;color:var(--muted);font-weight:600"><span class="row">' + label + (help ? ' ' + helpBtn(help) : '') + '</span>' + inner + '</div>';
  const numStep = (k, v, max) => '<div class="stepper"><button data-act="f-num" data-k="' + k + '" data-d="-1">−</button><span>' + v + '</span><button data-act="f-num" data-k="' + k + '" data-d="1" data-max="' + max + '">+</button></div>';
  const phaseStep = (k, v) => '<div class="stepper"><button data-act="f-phase" data-k="' + k + '" data-d="-1">‹</button><span>' + phaseLabel(v) + '</span><button data-act="f-phase" data-k="' + k + '" data-d="1">›</button></div>';

  let F = null; // current form values
  function openForm(kind, preset) {
    const nb = state.nb;
    if (kind === 'nom') {
      const t = isNight(nb.t) ? nb.t + 1 : nb.t;
      F = Object.assign({ kind, by: null, on: null, voters: [], exec: false, t }, preset);
      openSheet({ title: 'Nomination', body: formBody, foot: () => '<button class="btn" data-act="sheet-close">Cancel</button><button class="btn primary" data-act="f-save">Save</button>' });
    } else if (kind === 'death') {
      F = Object.assign({ kind, seat: null, how: isNight(nb.t) ? 'night' : 'exec', t: nb.t }, preset);
      openSheet({ title: 'Death', body: formBody, foot: () => '<button class="btn" data-act="sheet-close">Cancel</button><button class="btn primary" data-act="f-save">Save</button>' });
    } else {
      const giver = preset && preset.giver != null ? preset.giver : nb.me;
      const c = nb.claims[giver];
      F = Object.assign({ kind: 'info', giver, ik: INFO_KINDS.includes(c) ? c : null, t: nb.t, a: null, b: null, shown: null, count: 0, yes: true, seat: null, none: false, died: false, executed: false }, preset);
      fixInfoT();
      openSheet({ title: 'Info', body: formBody, foot: () => '<button class="btn" data-act="sheet-close">Cancel</button><button class="btn primary" data-act="f-save">Save</button>' });
    }
  }
  function fixInfoT() {
    if (!F || F.kind !== 'info' || !F.ik) return;
    if (FIRST_ONLY.has(F.ik)) F.t = 1;
    else if (DAY_KINDS.has(F.ik)) { if (isNight(F.t)) F.t = F.t + 1; }
    else if (!isNight(F.t)) F.t = F.t - 1;
    if (F.ik === 'undertaker' && F.t < 3) F.t = 3;
  }
  function formBody() {
    const nb = state.nb;
    if (F.kind === 'nom') {
      return fldDiv('When', phaseStep('t', F.t)) + fldDiv('Who nominated', seatChips('by', F.by)) + fldDiv('Who was nominated', seatChips('on', F.on)) +
        fldDiv('Who voted yes (' + F.voters.length + ')', seatChips('voters', F.voters, true), 'vote') +
        '<div class="row"><span class="grow">Executed</span>' + sw('f-bool', F.exec, 'data-k="exec"') + '</div>';
    }
    if (F.kind === 'death') {
      return fldDiv('Who died', seatChips('seat', F.seat)) + fldDiv('How', seg('f-seg', [['exec', 'Executed'], ['night', 'Night'], ['slayer', 'Slayer'], ['other', 'Other']], F.how).replace(/data-act="f-seg"/g, 'data-act="f-seg" data-k="how"')) + fldDiv('When', phaseStep('t', F.t));
    }
    let h = fldDiv('From', seatChips('giver', F.giver));
    h += fldDiv('Their role', roleChips('ik', F.ik, INFO_KINDS.map(id => ROLES[id])));
    if (!F.ik) return h;
    if (!FIRST_ONLY.has(F.ik)) h += fldDiv('When', phaseStep('t', F.t));
    const typeList = { washerwoman: 'T', librarian: 'O', investigator: 'M' }[F.ik];
    if (typeList) {
      if (F.ik === 'librarian') h += '<div class="row"><span class="grow">No Outsiders in play</span>' + sw('f-bool', F.none, 'data-k="none"') + '</div>';
      if (!(F.ik === 'librarian' && F.none)) {
        h += fldDiv('Two players', seatChips('pair', [F.a, F.b].filter(x => x != null), true));
        h += fldDiv('Shown role', roleChips('shown', F.shown, TB.filter(r => r.type === typeList)));
      }
    } else if (F.ik === 'chef') h += fldDiv('Evil pairs', numStep('count', F.count, 4));
    else if (F.ik === 'empath') h += fldDiv('Evil neighbours', numStep('count', F.count, 2));
    else if (F.ik === 'fortuneteller') {
      h += fldDiv('Two players', seatChips('pair', [F.a, F.b].filter(x => x != null), true));
      h += fldDiv('Answer', seg('f-seg', [['1', 'Yes'], ['0', 'No']], F.yes ? '1' : '0').replace(/data-act="f-seg"/g, 'data-act="f-seg" data-k="yes"'));
    } else if (F.ik === 'undertaker' || F.ik === 'ravenkeeper') {
      h += fldDiv(F.ik === 'undertaker' ? 'Executed player' : 'Player picked', seatChips('seat', F.seat));
      h += fldDiv('Shown role', roleChips('shown', F.shown, TB));
    } else if (F.ik === 'slayer') {
      h += fldDiv('Shot at', seatChips('seat', F.seat));
      h += '<div class="row"><span class="grow">They died</span>' + sw('f-bool', F.died, 'data-k="died"') + '</div>';
    } else if (F.ik === 'virgin') {
      h += fldDiv('Nominated by', seatChips('seat', F.seat));
      h += '<div class="row"><span class="grow">Nominator executed at once</span>' + sw('f-bool', F.executed, 'data-k="executed"') + '</div>';
    }
    return h;
  }
  function saveForm() {
    const nb = state.nb;
    const id = () => nb.nextId++;
    const snap = JSON.stringify(nb);
    if (F.kind === 'nom') {
      if (F.by == null || F.on == null) return toast('Pick who nominated whom.');
      const nid = id();
      nb.noms.push({ id: nid, t: F.t, by: F.by, on: F.on, voters: F.voters.slice().sort((a, b) => a - b), exec: F.exec });
      if (F.exec) nb.deaths.push({ id: id(), seat: F.on, t: F.t, how: 'exec', nomId: nid });
    } else if (F.kind === 'death') {
      if (F.seat == null) return toast('Pick who died.');
      nb.deaths.push({ id: id(), seat: F.seat, t: F.t, how: F.how });
    } else {
      if (!F.ik) return toast('Pick their role.');
      const x = { id: id(), giver: F.giver, kind: F.ik, t: F.t };
      const typeList = { washerwoman: 1, librarian: 1, investigator: 1, fortuneteller: 1 }[F.ik];
      if (F.ik === 'librarian' && F.none) x.none = true;
      else if (typeList) {
        if (F.a == null || F.b == null) return toast('Pick two players.');
        x.a = F.a; x.b = F.b;
        if (F.ik === 'fortuneteller') x.yes = !!F.yes;
        else { if (!F.shown) return toast('Pick the shown role.'); x.shown = F.shown; }
      }
      if (F.ik === 'chef' || F.ik === 'empath') x.count = F.count;
      if (F.ik === 'undertaker' || F.ik === 'ravenkeeper') { if (F.seat == null || !F.shown) return toast('Pick the player and role.'); x.seat = F.seat; x.shown = F.shown; }
      if (F.ik === 'slayer') { if (F.seat == null) return toast('Pick who was shot.'); x.seat = F.seat; x.died = !!F.died; }
      if (F.ik === 'virgin') { if (F.seat == null) return toast('Pick the nominator.'); x.seat = F.seat; x.executed = !!F.executed; }
      nb.infos.push(x);
      if (!nb.claims[F.giver]) nb.claims[F.giver] = F.ik;
      const dead = nbDead(nb);
      if (F.ik === 'slayer' && x.died && !dead[x.seat]) nb.deaths.push({ id: id(), seat: x.seat, t: x.t, how: 'slayer', infoId: x.id });
      if (F.ik === 'virgin' && x.executed && !dead[x.seat]) nb.deaths.push({ id: id(), seat: x.seat, t: x.t, how: 'exec', infoId: x.id });
    }
    dismissSheet(); save(); render();
    toast('Saved.', () => { state.nb = JSON.parse(snap); save(); render(); });
  }

  // seat sheet (notebook)
  let seatOpen = -1;
  function seatSheet(i) {
    seatOpen = i;
    openSheet({
      title: esc(state.nb.names[i]),
      body: () => {
        const nb = state.nb, d = nbDead(nb)[i];
        const c = nb.claims[i];
        const myInfos = nb.infos.filter(x => x.giver === i);
        let h = '<div class="row"><span class="grow">This is me</span>' + sw('s-me', nb.me === i) + '</div>';
        h += fldDiv('Sure about them', seg('s-sure', [['', 'Not sure'], ['good', 'Good'], ['evil', 'Evil']], nb.sure[i] || ''), 'sure');
        h += '<div class="row"><span class="grow">' + (d ? 'Died ' + phaseLabel(d.t) + ({ exec: ' (executed)', night: ' (night)', slayer: ' (Slayer)', other: '' }[d.how] || '') : 'Alive') + '</span>' +
          (d ? '<button class="btn small" data-act="s-undead">Undo death</button>' : '<button class="btn small" data-act="s-dead">Mark dead</button>') + '</div>';
        h += '<div class="row"><span class="grow fld" style="color:var(--muted);font-size:13px;font-weight:600">Info from them</span>' + (INFO_KINDS.includes(c) ? '<button class="btn small" data-act="s-info">' + plus() + 'Add</button>' : '') + '</div>';
        if (myInfos.length) h += '<div class="list">' + myInfos.map(x => '<div class="li"><span class="grow small">' + phaseLabel(x.t) + ': ' + esc(infoText(nb, x)) + '</span></div>').join('') + '</div>';
        h += fldDiv('Claim', '<div class="rolegrid">' + TB.map(r => {
          const used = nb.claims.some((x, j) => x === r.id && j !== i);
          return '<button class="rolebtn ' + (c === r.id ? 'on' : '') + (used ? ' used' : '') + '" data-act="s-claim" data-id="' + r.id + '"><span class="ic c-' + r.type + '">' + icon(r.id) + '</span>' + r.name + '</button>';
        }).join('') + '</div>');
        h += fld('Name', '<input type="text" id="seatName" value="' + esc(nb.names[i]) + '" maxlength="14" autocomplete="off">');
        h += fld('Notes', '<textarea id="seatNote" maxlength="400">' + esc(nb.notes[i] || '') + '</textarea>');
        return h;
      },
    });
  }

  // grimoire seat sheet
  function gseatSheet(i) {
    openSheet({
      title: esc(stName(i)),
      body: () => {
        const st = state.st, s = st.seats[i];
        const inPlay = st.seats.map(x => x.role);
        const rems = [];
        for (const id of inPlay) for (const r of (ROLES[id].remind || [])) rems.push([id, r]);
        let h = '<div class="row"><span class="grow">Dead</span>' + sw('g-dead', s.dead) + '</div>';
        if (s.dead) h += '<div class="row"><span class="grow">Vote used</span>' + sw('g-ghost', !s.ghost) + '</div>';
        h += fldDiv('Reminders', '<div class="chips">' + rems.map(([id, r]) => { const lab = rname(id) + ': ' + r; return '<button class="chip ' + (s.rem.includes(lab) ? 'on' : '') + '" data-act="g-rem" data-v="' + esc(lab) + '"><span class="ic c-' + rtype(id) + '">' + icon(id) + '</span>' + esc(r) + '</button>'; }).join('') + '</div>');
        h += fldDiv('Role', '<div class="rolegrid">' + stRoles().map(r => '<button class="rolebtn ' + (s.role === r.id ? 'on' : '') + '" data-act="g-role" data-id="' + r.id + '"><span class="ic c-' + r.type + '">' + icon(r.id) + '</span>' + r.name + '</button>').join('') + '</div>');
        return h;
      },
    });
    gOpen = i;
  }
  let gOpen = -1;

  // settings
  function settingsSheet() {
    openSheet({
      title: 'Settings',
      body: () => {
        const nb = state.nb;
        let h = '';
        // a game in progress can be left from here (it otherwise only ends at Game over)
        if (ON && ON.snap && ON.snap.pub && !ON.snap.pub.winner) h += '<h2 class="sec">Play</h2><button class="btn danger" data-act="set-leave">Leave room</button>';
        else if (!ON && state.play && !state.play.g.winner) h += '<h2 class="sec">Play</h2><button class="btn danger" data-act="play-quit">Quit this game</button>' + (quitCounts() ? '<div class="tiny muted">Counts as a loss in My stats.</div>' : '');
        if (CO() && CC) h += '<h2 class="sec">Rules</h2><div class="row"><button class="btn grow" data-act="rules">Full rules</button><button class="btn grow" data-act="guided">Guided game</button></div>';
        const ps = state.playSetup;
        h += '<h2 class="sec">Play options</h2>';
        h += '<div class="row"><span class="grow">Computer speed</span>' + seg('set-speed', [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']], ps.speed || 'normal') + '</div>';
        h += '<div class="row"><span class="grow">Day timer ' + helpBtn('timer') + '</span>' + seg('set-timer', B.TIMERS.map(m => [m, m ? m + ' min' : 'Off']), ps.timer || 0) + '</div>';
        h += '<h2 class="sec">Notebook</h2>';
        h += '<div class="row"><span class="grow">Players</span><div class="stepper"><button data-act="nb-n" data-d="-1">−</button><span>' + nb.n + '</span><button data-act="nb-n" data-d="1">+</button></div></div>';
        h += fldDiv('You are', seatChips('me', nb.me));
        h += '<div class="row"><span class="grow">I might be the Drunk ' + helpBtn('drunk') + '</span>' + sw('nb-drunk', nb.meMayBeDrunk) + '</div>';
        h += fldDiv('Names', '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:6px">' + nb.names.map((x, i) => '<input type="text" data-name="' + i + '" value="' + esc(x) + '" maxlength="14" autocomplete="off" aria-label="Seat ' + (i + 1) + ' name">').join('') + '</div>');
        h += '<h2 class="sec">Practice ' + helpBtn('practice') + '</h2><div class="row"><button class="btn grow" data-act="practice" data-lv="easy">Easy</button><button class="btn grow" data-act="practice" data-lv="medium">Medium</button><button class="btn grow" data-act="practice" data-lv="hard">Hard</button></div>';
        h += '<button class="btn danger" data-act="nb-new">New notebook</button>';
        if (FXL) h += '<h2 class="sec">Sound &amp; effects</h2><div id="fxSlot"></div>';
        h += '<div class="row small muted"><span class="grow">How strong are the computers?</span>' + helpBtn('strong') + '</div>';
        h += '<div class="tiny muted">Clocktower ' + BUILD + ' · fan-made, not affiliated with the game\'s publisher. Role text written in our own words.</div>';
        return h;
      },
    });
    gOpen = -1; seatOpen = -1;
    F = { kind: 'settings', me: state.nb.me };
  }

  function resizeNb(n) {
    const nb = state.nb;
    n = Math.max(5, Math.min(15, n));
    if (n === nb.n) return;
    const keep = i => i < n;
    nb.names = Array.from({ length: n }, (_, i) => nb.names[i] || NAMES[i]);
    nb.claims = Array.from({ length: n }, (_, i) => nb.claims[i] || null);
    nb.sure = Array.from({ length: n }, (_, i) => nb.sure[i] || null);
    nb.notes = Array.from({ length: n }, (_, i) => nb.notes[i] || '');
    nb.deaths = nb.deaths.filter(d => keep(d.seat));
    nb.noms = nb.noms.filter(x => keep(x.by) && keep(x.on)).map(x => Object.assign(x, { voters: x.voters.filter(keep) }));
    nb.infos = nb.infos.filter(x => keep(x.giver) && [x.a, x.b, x.seat].every(s => s == null || keep(s)));
    if (nb.me >= n) nb.me = 0;
    nb.n = n;
  }

  // practice puzzle: a computer game handed over as one good player's notebook
  function makePractice(lv) {
    const n = { easy: 7, medium: 9, hard: 11 }[lv] || 7;
    const days = { easy: 1, medium: 2, hard: 3 }[lv] || 1;
    for (let tries = 0; tries < 40; tries++) {
      let g = E.createGame({ n, seed: (Math.random() * 2 ** 31) | 0 });
      const ctx = { humans: new Set(), mem: {}, rng: Math.random, level: 'hard', oddsFor: () => null };
      let guard = 0;
      while (!g.winner && guard++ < 4000) {
        if (g.stage === 'day' && g.t === 2 * days) {
          // let everyone talk, then stop before nominations
          const r = B.step(g, ctx);
          const last = r.state.pub[r.state.pub.length - 1];
          if (!r.acted || !last || (last.kind !== 'claim' && last.kind !== 'share')) break;
          g = r.state; continue;
        }
        g = B.step(g, ctx).state;
      }
      if (g.winner || g.t !== 2 * days) continue;
      const goods = [...Array(n).keys()].filter(i => !g.evil[i] && g.alive[i] && g.roles[i] !== 'drunk');
      if (!goods.length) continue;
      const me = goods[Math.floor(Math.random() * goods.length)];
      const v = E.view(g, me);
      const nb = defNb(n);
      nb.me = me; nb.meMayBeDrunk = true; nb.t = g.t;
      nb.claims = v.claims.map(c => (c ? c.role : null)); nb.claims[me] = v.me.role;
      const id = () => nb.nextId++;
      // nominations from the public log (an execution is shown on its nomination)
      for (let i = 0; i < g.pub.length; i++) {
        const p = g.pub[i];
        if (p.kind !== 'nom') continue;
        const tally = g.pub.slice(i + 1).find(q => q.kind === 'tally' && q.on === p.on && q.t === p.t);
        const ex = g.pub.find(q => q.kind === 'exec' && q.seat === p.on && q.t === p.t);
        nb.noms.push({ id: id(), t: p.t, by: p.by, on: p.on, voters: tally ? tally.voters : [], exec: !!ex });
      }
      for (const d of g.deaths) {
        const how = d.how === 'self' ? 'night' : d.how;
        const nom = how === 'exec' ? nb.noms.find(x => x.exec && x.on === d.seat && x.t === d.t) : null;
        nb.deaths.push({ id: id(), seat: d.seat, t: d.t, how, nomId: nom ? nom.id : undefined });
      }
      const seen = new Set();
      for (const x of g.shared) { const k = x.giver + x.kind + x.t; if (seen.has(k)) continue; seen.add(k); nb.infos.push(Object.assign({ id: id() }, x)); }
      for (const p of v.me.priv) if (p.kind === 'info' && p.data && !seen.has(me + p.data.kind + p.data.t)) nb.infos.push(Object.assign({ id: id(), giver: me }, p.data));
      for (const x of nb.infos) if (FIRST_ONLY.has(x.kind)) x.t = 1;
      return { nb, truth: { roles: g.roles.slice(), thinks: g.thinks.slice() }, lv };
    }
    return null;
  }

  // ------------------------------------------------------------------ toast + help
  let toastTimer = null;
  function toast(text, undo) {
    clearTimeout(toastTimer);
    $('#toastRoot').innerHTML = '<div class="toast"><span>' + esc(text) + '</span>' + (undo ? '<button data-act="undo">Undo</button>' : '') + '</div>';
    toast.undo = undo || null;
    toastTimer = setTimeout(() => { $('#toastRoot').innerHTML = ''; toast.undo = null; }, undo ? 5000 : 2200);
  }
  function showHelp(k) {
    const h = HELP[k]; if (!h) return;
    const prev = sheet;
    openSheet({ title: h[0], body: () => '<p style="margin:0;line-height:1.5">' + esc(h[1]) + '</p>', foot: () => '<button class="btn" data-act="help-back">' + (prev ? 'Back' : 'Close') + '</button>', prev });
  }

  // ------------------------------------------------------------------ events
  const H = {
    tab(d) { if (d.tab !== state.tab) histPush({ ct: 'tab', tab: d.tab }); state.tab = d.tab; save(); render(); },
    townview(d) { state.townView = d.v; save(); render(); },
    phase(d) { state.nb.t = Math.max(1, state.nb.t + (+d.d)); save(); render(); },
    seat(d) { seatSheet(+d.seat); },
    form(d) { openForm(d.f); },
    del(d) {
      const nb = state.nb, id = +d.id;
      const snap = JSON.stringify(nb);
      if (d.kind === 'nom') { nb.noms = nb.noms.filter(x => x.id !== id); nb.deaths = nb.deaths.filter(x => x.nomId !== id); }
      if (d.kind === 'death') nb.deaths = nb.deaths.filter(x => x.id !== id);
      if (d.kind === 'info') { nb.infos = nb.infos.filter(x => x.id !== id); nb.deaths = nb.deaths.filter(x => x.infoId !== id); }
      save(); render();
      toast('Deleted.', () => { state.nb = JSON.parse(snap); save(); render(); });
    },
    'sheet-close'() { dismissSheet(); },
    'sheet-bg'(d, e) { if (e.target.classList.contains('sheet-wrap')) dismissSheet(); },
    help(d) { showHelp(d.k); },
    'help-back'() {
      const p = sheet && sheet.prev;
      if (!p) { dismissSheet(); return; }
      sheet = p; $('#sheetRoot').innerHTML = ''; drawSheet();
      if (sheetDepth > 0) { sheetDepth--; skipPop++; try { history.back(); } catch (e) { skipPop--; } }
    },
    undo() { const u = toast.undo; $('#toastRoot').innerHTML = ''; toast.undo = null; if (u) u(); },
    // form fields
    'f-set'(d) {
      const k = d.k; let v = d.str ? d.v : +d.v;
      if (F.kind === 'settings' && k === 'me') { state.nb.me = v; F.me = v; save(); drawSheet(); render(); return; }
      if (k === 'pair') {
        const cur = [F.a, F.b].filter(x => x != null);
        const i = cur.indexOf(v);
        if (i >= 0) cur.splice(i, 1); else { cur.push(v); if (cur.length > 2) cur.shift(); }
        F.a = cur[0] != null ? cur[0] : null; F.b = cur[1] != null ? cur[1] : null;
      } else if (d.multi === '1') {
        const arr = F[k] || (F[k] = []); const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v);
      } else F[k] = F[k] === v && k !== 'giver' ? null : v;
      if (k === 'giver') { const c = state.nb.claims[v]; if (INFO_KINDS.includes(c)) F.ik = c; }
      if (k === 'ik' || k === 'giver') fixInfoT();
      if (k === 'ik') F.shown = null;
      drawSheet();
    },
    'f-num'(d) { const max = +(d.max || 9); F[d.k] = Math.max(0, Math.min(max, (F[d.k] || 0) + (+d.d))); if (d.d === '1' && !d.max) F[d.k] = Math.min(F[d.k], 9); drawSheet(); },
    'f-phase'(d) {
      let t = F[d.k] + (+d.d) * (F.kind === 'info' && F.ik ? 2 : 1);
      F[d.k] = Math.max(1, t);
      if (F.kind === 'info') fixInfoT();
      drawSheet();
    },
    'f-bool'(d) { F[d.k] = !F[d.k]; drawSheet(); },
    'f-seg'(d) { F[d.k] = d.k === 'yes' ? d.v === '1' : d.v; drawSheet(); },
    'f-save'() { saveForm(); },
    // seat sheet
    's-me'() { state.nb.me = seatOpen; save(); drawSheet(); render(); },
    's-sure'(d) { state.nb.sure[seatOpen] = d.v || null; save(); drawSheet(); render(); },
    's-claim'(d) { const nb = state.nb; nb.claims[seatOpen] = nb.claims[seatOpen] === d.id ? null : d.id; save(); drawSheet(); render(); },
    's-dead'() { const i = seatOpen; openForm('death', { seat: i }); },
    's-undead'() { const nb = state.nb, i = seatOpen; const snap = JSON.stringify(nb); nb.deaths = nb.deaths.filter(x => x.seat !== i); nb.noms.forEach(x => { if (x.on === i) x.exec = false; }); save(); drawSheet(); render(); toast('Death removed.', () => { state.nb = JSON.parse(snap); save(); render(); }); },
    's-info'() { const i = seatOpen; openForm('info', { giver: i }); },
    // settings
    'nb-n'(d) { const snap = JSON.stringify(state.nb); resizeNb(state.nb.n + (+d.d)); save(); drawSheet(); render(); if (+d.d < 0) toast('Players: ' + state.nb.n, () => { state.nb = JSON.parse(snap); save(); drawSheet(); render(); }); },
    'nb-drunk'() { state.nb.meMayBeDrunk = !state.nb.meMayBeDrunk; save(); drawSheet(); render(); },
    'nb-new'() { const snap = JSON.stringify(state.nb); state.nb = defNb(state.nb.n); state.nb.names = JSON.parse(snap).names; state.practice = null; dismissSheet(); save(); render(); toast('New notebook.', () => { state.nb = JSON.parse(snap); save(); render(); }); },
    practice(d) {
      const p = makePractice(d.lv);
      if (!p) { toast('Couldn\'t make a puzzle. Try again.'); return; }
      state.practice = { truth: p.truth, saved: state.practice ? state.practice.saved : state.nb, revealed: false, lv: p.lv };
      state.nb = p.nb; if (state.tab !== 'town') histPush({ ct: 'tab', tab: 'town' }); state.tab = 'town'; dismissSheet(); save(); render();
    },
    'practice-reveal'() { const P = state.practice; const d = P.truth.roles.indexOf('imp'); P.oddsAtReveal = nbOdds && !nbOdds.error ? nbOdds.pDemon[d] : 0; P.revealed = true; save(); render(); },
    'practice-exit'() { const P = state.practice; state.nb = P.saved || defNb(8); state.practice = null; save(); render(); },
    // kits: My stats, Daily, rules, guided game, Undo, the story
    stats() { const pf = PF(); if (pf) { const had = kitHist(); pf.openPanel(); if (had) try { history.replaceState({ ct: 'kit' }, ''); } catch (e) { /* ignore */ } } },   // a changed state tells the kit the entry is already there
    daily() {
      const pf = PF(); if (!pf) return;
      if (pf.isOpen()) pf.closePanel();
      let done = false; try { done = pf.daily.played(); } catch (e) { /* ignore */ }
      if (done) { toast('Today\'s Daily is done. A new one comes tomorrow.'); return; }
      if (ON) { toast('Leave the room first.'); return; }
      const go = () => { dismissSheet(); startPlay('daily'); };
      if (!chalAsk(go)) go();
    },
    rules() { const co = CO(); if (!co) return; const had = kitHist(), pf = PF(); co.rules(Object.assign({}, CC.rules(), had || !pf ? {} : { onClose: pf.backStep(() => co.closeRules()) })); },
    guided() { if (ON) { toast('Leave the room first.'); return; } const go = () => { dismissSheet(); startPlay('tutorial'); }; if (!chalAsk(go)) go(); },
    'play-undo'() {
      const P = state.play;
      if (!canUndo()) return;
      const u = P.undo.pop();
      P.g = u.g; P.hist.length = Math.min(P.hist.length, u.hist); P.mem = u.mem || P.mem; P.slayed = u.slayed;
      P.sel = []; P.mode = null; P.helped = true; fxSkip = true;
      if (P.timer && P.g.stage === 'day' && P.dayT === P.g.t && P.dayLeft < 30000) P.dayLeft = 30000; // Undo after time ran out: 30 s more
      save(); renderPlay(); requestMine(); scheduleTick(700);
      toast('Took back your last move.');
    },
    'play-story'() {
      const S = src(); if (!S || !S.v.winner) return;
      const v = S.v;
      openSheet({ title: 'The story', body: () => storyHTML(v), foot: () => '<button class="btn" data-act="sheet-close">Close</button>' });
    },
    // play
    'ps-n'(d) { state.playSetup.n = Math.max(5, Math.min(15, state.playSetup.n + (+d.d))); save(); renderPlay(); },
    'ps-level'(d) { state.playSetup.level = d.v; save(); renderPlay(); },
    'set-speed'(d) { state.playSetup.speed = d.v; save(); drawSheet(); },
    'set-timer'(d) {
      const m = +d.v; state.playSetup.timer = m;
      // the game on now follows the new setting from its next day (or this one, if it had no timer)
      const P = state.play;
      if (P && !P.tutorial && !P.g.winner) { const had = P.timer; P.timer = m; if (!had && P.g.stage === 'day') P.dayT = -1; }
      save(); drawSheet(); if (state.tab === 'play') renderPlay();
    },
    'play-start'() { startPlay('normal'); },
    'play-new'() { state.play = null; clearTimeout(playTimer); save(); renderPlay(); },
    'play-quit'(d, e, yes) {
      if (!yes && chalAsk(() => H['play-quit'](null, null, true))) return;
      // a quit that counted as a loss can't be taken back (the loss is already in My stats)
      const counted = quitCounts() || isChal();
      abandonPlay();
      const old = state.play;
      state.play = null; clearTimeout(playTimer); dismissSheet(); save(); render();
      if (counted) toast('Game ended.');
      else toast('Game ended.', () => { if (old) old.fxId = Date.now(); state.play = old; save(); render(); requestMine(); scheduleTick(400); });
    },
    'set-leave'() { dismissSheet(); H['on-leave'](); },
    'on-create'() { onCreate(); },
    'on-join'() { onJoin(); },
    'on-start'() { if (ON) ON.room.start().then(r => { if (r && !r.ok) toast(r.message || 'Could not start.'); }); },
    'on-seat'(d) { if (ON) ON.room.setSeat(+d.i, d.k).then(r => { if (r && !r.ok) toast(r.message || 'Could not change the seat.'); }); },
    'on-leave'() { if (!ON) return; const r = ON.room; if (PF()) PF().abandon('online'); onDrop(''); r.leave(); },
    pseat(d) {
      const S = src(); if (!S) return;
      const P = S.ui, i = +d.seat, g = S.v;
      if (g.stage === 'night' && g.pending && g.pending.seat === S.me) {
        if (g.pending.notSelf && i === S.me) { toast('You can\'t pick yourself.'); return; }
        const k = P.sel.indexOf(i);
        if (k >= 0) P.sel.splice(k, 1); else { P.sel.push(i); if (P.sel.length > g.pending.picks) P.sel.shift(); }
        renderPlay(); return;
      }
      if (P.mode === 'nominate') { myAct({ type: 'nominate', target: i }); return; }
      if (P.mode === 'slay') { if (S.online) P.slayed = true; myAct({ type: 'slay', target: i }); return; }
    },
    'play-choose'() { const P = src().ui; myAct({ type: 'choose', picks: P.sel.slice() }); },
    'play-vote'(d) { myAct({ type: 'vote', yes: d.yes === '1' }); },
    'play-mode'(d) { src().ui.mode = d.m || null; renderPlay(); },
    'play-end'() { myAct({ type: 'endDay' }); },
    // the phone shows the sheet as a slim strip; a tap reads the whole of it
    'play-card'() {
      const c = document.querySelector('#pCard .rolecard'); if (!c) return;
      const ttl = c.querySelector('.ttl'), rest = [...c.querySelectorAll('.ab, .evilteam')].map(e => '<p style="margin:0 0 10px;line-height:1.5"' + (e.classList.contains('evilteam') ? ' class="c-D"' : '') + '>' + e.innerHTML + '</p>').join('');
      openSheet({ title: ttl ? ttl.innerHTML : '', body: () => rest, foot: () => '<button class="btn" data-act="sheet-close">Close</button>' });
    },
    'play-share'() { const v = src().v; myAct({ type: 'share', info: myUnshared(v) }); },
    'play-claim'() {
      const S = src(), v = S.v;
      F = { kind: 'claim', role: v.claims[S.me] ? v.claims[S.me].role : v.me.role, share: true };
      openSheet({
        title: 'Claim a role',
        body: () => '<div class="small muted">Say this out loud to the town. Good players usually tell the truth; evil players bluff.</div>' +
          '<div class="row"><span class="grow">Share my info too</span>' + sw('f-bool', F.share, 'data-k="share"') + '</div>' +
          '<div class="rolegrid">' + TB.filter(r => r.type === 'T' || r.type === 'O').map(r => '<button class="rolebtn ' + (F.role === r.id ? 'on' : '') + '" data-act="f-set" data-k="role" data-v="' + r.id + '" data-str="1"><span class="ic c-' + r.type + '">' + icon(r.id) + '</span>' + r.name + '</button>').join('') + '</div>',
        foot: () => '<button class="btn" data-act="sheet-close">Cancel</button><button class="btn primary" data-act="claim-save">Claim</button>',
      });
    },
    'claim-save'() {
      const v = src().v;
      if (!F.role) return toast('Pick a role.');
      const info = F.share && F.role === v.me.role ? myUnshared(v) : [];
      dismissSheet(); myAct({ type: 'claim', role: F.role, info });
    },
    // storyteller
    'st-view'(d) { state.st.view = d.v; save(); renderSt(); },
    'st-n'(d) { const st = state.st; st.n = Math.max(5, Math.min(15, st.n + (+d.d))); st.seats = null; save(); renderSt(); },
    'st-script'(d) { const st = state.st; st.script = d.v; st.chosen = []; st.seats = null; save(); renderSt(); },
    'st-toggle'(d) { const st = state.st; const i = st.chosen.indexOf(d.id); if (i >= 0) st.chosen.splice(i, 1); else st.chosen.push(d.id); st.seats = null; save(); renderSt(); },
    'st-gf'(d) { state.st.gf = +d.v; save(); renderSt(); },
    'st-random'() { stRandom(); state.st.seats = null; save(); renderSt(); },
    'st-clear'() { const snap = state.st.chosen.slice(); state.st.chosen = []; state.st.seats = null; save(); renderSt(); toast('Cleared.', () => { state.st.chosen = snap; save(); renderSt(); }); },
    'st-deal'() { stDeal(); save(); renderSt(); },
    'st-first'(d) { state.st.first = d.v === '1'; save(); renderSt(); },
    gseat(d) { gseatSheet(+d.seat); },
    'g-dead'() { const s = state.st.seats[gOpen]; s.dead = !s.dead; if (!s.dead) s.ghost = true; save(); drawSheet(); renderSt(); },
    'g-ghost'() { const s = state.st.seats[gOpen]; s.ghost = !s.ghost; save(); drawSheet(); renderSt(); },
    'g-rem'(d) { const s = state.st.seats[gOpen]; const i = s.rem.indexOf(d.v); if (i >= 0) s.rem.splice(i, 1); else s.rem.push(d.v); save(); drawSheet(); renderSt(); },
    'g-role'(d) { const s = state.st.seats[gOpen]; s.role = d.id; s.thinks = null; state.st.chosen = state.st.seats.map(x => x.role); save(); drawSheet(); renderSt(); },
    'roles-script'(d) { state.rolesScript = d.v; save(); renderRoles(); },
  };
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const fn = H[el.dataset.act];
    if (!fn) return;
    if (el.dataset.act === 'sheet-bg' && e.target !== el) return;
    fn(el.dataset, e);
  });
  document.getElementById('tabs').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (b) H.tab(b.dataset); });
  $('#gear').addEventListener('click', settingsSheet);
  $('#undoBtn').addEventListener('click', () => H['play-undo']());
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'seatName' && seatOpen >= 0) { state.nb.names[seatOpen] = t.value.trim().slice(0, 14) || NAMES[seatOpen]; save(); render(); }
    if (t.id === 'seatNote' && seatOpen >= 0) { state.nb.notes[seatOpen] = t.value.slice(0, 400); save(); }
    if (t.dataset && t.dataset.name != null) { const i = +t.dataset.name; state.nb.names[i] = t.value.trim().slice(0, 14) || NAMES[i]; save(); render(); }
  });
  document.addEventListener('input', e => {
    if (e.target.id === 'rolesQ') {
      state.rolesQ = e.target.value;
      const pos = e.target.selectionStart;
      renderRoles();
      const q = $('#rolesQ'); if (q) { q.focus(); try { q.setSelectionRange(pos, pos); } catch (er) { /* ignore */ } }
    }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheet) dismissSheet(); });
  // Back button: closes the open sheet (or its help page) first, else returns to the previous tab
  window.addEventListener('popstate', e => {
    if (skipPop) { skipPop--; return; }
    const co = CO();
    if (co && co.rulesOpen()) { co.closeRules(); return; }
    if (PF() && PF().isOpen()) { PF().closePanel(); return; }
    if (sheet) {
      sheetDepth = Math.max(0, sheetDepth - 1);
      if (sheet.prev) { sheet = sheet.prev; $('#sheetRoot').innerHTML = ''; drawSheet(); } else closeSheet();
      return;
    }
    if (ON && ON.wait === 'join') H['on-leave']();   // still asking the host: stop asking
    const t = e.state && e.state.ct === 'tab' ? e.state.tab : null;
    if (t && t !== state.tab) { state.tab = t; save(); render(); }
  });
  try { history.replaceState({ ct: 'tab', tab: state.tab }, ''); } catch (e) { /* ignore */ }
  // another tab of this site saved: show the same notebook and game here
  window.addEventListener('storage', e => {
    if (e.key !== KEY || !e.newValue) return;
    let s = null; try { s = JSON.parse(e.newValue); } catch (er) { return; }
    if (!s || s.v !== 1 || !s.nb) return;
    const tab = state.tab;
    state = Object.assign(state, s, { tab });
    myOddsKey = ''; nbOddsKey = '';
    if (!sheet) render();
    if (state.play && !state.play.g.winner) { requestMine(); scheduleTick(600); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && state.play && !state.play.g.winner && !ON) scheduleTick(300); });

  // ------------------------------------------------------------------ kits at start-up
  // games saved before My stats existed are never counted
  if (state.play && state.play.recorded === undefined) { state.play.recorded = true; state.play.undo = []; }
  if (CP && window.Profile) {
    CP.init(() => H.daily()); pfOk = true;
    window.Profile.onChange(what => { if (what === 'me' || what === 'result') { if (state.tab === 'play' && !src()) renderPlay(); } });
  }
  if (CO()) {
    tour = CO().tour({
      id: CC.ID,
      steps: CC.steps({ v: () => (state.play && state.play.tutorial && !ON ? E.view(state.play.g, state.play.me) : null), ui: () => state.play }),
      pauseIf: () => state.tab !== 'play' || !!ON || !(state.play && state.play.tutorial) || !!sheet || CO().rulesOpen() || !!(PF() && PF().isOpen()),
    });
  }
  // offered once, on the Play setup screen, to someone who has never played here
  function offerCoach() {
    const co = CO();
    if (!co || ON || state.tab !== 'play' || state.play) return;
    co.offer({ id: CC.ID, title: 'New to Clocktower?', text: 'Play one guided game as the Empath against Easy computers.', yes: 'Teach me', no: 'No thanks', onYes: () => H.guided(), place: 'auto', avoid: ['[data-act="play-start"]'] });
  }
  // a reload is harmless only on a quiet screen: no room, nothing open, no typing, no game in progress
  if (window.PWA) window.PWA.safeToReload = () => {
    if (ON || sheet || (CO() && CO().rulesOpen()) || (PF() && PF().isOpen())) return false;
    const ae = document.activeElement;
    if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')) return false;
    // a game in progress is saved and picks up after a reload, so only the Play screen itself is busy
    if (state.play && !state.play.g.winner && state.tab === 'play') return false;
    return true;
  };
  window.__ct = { state: () => state, src, H, tour: () => tour, E };

  render();
  if (state.play && !state.play.g.winner) { requestMine(); scheduleTick(500); }
  if (state.play && state.play.tutorial && !state.play.g.winner && tour && tour.saved()) tour.resume();
  setTimeout(offerCoach, 600);
})();
