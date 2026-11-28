# Performance log

Targets: `docs/PLAN.md` section 8. Every number is measured twice: normal, and with 4× CPU throttling in Chrome DevTools.

## Reference device

- CPU: Apple M2
- RAM: 8 GB
- OS: macOS 27.0.1
- Node: 24.21.0
- Browser + version: (diisi saat pengukuran browser pertama, Fase 2)

## Measurements

| Date       | Phase | Commit   | Metric                                                                                     | Normal   | 4× throttle | Target    | Notes               |
| ---------- | ----- | -------- | ------------------------------------------------------------------------------------------ | -------- | ----------- | --------- | ------------------- |
| 2026-11-28 | 1     | 4b333a9  | Simulasi headless 365 hari, mode agregat (`pnpm simulate --days 365 --bot fair`, seed 1–3) | 28–32 ms | –           | ≤ 2 detik | Node, bukan browser |
| 2026-11-28 | 1     | (tuning) | Sama, setelah modal Rp 2,5 juta dan rak 50 (lebih banyak transaksi)                        | 51–59 ms | –           | ≤ 2 detik | Node, bukan browser |
