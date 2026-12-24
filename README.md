# MetaCompass

MetaCompass is a rule-based (not machine-learning) program that reads a short geometric sweep of a terahertz metasurface sensor—typically five or six spectra—and classifies the scanned parameter as frequency-shifting, mode-opening, mixed, or ineffective. It then recommends the next degree of freedom to examine.

The classifier is described in the accompanying article:

> Chengjun Tian, Yanpeng Shi, Mengya Pan, Chunting Guo, Conghui Guo and Yifei Zhang, “A Rule-Based Method to Identify the Local Spectral-Response Role of Geometric Parameters in Multiband Terahertz Metasurfaces from a Short Parameter Sweep,” *Sensors*, 2026. [Update this citation when the article is published.]

This repository contains the classification engine (`src/lib/compass/analyze.ts`), the Lumerical `.mat` reader (`src/lib/mat/readMat.ts`), the two-column CSV/TXT reader (`src/lib/text/readText.ts`), the command-line runner (`src/cli.ts`), the browser user interface (`src/compass-app.tsx`), and the robustness scripts (`robustness/`).

Revision additions (relative to the version used for the submitted manuscript): direct import of two-column CSV/TXT spectra, structured JSON/CSV report export, command-line and API settings for the detection and classification thresholds, an optional switch to read resonance levels from the smoothed spectrum, an optional dimensionless interpretation of the frequency settings, and a label-free recommendation mode (now the default) that does not use parameter-name keywords. With default settings the classification is unchanged.

## Requirements

