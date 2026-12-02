// Arena: new Hard bots vs the frozen baseline Hard bots (tests/baseline-bots.js), team against team.
// Run: node tests/arena.js [games=200] [players=8]
// Same seeds for every pairing. Prints good-team win rate with a 95% interval for:
//   base vs base (fairness reference), new good vs base evil, base good vs new evil, new vs new.
const E = require('../js/engine.js');
const B = require('../js/bots.js');
const OLD = require('./baseline-bots.js');
const { solve } = require('../js/solver.js');

const GAMES = +(process.argv[2] || 200);
const N = +(process.argv[3] || 8);

function play(seed, goodNew, evilNew) {
  let s = E.createGame({ n: N, seed });
  const cache = new Map();
  const ctx = {
    humans: new Set(), mem: {}, rng: B.mkRng(seed * 31 + 7), level: 'hard',
    deciders: s.evil.map(e => ((e ? evilNew : goodNew) ? B.decide : OLD.decide)),
    oddsFor(st) {
      const k = B.oddsKey(st);
      if (!cache.has(k)) cache.set(k, solve(E.solverInput(E.view(st, -1), -1)));
      return cache.get(k);
    },
  };
  let guard = 0;
  while (!s.winner && guard++ < 5000) s = B.step(s, ctx).state;
  return s.winner || 'none';
}
function ci(k, n) { const p = k / n, h = 1.96 * Math.sqrt(p * (1 - p) / n); return (100 * p).toFixed(1) + '% (+/- ' + (100 * h).toFixed(1) + ')'; }

const t0 = Date.now();
console.log('players ' + N + ', games per pairing ' + GAMES);
for (const [g, e, name] of [[0, 0, 'base good vs base evil'], [1, 0, 'NEW good vs base evil'], [0, 1, 'base good vs NEW evil'], [1, 1, 'new good vs new evil']]) {
  let good = 0;
  for (let i = 0; i < GAMES; i++) if (play(5000 + i, g, e) === 'good') good++;
  console.log('  ' + name + ': good wins ' + ci(good, GAMES));
}
console.log('time ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
