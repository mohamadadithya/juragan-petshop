# Performance log

Targets: `docs/PLAN.md` section 8. Every number is measured twice: normal, and with 4× CPU throttling in Chrome DevTools.

## Reference device

- CPU: Apple M2
- RAM: 8 GB
- OS: macOS 27.0.1
- Node: 24.21.0
- Browser + version: Playwright Chromium (Chrome Headless Shell 159)

## Measurements

| Date       | Phase | Commit   | Metric                                                                                     | Normal                 | 4× throttle                                      | Target    | Notes                                                                                                                                             |
| ---------- | ----- | -------- | ------------------------------------------------------------------------------------------ | ---------------------- | ------------------------------------------------ | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-28 | 1     | 4b333a9  | Simulasi headless 365 hari, mode agregat (`pnpm simulate --days 365 --bot fair`, seed 1–3) | 28–32 ms               | –                                                | ≤ 2 detik | Node, bukan browser                                                                                                                               |
| 2026-11-28 | 1     | 36f17e8  | Sama, setelah modal Rp 2,5 juta dan rak 50 (lebih banyak transaksi)                        | 51–59 ms               | –                                                | ≤ 2 detik | Node, bukan browser                                                                                                                               |
| 2026-11-28 | 2     | (branch) | Long task > 50 ms selama 5 menit bermain di 4x (`pnpm test:perf`)                          | 0 (dev server)         | 7 (dev server), 2 (build produksi: 58 dan 76 ms) | 0         | Dengan throttle, semua long task terjadi saat toko tutup: render kartu laporan + layout ulang halaman. Sebelum save di-encode di worker: 11 (dev) |
| 2026-11-28 | 2     | (branch) | Update UI per detik selama 5 menit di 4x                                                   | rata-rata 3,85, maks 4 | –                                                | ≤ 4       | Counter di `bridge`                                                                                                                               |
| 2026-11-28 | 2     | (branch) | Bundle JS awal (gzip)                                                                      | 26,97 KB               | –                                                | ≤ 350 KB  | `vite build`; PixiJS belum masuk                                                                                                                  |