- Node.js 18 or later (https://nodejs.org)

Then, in this folder:

```bash
npm install
```

## Input formats

**MATLAB.** Lumerical `matlabsave` export in MATLAB `.mat` format (Level 5 or HDF5 / v7.3). The file should contain:

- a frequency variable named `f_THz`, `f`, `freq`, or `frequency` (values in THz, or in Hz if the magnitude is greater than 100, in which case they are divided by 10<sup>12</sup>);
- a spectrum variable `T` (transmission), `A` (absorption), or `R` (reflection, treated as a dip spectrum).

**Two-column CSV/TXT/DAT.** Plain text with frequency in the first column and the spectrum in the second (extensions `.csv`, `.txt`, `.dat`):

- the delimiter (comma, semicolon, tab, or spaces) is detected automatically;
- blank lines and comment lines starting with `#`, `%`, `//` or `!` are skipped;
- a leading non-numeric line is treated as a header. A unit in the first header cell (`f_THz`, `frequency (GHz)`, `f_Hz`) is used to convert to THz. The second header cell (`T`, `A`, `R`) sets the spectrum type unless `--kind` is given;
- if the frequencies are larger than 100 and neither the header nor `--freq-unit` gives a unit, the file is rejected instead of guessing the unit;
- if there is no header and `--kind auto` is used, the program asks for `--kind A` or `--kind T`;
- rows must contain two finite numbers; any other row is reported as an error with its line number;
- rows are sorted by ascending frequency.

**File names must carry the geometric parameters**, because the swept variable is read from the name, not from the file contents (or give the swept values with `--swept` and `--values`). Examples:

```text
P(360)_delta(2).mat
P(400)_delta(8).csv
l(94).txt
delta(10)_g(6)_l(94).csv
delta2(15)_delta(10)_g(6)_g2(4)_l(94).csv
```

Parentheses (ASCII or full-width) around the number are preferred. A bare form such as `l90.mat` is also accepted when the name is unambiguous. Note that names such as `Fig4_delta2_10.csv` are ambiguous for the bare-name parser; rename them to the pattern above or use `--values`.

A sweep needs at least two readable spectra, and usually five or six.

## Command-line use

```bash
npx tsx src/cli.ts [options] file1 file2 ...
```

| Option | Meaning | Default |
|---|---|---|
| `--kind auto\|A\|T` | Spectrum type. `auto` uses `A` if present, otherwise `T` or `R` (text files: the header). | `auto` |
| `--target open\|shift` | Design goal: open or multiply resonances, or tune the frequency. | `open` |
| `--swept <name>` | Name of the scanned parameter, if it is not obvious from the file names. | inferred |
| `--candidates <a,b,c>` | Candidate degrees of freedom to rank (comma-separated). | none |
| `--targetN <n>` | Target peak count *N\**. | `2` |
| `--fMin <THz>`, `--fMax <THz>` | Optional frequency window. | full range |
| `--freq-unit THz\|GHz\|Hz` | Unit of text files whose header gives no unit. A unit written in the header takes precedence. | none |
| `--values <v1,v2,...>` | Swept values, one per input file in the given order; requires `--swept`. | from names |
| `--tau-f <v>` | Frequency-span threshold τ<sub>F</sub>. | `0.012` THz |
| `--tau-d <v>` | Depth/height-span threshold τ<sub>D</sub>. | `0.06` |
| `--p-min <v>` | Prominence threshold *p*<sub>min</sub>. | `0.08` |
| `--tracking-window <v>` | Half-width of the tracking window. | `0.3` THz |
| `--smooth-width <v>` | Savitzky–Golay window width. | `0.02` THz |
| `--smooth-points <odd>` | Savitzky–Golay window in points (odd, at least 5); overrides `--smooth-width`. | from width |
| `--sg-order <n>` | Savitzky–Golay polynomial order (1–6). | `2` |
| `--shoulder-half <v>` | Half-width of the prominence shoulder window. | `0.09` THz |
| `--merge-dist <v>` | Distance below which two detections are merged. | `0.05` THz |
| `--use-smoothed-levels` | Read resonance levels (depths/heights) from the smoothed spectrum instead of the raw spectrum. | off |
| `--normalize-by bandwidth\|center_freq` | Treat τ<sub>F</sub>, the tracking window, the smoothing width, the shoulder half-width and the merge distance as fractions of the sweep bandwidth or of the centre frequency. | absolute THz |
| `--recommend legacy\|label-free` | Ordering of candidate parameters (see below). | `label-free` |
| `--explored <k=role,...>` | Label-free mode: roles already measured for other parameters (`shift`, `open`, `both`, `weak`). | none |
| `--export-json <file>` | Write a structured JSON report. | none |
| `--export-csv <file>` | Write a structured CSV report, one row per tracked mode. | none |
| `--quiet` | Do not print the text report. | off |

The program prints a text report, the overall role (`shift`, `open`, `both`, or `weak`, corresponding to frequency-shifting, mode-opening, mixed, and ineffective in the paper), the peak-count sequence, and the recommended next parameters.

The default thresholds are those of the paper: τ<sub>F</sub> = 0.012 THz, τ<sub>D</sub> = 0.06, *p*<sub>min</sub> = 0.08, tracking window ±0.3 THz, and a quadratic Savitzky–Golay window of about 0.02 THz. Levels are read from the raw spectrum by default, as in the paper.

### Examples

CSV spectra of the asymmetry sweep:

```bash
npx tsx src/cli.ts --kind T --swept delta --candidates "P, L" --targetN 2 \
  P(400)_delta(0).csv P(400)_delta(2).csv P(400)_delta(4).csv \
  P(400)_delta(6).csv P(400)_delta(8).csv P(400)_delta(10).csv
```

Same sweep with a JSON and a CSV report, and with levels read from the smoothed spectrum:

```bash
npx tsx src/cli.ts --kind T --swept delta --targetN 2 --export-json report.json --export-csv report.csv \
  --use-smoothed-levels P(400)_delta(*).csv
```

Files whose names do not carry the parameters:

```bash
npx tsx src/cli.ts --kind A --swept l --values 90,92,94,96,98 --targetN 3 run1.txt run2.txt run3.txt run4.txt run5.txt
```

### Dimensionless settings

With `--normalize-by bandwidth` or `--normalize-by center_freq`, the frequency settings are multiplied by the bandwidth (maximum minus minimum frequency of the spectra used) or by the centre frequency of that range. To reproduce the paper thresholds, pass the paper value divided by that scale, for example `--normalize-by bandwidth --tau-f 0.0285714` for a bandwidth of 0.42 THz (0.012 / 0.42). If no values are passed, the numeric defaults (0.012, 0.3, 0.02, 0.09, 0.05) are themselves multiplied by the scale. τ<sub>D</sub> and *p*<sub>min</sub> are not frequencies and are never scaled.

### Recommendation modes

- `label-free` (default): parameter names are not inspected. Candidates are listed in input order (parameters held fixed in the sweep, then the names given with `--candidates`). The recommendation uses only the measured role of the swept parameter, the peak-count sequence and *N\**, and, if supplied with `--explored`, roles already measured for other candidates. Candidates not yet examined are reported as unexplored; their order is not a ranking.
- `legacy` (optional, matching the submitted version): candidate degrees of freedom are ordered by a keyword heuristic on parameter names; names whose tokens indicate an asymmetry, an angle, or a gap (for example `delta`, `asymmetry`, `theta`, `gap`) are listed first.

The classification of the swept parameter itself never uses parameter names in either mode.

### Structured report

The JSON report contains `parameter_label`, `assigned_role`, `peak_counts`, `target_peak_count`, `delta_N`, `band_multiplying` (peak count increases while the role is frequency-shifting or ineffective), `tracked_modes` (label, `delta_F_THz`, `delta_D`, slopes, role, and the tracked frequency and level at each sweep point), `recommendation` (mode, candidates, explored/unexplored lists, action, text), `thresholds_used`, `smoothing` (order, window, whether levels come from the raw or smoothed spectrum), and `provenance` (input file names with SHA-256 checksums, files used, skipped files). The CSV report has one row per tracked mode with the same summary fields.

## Function API

```ts
import { analyzeFiles, DEFAULT_SETTINGS } from "./src/lib/compass/analyze";

const result = analyzeFiles(files, {
  kind: "T",            // "auto" | "A" | "T"
  target: "open",
  candidates: "P, L",
  targetN: 2,
  settings: { ...DEFAULT_SETTINGS, recommend: "label-free", useSmoothedLevels: false },
});
```

Each entry of `files` is `{ name, buffer }` for a `.mat` file or `{ name, spectrum }` for a text spectrum, where `spectrum` is `{ freq, y, kind }` with `freq` in THz (`readTextSpectrum` in `src/lib/text/readText.ts` returns this from text). Any setting omitted from `settings` keeps its paper default. The result includes `settings` (the resolved settings, including the effective thresholds after normalization), `deltaN`, `bandMultiplying` and `recommendation`.

## Reproducing Table 2

The FDTD spectra used in Table 2 of the submitted manuscript are included under `tests/inputs/<sweep>/` (31 CSV files, renamed to parameter-style names; see **Test data** below). Run the six sweeps below from the repository root.

1. Period sweep of the quasi-BIC metasensor at δ = 2 µm (*N\** = 2):

```bash
npx tsx src/cli.ts --kind T --target open --swept P --candidates "delta, L" --targetN 2 \
  tests/inputs/c1_P_d2/P(360)_delta(2).csv tests/inputs/c1_P_d2/P(380)_delta(2).csv \
  tests/inputs/c1_P_d2/P(400)_delta(2).csv tests/inputs/c1_P_d2/P(420)_delta(2).csv tests/inputs/c1_P_d2/P(440)_delta(2).csv
```

Expected overall role: `shift` (frequency-shifting). Peak-count sequence: 2, 2, 2, 2, 2.

2. Period sweep at δ = 8 µm (consistency check): the same command with `tests/inputs/c1_P_d8/` and `_delta(8)` file names. Expected overall role: `shift`; peak counts 2, 2, 2, 2, 2.

3. Asymmetry sweep at P = 400 µm:

```bash
npx tsx src/cli.ts --kind T --target open --swept delta --candidates "P, L" --targetN 2 \
  tests/inputs/c1_delta/P(400)_delta(0).csv tests/inputs/c1_delta/P(400)_delta(2).csv tests/inputs/c1_delta/P(400)_delta(4).csv \
  tests/inputs/c1_delta/P(400)_delta(6).csv tests/inputs/c1_delta/P(400)_delta(8).csv tests/inputs/c1_delta/P(400)_delta(10).csv
```

Expected overall role: `open` (mode-opening). Peak-count sequence: 0, 2, 2, 2, 2, 2.

4. Patch-length sweep of the gap-free MIM absorber (*N\** = 3):

```bash
npx tsx src/cli.ts --kind A --target open --swept l --candidates "delta, gap" --targetN 3 \
  tests/inputs/c2_l/l(90).csv tests/inputs/c2_l/l(92).csv tests/inputs/c2_l/l(94).csv tests/inputs/c2_l/l(96).csv tests/inputs/c2_l/l(98).csv
```

Expected overall role: `shift`. Peak-count sequence: 1, 1, 1, 1, 1.

5. First-gap offset sweep (g = 6 µm, l = 94 µm):

```bash
npx tsx src/cli.ts --kind A --target open --swept delta --candidates "delta2, gap, l" --targetN 3 \
  tests/inputs/c2_delta/delta(0)_g(6)_l(94).csv tests/inputs/c2_delta/delta(5)_g(6)_l(94).csv tests/inputs/c2_delta/delta(10)_g(6)_l(94).csv \
  tests/inputs/c2_delta/delta(15)_g(6)_l(94).csv tests/inputs/c2_delta/delta(20)_g(6)_l(94).csv
```

Expected overall role: `shift` with Δ*N* = 1. Peak-count sequence: 1, 2, 2, 2, 2.

6. Second-gap offset sweep (first gap at δ = 10 µm, g<sub>2</sub> = 4 µm):

```bash
npx tsx src/cli.ts --kind A --target open --swept delta2 --candidates "l, g" --targetN 3 \
  tests/inputs/c2_delta2/delta2(0)_delta(10)_g(6)_g2(4)_l(94).csv tests/inputs/c2_delta2/delta2(10)_delta(10)_g(6)_g2(4)_l(94).csv \
  tests/inputs/c2_delta2/delta2(15)_delta(10)_g(6)_g2(4)_l(94).csv tests/inputs/c2_delta2/delta2(20)_delta(10)_g(6)_g2(4)_l(94).csv \
  tests/inputs/c2_delta2/delta2(25)_delta(10)_g(6)_g2(4)_l(94).csv
```

Expected overall role: `shift` with Δ*N* = 1. Peak-count sequence: 2, 3, 3, 3, 3.

The same commands work with the corresponding `.mat` exports.

## Robustness analysis

`robustness/` contains the noise and sparse-sampling tests of Section 3.3 and the script that recomputes the engine tables; see `robustness/README.md`.

## Test data

`tests/inputs/` contains the 31 CSV spectra of the **submitted** manuscript (Case 1: cross-hole metasensor, plate thickness 20 µm, δ ≤ 10 µm; Case 2: the submitted absorber sweeps), renamed to parameter-style names. They are included so the commands above and the label-ablation test run from a fresh clone. The revised common-setup spectra (Case 1 plate thickness 50 µm, δ = 0–50 µm, and the rerun Case 2 two-gap sweeps) will be added in a later release, after those simulations are finished.

## Tests

```bash
npm run typecheck                 # TypeScript type check
npx tsx tests/ablation_labels.ts  # semantic vs anonymized parameter labels, using tests/inputs/
```

## Browser interface

`src/compass-app.tsx` is the React user interface described in the paper (drag-and-drop files, run the classifier, copy the report). It accepts `.mat`, `.csv`, `.txt` and `.dat` files, and its advanced-settings panel exposes the thresholds, the smoothed-level switch, the dimensionless option and the recommendation mode. It is a component, not a stand-alone site: it expects a React 18 host with Tailwind-style utility classes and the packages `lucide-react` and `recharts`. The classifier itself does not depend on that interface; the command-line runner is sufficient to obtain the classifications in the paper.

## Data availability

The original contributions presented in this study are included in the article and its Supplementary Materials. The simulated spectra supporting the classification results (Figures 3–5) are provided as a minimal dataset in the Supplementary Materials, and the classification and robustness-analysis code is publicly available at https://github.com/SDUMrTina/-MetaCompass- and https://doi.org/10.5281/zenodo.24774653. Further inquiries can be directed to the corresponding author.

## License

MIT License. Copyright (c) 2026 Chengjun Tian.
