# Robustness tests (Section 3.3)

Noise and sparse-sampling tests of the unchanged classifier (`src/lib/compass/analyze.ts`).

- Input: the FDTD spectra plotted in Figures 3–5, as CSV files (`f_THz,T` or `f_THz,A`). Set the folder with `MC_DATA` (required; there is no default path).
- Noise: zero-mean Gaussian noise, σ = 0.25–5 % of the maximum of each spectrum, 200 trials per level, fixed seeds (mulberry32).
- Sparse sampling: all 3- and 4-point subsets of each sweep.
- `stubReadMat.ts` passes the spectra to the engine in memory. File-name parsing uses the original `parseFileName`.

```bash
cd robustness
MC_DATA=/path/to/csv MC_TRIALS=200 ../node_modules/.bin/tsx --tsconfig tsconfig.json robustness.ts
python3 make_fig_robustness.py   # Figure 6
```

Outputs: `reference_results.csv`, `noise_results.csv`, `sparse_results.csv`.

## Engine tables (Table 2 / Table A1)

`dump_tables.ts` runs the released engine (`src/lib/compass/analyze.ts`) on the figure CSVs with the manuscript thresholds and writes `engine_tables.json` (per-step tracked frequency and level, spans, slopes, N sequence, role). Table 2 and Table A1 of the manuscript are taken from this file. Run it with the same command as `robustness.ts`.
