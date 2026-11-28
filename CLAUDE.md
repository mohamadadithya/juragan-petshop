# Juragan Petshop

Web management game. Full spec: `docs/PLAN.md` — read it before starting any phase. Work one phase per branch `phase-N-<name>`, stop when its DoD is proven, and wait for confirmation (PLAN §11).

## Hard rules (PLAN §2)

- `src/sim` is pure: no DOM or browser APIs, no `Math.random()`, `Date.now()`, `performance.now()`. Randomness via seeded RNG streams, time via ticks.
- Deterministic: same seed + commands → identical state hash.
- Sim state is plain data only (no class instances, no functions).
- Every money change goes through the transaction ledger. Money is integer Rupiah.
- Balancing numbers live only in `src/sim/content/` and `src/sim/config.ts`.
- No dependency outside PLAN §3 without approval.
- Code and identifiers in English; all player-facing text in Indonesian in `src/i18n/` (UI in `id.ts`, story text in `story.id.ts` from Phase 6).
- `src/sim`: write or update tests first, then implement.

## Code quality

- Correct logic first: handle edge cases, and prove new logic with a test.
- Clean code: small functions, names that say what a thing is or does, early returns, no nested ternaries, no dead or commented-out code.
- DRY: one source for each rule, value and type. Before writing a helper, type or constant, search for an existing one and reuse it (e.g. `itemAt`, `clamp`, `Range`, `intInRange`, `stockOf`, `pendingQuantity`). Extract on the third copy, not before.
- Clean imports (enforced by ESLint):
  - one import statement per module; types inline: `import { step, type GameState } from '@/sim'`.
  - `tests/` and `scripts/` import source code via `@/*` (e.g. `@/sim`, `@/worker/loop`), never `../../src/...`. Prefer the public `@/sim` barrel for its exports.
  - `src/sim` uses short relative imports only (no aliases, no packages).

## Folder dependency rules (PLAN §5, enforced by ESLint + `tsconfig.sim.json`)

- `sim` imports nothing outside `sim`.
- `worker` may import `sim` and `protocol`.
- `bridge`, `render`, `ui`, `persistence`, `dev`, `i18n` import only `protocol` and `import type` from `sim` (sim runs in the worker).
- `ui` and `render` never import each other; they talk through `bridge`.
- `dev` loads only in dev builds (`import.meta.env.DEV`). Like `bridge`, it may use `persistence` (the save editor at `?dev=save-editor`). The editor changes money by moving `startingCapital` instead of writing a ledger entry: a dev-only exception to the ledger rule, since it is not play.

## Scripts

| Script                   | Purpose                                                                                                                                                         |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`               | Vite dev server                                                                                                                                                 |
| `pnpm build` / `preview` | Production build and preview                                                                                                                                    |
| `pnpm lint`              | ESLint + Prettier check (`pnpm format` to fix)                                                                                                                  |
| `pnpm typecheck`         | `svelte-check` + `tsc -p tsconfig.sim.json`                                                                                                                     |
| `pnpm test`              | Vitest: `unit` project with sim coverage, then the real-worker `worker` project                                                                                 |
| `pnpm test:e2e`          | Playwright smoke (builds + previews first)                                                                                                                      |
| `pnpm test:perf`         | Dev server, manual (not in CI): 5 minutes at 4x (long tasks, UI updates/s) and world fps/scripting with `AGENTS=50`; add `CPU_THROTTLE=4` for the throttled run |
| `pnpm simulate`          | `tsx scripts/simulate.ts --days N --bot <name> --seed S [--mode aggregate\|agents]`                                                                             |
| `pnpm bench`             | `tsx scripts/bench.ts --agents N`: sim tick p50/p95 with a fixed crowd                                                                                          |
| `pnpm balance`           | All bots × 20 seeds, check target bands                                                                                                                         |

Before every commit: `pnpm lint && pnpm typecheck && pnpm test`. Conventional Commits, e.g. `feat(sim): add poisson customer arrivals`.

## Notes

- TypeScript is pinned to 6.0.x: `typescript-eslint` and `svelte-check` do not support TS 7 yet.
- pnpm enforces a minimum release age; never add `minimumReleaseAgeExclude` entries — pick an older version instead.
- Vite `base` is `/juragan-petshop/` for GitHub Pages.
- Customers run as agents while the tab is visible and as the aggregate model while hidden; the switch is the `SET_CUSTOMER_MODE` command so replays stay deterministic. Balancing (`pnpm balance`, `pnpm simulate`) uses the aggregate model; the angry-customer band is measured in agent mode.
- The worker owns the save format (`src/worker/saveFile.ts`): bump `SCHEMA_VERSION` in `protocol.ts` and add a migration there whenever `GameState` changes shape.
- The renderer only gets tile names (`WORLD_LAYOUT`) and `RENDER_FRAME`s; it never imports sim values.
