# Devlog

## Fase 0 — Fondasi (2026-11-28)

- Vite 8 + Svelte 5 + TypeScript strict (`noUncheckedIndexedAccess`), pnpm, ESLint flat config, Prettier, `svelte-check`.
- `src/sim` dijaga oleh `tsconfig.sim.json` (tanpa lib DOM) dan ESLint: larangan import keluar `sim`, serta `Math.random`, `Date.now`, `performance.now`.
- Worker tersambung lewat `src/worker/protocol.ts`: `PING` → `PONG`.
- Keputusan: TypeScript dipin ke 6.0.3, bukan 7.0.2, karena `typescript-eslint` 8.74 (`<6.1.0`) dan `svelte-check` 4.7.8 (`^5 || ^6`) belum mendukung TS 7.
- Keputusan: ESLint dipin ke 10.15.0 karena 10.16.0 masih di bawah batas umur rilis minimum pnpm.
- `idb-keyval` belum dipasang; masuk saat save/load di Fase 2.
- Demo: https://mohamadadithya.github.io/juragan-petshop/ (menampilkan "PONG dari worker").
- CI run pertama gagal di job `deploy`: environment `github-pages` hanya mengizinkan branch `master` karena Pages diaktifkan sebelum ada setting branch. Branch policy `main` ditambahkan, lalu job di-rerun dan sukses.
