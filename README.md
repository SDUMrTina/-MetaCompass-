# MetaCompass

MetaCompass is a rule-based (not machine-learning) program that reads a short geometric sweep of a terahertz metasurface sensor—typically five or six spectra—and classifies the scanned parameter as frequency-shifting, mode-opening, mixed, or ineffective. It then recommends the next degree of freedom to examine.

The classifier is described in the accompanying article:

> Chengjun Tian and Yanpeng Shi, “A Rule-Based Method to Identify the Local Spectral-Response Role of Geometric Parameters in Multiband Terahertz Metasurfaces from a Short Parameter Sweep,” *Sensors*, 2026. [Update this citation when the article is published.]

This repository contains the classification engine (`src/lib/compass/analyze.ts`), the Lumerical `.mat` reader (`src/lib/mat/readMat.ts`), the browser user interface (`src/compass-app.tsx`), and the scripts of the robustness analysis (`robustness/`). The classification rules and the engine source files are unchanged since v1.0.0.

## Requirements

- Node.js 18 or later (https://nodejs.org)

Then, in this folder:

```bash
npm install
```

## Input format

Each spectrum must be a Lumerical `matlabsave` export in MATLAB `.mat` format (Level 5 or HDF5 / v7.3). The file should contain:

- a frequency variable named `f_THz`, `f`, `freq`, or `frequency` (values in THz, or in Hz if the magnitude is greater than 100, in which case they are divided by 10<sup>12</sup>);
- a spectrum variable `T` (transmission), `A` (absorption), or `R` (reflection, treated as a dip spectrum).

**File names must carry the geometric parameters**, because the swept variable is read from the name, not from the file contents. Examples:

```text
P(360)_delta(2).mat
P(400)_delta(8).mat
l(94).mat
delta(10)_g(6)_l(94).mat
delta2(15)_delta(10)_g(6)_g2(4)_l(94).mat
```

Parentheses (ASCII or full-width) around the number are preferred. A bare form such as `l90.mat` is also accepted when the name is unambiguous.

A sweep needs at least two readable spectra, and usually five or six.

## Command-line use

```bash
npx tsx src/cli.ts [options] file1.mat file2.mat ...
```

| Option | Meaning | Default |
|---|---|---|
| `--kind auto\|A\|T` | Spectrum type. `auto` uses `A` if present, otherwise `T` or `R`. | `auto` |
| `--target open\|shift` | Design goal: open or multiply resonances, or tune the frequency. | `open` |
| `--swept <name>` | Name of the scanned parameter, if it is not obvious from the file names. | inferred |
| `--candidates <a,b,c>` | Candidate degrees of freedom to rank (comma-separated). | none |
| `--targetN <n>` | Target peak count *N\**. | `2` |
| `--fMin <THz>`, `--fMax <THz>` | Optional frequency window. | full range |

The program prints a text report, the overall role (`shift`, `open`, `both`, or `weak`, corresponding to frequency-shifting, mode-opening, mixed, and ineffective in the paper), the peak-count sequence, and the recommended next parameters.

The classification thresholds are those of the paper: τ<sub>F</sub> = 0.012 THz and τ<sub>D</sub> = 0.06. They are set in `analyze.ts` and are not command-line options.

## Reproducing Table 2

The FDTD spectra used in Table 2 of the paper are **not included in this repository**. They can be obtained from the corresponding author on request. After you have the `.mat` files, run the six sweeps below. File names must follow the pattern in the “Input format” section.

1. Period sweep of the quasi-BIC metasensor at δ = 2 µm (*N\** = 2):

```bash
npx tsx src/cli.ts --kind T --target open --swept P --candidates "delta, L" --targetN 2 \
  P(360)_delta(2).mat P(380)_delta(2).mat P(400)_delta(2).mat P(420)_delta(2).mat P(440)_delta(2).mat
```

Expected overall role: `shift` (frequency-shifting). Peak-count sequence: 2, 2, 2, 2, 2. The first recommended candidate should be an asymmetry-type parameter (`delta`).

2. Period sweep at δ = 8 µm (consistency check): the same command with `_delta(8)` file names. Expected overall role: `shift`; peak counts 2, 2, 2, 2, 2.

3. Asymmetry sweep at P = 400 µm:

```bash
npx tsx src/cli.ts --kind T --target open --swept delta --candidates "P, L" --targetN 2 \
  P(400)_delta(0).mat P(400)_delta(2).mat P(400)_delta(4).mat \
  P(400)_delta(6).mat P(400)_delta(8).mat P(400)_delta(10).mat
```

Expected overall role: `open` (mode-opening). Peak-count sequence: 0, 2, 2, 2, 2, 2.

4. Patch-length sweep of the gap-free MIM absorber (*N\** = 3):

```bash
npx tsx src/cli.ts --kind A --target open --swept l --candidates "delta, gap" --targetN 3 \
  l(90).mat l(92).mat l(94).mat l(96).mat l(98).mat
```

Expected overall role: `shift`. Peak-count sequence: 1, 1, 1, 1, 1. A gap-type candidate should be recommended.

5. First-gap offset sweep (g = 6 µm, l = 94 µm):

```bash
npx tsx src/cli.ts --kind A --target open --swept delta --candidates "delta2, gap, l" --targetN 3 \
  delta(0)_g(6)_l(94).mat delta(5)_g(6)_l(94).mat delta(10)_g(6)_l(94).mat \
  delta(15)_g(6)_l(94).mat delta(20)_g(6)_l(94).mat
```

Expected overall role: `shift` with Δ*N* = 1. Peak-count sequence: 1, 2, 2, 2, 2.

6. Second-gap offset sweep (first gap at δ = 10 µm, g<sub>2</sub> = 4 µm):

```bash
npx tsx src/cli.ts --kind A --target open --swept delta2 --candidates "l, g" --targetN 3 \
  delta2(0)_delta(10)_g(6)_g2(4)_l(94).mat delta2(10)_delta(10)_g(6)_g2(4)_l(94).mat \
  delta2(15)_delta(10)_g(6)_g2(4)_l(94).mat delta2(20)_delta(10)_g(6)_g2(4)_l(94).mat \
  delta2(25)_delta(10)_g(6)_g2(4)_l(94).mat
```

Expected overall role: `shift` with Δ*N* = 1. Peak-count sequence: 2, 3, 3, 3, 3.

If your exported file names differ, either rename them to the pattern above or pass `--swept` with the parameter key that appears in the names.

This program reports tracked frequencies, depths or heights, and the role of the swept parameter. It does not compute quality factors.

## Robustness analysis

The folder `robustness/` contains the scripts and result files behind the sensitivity analysis of the paper (noise and sparse sampling of the six sweeps, run with the unchanged classifier and the thresholds τ<sub>F</sub> = 0.012 THz and τ<sub>D</sub> = 0.06):

- `robustness.ts` runs the noise tests (200 trials per level, fixed seeds) and the tests on 3- and 4-point subsets of each sweep; it writes `noise_results.csv`, `sparse_results.csv`, and `reference_results.csv`.
- `dump_tables.ts` writes `engine_tables.json`, the per-step tracked frequencies and levels, spans, slopes, peak-count sequences, and roles from which Table 2 and Table A1 of the paper are taken.
- `make_fig_robustness.py` redraws the robustness figure (`Fig6_robustness.pdf`) from the two result files.
- `stubReadMat.ts` and `tsconfig.json` let the scripts feed CSV spectra to the unchanged engine instead of `.mat` files.

The input CSV spectra are not included (see above). Put them in `robustness/csv_for_figures/` or set `MC_DATA`, then run, from inside `robustness/`:

```bash
MC_DATA=/path/to/csv_for_figures MC_TRIALS=200 ../node_modules/.bin/tsx --tsconfig tsconfig.json robustness.ts
MC_DATA=/path/to/csv_for_figures ../node_modules/.bin/tsx --tsconfig tsconfig.json dump_tables.ts
```

With the spectra of the paper, both scripts reproduce the files in this folder exactly.

## Browser interface

`src/compass-app.tsx` is the React user interface described in the paper (drag-and-drop `.mat` files, run the classifier, copy the report). It is a component, not a stand-alone site: it expects a React 18 host with Tailwind-style utility classes and the packages `lucide-react` and `recharts`. The classifier itself does not depend on that interface; the command-line runner is sufficient to obtain the classifications in the paper.

## License

MIT License. Copyright (c) 2026 Chengjun Tian.
