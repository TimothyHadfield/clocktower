# Clocktower computer strength (work in progress, 2026-12-01)

Stopped early (15-minute window before a usage reset). Branch `ai-strength`, nothing shipped to main.

## Done
- `tests/arena.js`: Hard vs Hard, team against team, new bots (`js/bots.js`) vs frozen baseline (`tests/baseline-bots.js`, copy of bots.js at 3c2afd8). Same seeds per pairing; good-team win rate with 95% interval. About 1 s per 8-player game on the busy laptop.
- `js/bots.js` step(): optional `ctx.deciders[seat]` so the arena can seat two brains in one game. Page behaviour unchanged.
- Fairness check of the arena: new == old gives identical numbers in every pairing (40 games: 47.5% good wins in all four).

## Tried, not better
- Good bots vote yes at 60% of top suspicion instead of 80%: 100 games, new good vs base evil 52.0% vs base 51.0% (+/- 9.8). Reverted.

## Next steps
- Research (not done): how strong social-deduction bots work (belief tracking, consistent bluff worlds, e.g. Avalon/Werewolf ISMCTS papers).
- Ideas to measure: evil bluffs picked to fit the solver's live worlds (bluff that keeps the most worlds where the Demon is a good player); Imp kills the player the solver would most clear; good bots use vote history as evidence; Fortune Teller picks to split the top two suspects.
- Use 400+ games per pairing; differences under ~7 points are noise at 200.
