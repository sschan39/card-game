# Test coverage

Measured 2026-11-27 on the current tree with `npm run test:coverage`:

| Metric | Covered / total | Percentage |
| --- | ---: | ---: |
| Statements | 13,101 / 13,316 | 98.38% |
| Branches | 13,280 / 13,609 | 97.58% |
| Functions | 2,819 / 2,844 | 99.12% |
| Lines | 10,367 / 10,454 | 99.16% |

The suite reports **266 test files / 4,356 passing tests**. All tests pass; the
command still exits `1` because statements (98.38%) and branches (97.58%) sit
below the `99` thresholds in `vitest.config.mts`. **Functions and lines now pass
the gate** at 99.12% and 99.16%.

## Status: the playtest gap is closed; the server gap remains

The new `tests/client/playtest-session.test.ts` (31 tests) and
`tests/engine/playtest-edit.test.ts` (38 tests) raised coverage by roughly 1.5
points and cleared the two largest gaps:

- `apps/game-client/playtest/session.ts` moved from **0% to 100%** on all four
  metrics.
- `packages/engine/src/engine/playtest-edit.ts` moved from **52.26 / 48.96 /
  66.66 / 57.14** to **97.48 / 93.36 / 100 / 99.35**.

273 files are in the coverage report: 265 contain executable statements, eight
are type-only or re-export barrels with `0/0`, **72 files are below 100%** and no
file is at 0%.

### Largest gaps

| File | Missing statements | Missing branches | Missing functions | Missing lines |
| --- | ---: | ---: | ---: | ---: |
| `apps/server/src/application.ts` | 39 | 46 | 8 | 17 |
| `apps/server/src/scenarios/service.ts` | 25 | 30 | 4 | 17 |
| `apps/server/src/auth/service.ts` | 18 | 24 | 1 | 5 |
| `apps/server/src/auth/accounts-authority.ts` | 13 | 17 | 0 | 5 |
| `apps/server/src/index.ts` | 9 | 5 | 0 | 7 |
| `apps/server/src/rooms/room-runtime.ts` | 8 | 10 | 0 | 1 |
| `apps/server/src/scenarios/playtest-run.ts` | 7 | 9 | 0 | 0 |
| `apps/game-client/socket.ts` | 6 | 13 | 2 | 4 |
| `apps/server/src/stores/sqlite-store.ts` | 6 | 8 | 0 | 3 |
| `packages/engine/src/engine/playtest-edit.ts` | 5 | 16 | 0 | 1 |

The remaining statements are concentrated in server bootstrap, auth and scenario
error paths; playtest-edit is down to five edge statements. Reaching 99%
requires **+82 statements and +193 branches**; functions and lines already clear
the bar. Because the two failing metrics are global, the gate stays red until
those server paths are covered.

## Reproduce

```powershell
npm.cmd run test:coverage
```

The HTML report is written to `coverage/index.html`; the machine-readable
totals are in `coverage/coverage-summary.json`. `npm run verify` additionally
runs the typecheck and the production build, and fails at the coverage step
until the thresholds are met.

## Unreachable defensive branches

Five `v8 ignore` annotations remain, each with an inline proof of why the branch
cannot be entered through the public APIs with valid state:

- `packages/engine/src/engine/game-reducer.ts` — terminal-room guard; the
  reducer rejects terminal rooms before dispatch.
- `apps/server/src/config/index.ts` — checked-in `auth.json` guard; the asset
  always satisfies the schema unless the asset itself is edited.
- `packages/engine/src/engine/resolution-results.ts` — arrived-incarnation
  lookup for a `MOVE_CARD` result; the mutation always stamps a numeric
  revision on arrival.
- `apps/server/src/rooms/sync-service.ts` — replacement-pool comparison on the
  generic mutation path; planned damage results never rewrite the pool.
- `apps/server/src/rooms/sync-service.ts` — exhaustive mutation-union default;
  an unknown mutation never reaches the mapper.

## History

- `d62fb1f` (2026-11-09) — added 79 test files (1,292 tests) and reached 100%
  on all four metrics; thresholds ratcheted to 100.
- `7847f8a` (2026-11-11) — thresholds lowered to 99 to match the comment above
  them, which had always claimed one point of headroom.
- `2300125` (2026-11-23) — the 100% claim in this file was found to be stale;
  the gate had been red for some time.
- `9310b81` (2026-11-24) — measured 96.80 / 96.26 / 97.96 / 97.68 over 267
  files; 78 files below 100%.
- 2026-11-27 — added playtest session and board-edit suites (69 tests); measured
  98.38 / 97.58 / 99.12 / 99.16 over 266 files, 72 below 100%. Functions and
  lines now pass; statements and branches remain red.


