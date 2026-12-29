# Robustness tests (Section 3.3)

Threshold, noise, sparse-sampling, and tracking-window tests of the unchanged classifier (`src/lib/compass/analyze.ts`).

- Input: the example spectra in `tests/inputs/case1/` and `tests/inputs/case2/` (`f_THz,T` or `f_THz,A`). Override the folder with `MC_DATA` if needed; the default is the repository `tests/inputs/` directory, which must contain `case1/` and `case2/`.
- Thresholds: 7 × 7 grid over τ<sub>F</sub> and τ<sub>D</sub>, plus 1-D stability intervals on the nine main sweeps.
- Noise: additive zero-mean Gaussian noise, σ = 0.25–5 % of full scale, clipped to [0, 1], 200 trials per level, fixed seeds (mulberry32).
- Sparse sampling: all 3- and 4-point subsets of each main sweep, including the endpoint-preserving subsets.
- Tracking window: sweep-level role and peak-count agreement as the window is scaled by bandwidth or center frequency.

```bash
cd robustness
../node_modules/.bin/tsx --tsconfig tsconfig.json robustness.ts
../node_modules/.bin/tsx --tsconfig tsconfig.json dump_tables.ts
python3 make_fig_robustness.py   # Figure 6
```

Outputs: `reference_results.csv`, `threshold_grid_7x7.csv`, `threshold_stability_intervals.csv`, `normwin_main9.txt`, `noise_results.csv`, `sparse_results.csv`, `engine_tables.json`.

## Engine tables (Table 2)

`dump_tables.ts` runs the released engine on the nine main sweeps and the four auxiliary coupling sweeps with the default thresholds and writes `engine_tables.json` (per-step tracked frequency and level, spans, N sequence, role).
