# Juragan Petshop

Web management game. Full spec: `docs/PLAN.md` — read it before starting any phase. Work one phase per branch `phase-N-<name>`, stop when its DoD is proven, and wait for confirmation (PLAN §11).

## Hard rules (PLAN §2)

- `src/sim` is pure: no DOM or browser APIs, no `Math.random()`, `Date.now()`, `performance.now()`. Randomness via seeded RNG streams, time via ticks.
- Deterministic: same seed + commands → identical state hash.
- Sim state is plain data only (no class instances, no functions).
- Every money change goes through the transaction ledger. Money is integer Rupiah.
- Balancing numbers live only in `src/sim/content/` and `src/sim/config.ts`.
- No dependency outside PLAN §3 without approval.
- Code and identifiers in English; all player-facing text in Indonesian in `src/i18n/id.ts`.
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
- `dev` loads only in dev builds (`import.meta.env.DEV`).

## Scripts

| Script                   | Purpose                                                                         |
| ------------------------ | ------------------------------------------------------------------------------- |
| `pnpm dev`               | Vite dev server                                                                 |
| `pnpm build` / `preview` | Production build and preview                                                    |
| `pnpm lint`              | ESLint + Prettier check (`pnpm format` to fix)                                  |
| `pnpm typecheck`         | `svelte-check` + `tsc -p tsconfig.sim.json`                                     |
| `pnpm test`              | Vitest: `unit` project with sim coverage, then the real-worker `worker` project |
| `pnpm test:e2e`          | Playwright smoke (builds + previews first)                                      |
| `pnpm test:perf`         | 5 minutes at 4x on the dev server: long tasks, UI updates/s (manual, not in CI) |
| `pnpm simulate`          | `tsx scripts/simulate.ts --days N --bot <name> --seed S`                        |
| `pnpm bench` (Phase 3)   | `tsx scripts/bench.ts --agents N`                                               |
| `pnpm balance`           | All bots × 20 seeds, check target bands                                         |

Before every commit: `pnpm lint && pnpm typecheck && pnpm test`. Conventional Commits, e.g. `feat(sim): add poisson customer arrivals`.

## Notes

- TypeScript is pinned to 6.0.x: `typescript-eslint` and `svelte-check` do not support TS 7 yet.
- pnpm enforces a minimum release age; never add `minimumReleaseAgeExclude` entries — pick an older version instead.
- Vite `base` is `/juragan-petshop/` for GitHub Pages.
