# MetaCompass

MetaCompass is a rule-based (not machine-learning) program that reads a short geometric sweep of a terahertz metasurface sensor—typically four to six spectra—and classifies the scanned parameter as frequency-shifting, mode-opening, mixed, or ineffective. It then recommends the next degree of freedom to examine.

The classifier is described in the accompanying article:

> Chengjun Tian, Yanpeng Shi, Mengya Pan, Chunting Guo, Conghui Guo and Yifei Zhang, “A Rule-Based Method to Identify the Local Spectral-Response Role of Geometric Parameters in Multiband Terahertz Metasurfaces from a Short Parameter Sweep,” *Sensors*, 2026. Manuscript under review.

This repository contains the classification engine (`src/lib/compass/analyze.ts`), the Lumerical `.mat` reader (`src/lib/mat/readMat.ts`), the two-column CSV/TXT reader (`src/lib/text/readText.ts`), the command-line runner (`src/cli.ts`), the browser user interface (`src/compass-app.tsx`), and the robustness scripts (`robustness/`).

Revision additions (relative to the version used for the submitted manuscript): direct import of two-column CSV/TXT spectra, structured JSON/CSV report export, command-line and API settings for the detection and classification thresholds, an optional switch to read resonance levels from the smoothed spectrum, an optional dimensionless interpretation of the frequency settings, and a label-free recommendation mode (now the default) that does not use parameter-name keywords. In v1.2.0, overall-role aggregation returns mixed when any tracked mode is mixed, or when some modes are opening and some are shifting.

The example spectra in this repository are the recomputed spectra used in the revised manuscript. The classification engine is unchanged from v1.2.0.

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
P(380)_delta(40).txt
P(400)_delta(40).txt
l(94).txt
delta(10).txt
delta2(16).txt
```

Parentheses (ASCII or full-width) around the number are preferred. A bare form such as `l90.mat` is also accepted when the name is unambiguous. Names that omit the parentheses, such as `P380_delta(0).txt`, do not expose every parameter to the name parser; pass `--swept` and `--values` in that case.

A sweep needs at least two readable spectra, and usually four to six.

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
| `--normalize-by bandwidth\|center_freq` | Treat τ<sub>F</sub>, the tracking window, the smoothing width, the shoulder half-width and the merge distance as fractions of the sweep bandwidth or of the center frequency. | absolute THz |
| `--recommend legacy\|label-free` | Ordering of candidate parameters (see below). | `label-free` |
| `--explored <k=role,...>` | Label-free mode: roles already measured for other parameters (`shift`, `open`, `both`, `weak`). | none |
| `--export-json <file>` | Write a structured JSON report. | none |
| `--export-csv <file>` | Write a structured CSV report, one row per tracked mode. | none |
| `--quiet` | Do not print the text report. | off |

The program prints a text report, the overall role (`shift`, `open`, `both`, or `weak`, corresponding to frequency-shifting, mode-opening, mixed, and ineffective in the paper), the peak-count sequence, and the recommended next parameters.

The default thresholds are those of the paper: τ<sub>F</sub> = 0.012 THz, τ<sub>D</sub> = 0.06, *p*<sub>min</sub> = 0.08, tracking window ±0.3 THz, and a quadratic Savitzky–Golay window of about 0.02 THz. Levels are read from the raw spectrum by default, as in the paper.

### Examples

Text spectra of the asymmetry sweep:

```bash
npx tsx src/cli.ts --kind T --swept delta --candidates "P, L, R1" --targetN 2 \
  "tests/inputs/case1/P(400)_delta(0).txt" "tests/inputs/case1/P(400)_delta(10).txt" \
  "tests/inputs/case1/P(400)_delta(20).txt" "tests/inputs/case1/P(400)_delta(30).txt" \
  "tests/inputs/case1/P(400)_delta(40).txt" "tests/inputs/case1/P(400)_delta(50).txt"
```

Same sweep with a JSON and a CSV report, and with levels read from the smoothed spectrum:

```bash
npx tsx src/cli.ts --kind T --swept delta --targetN 2 --export-json report.json --export-csv report.csv \
  --use-smoothed-levels "tests/inputs/case1/P(400)_delta(0).txt" "tests/inputs/case1/P(400)_delta(10).txt" \
  "tests/inputs/case1/P(400)_delta(20).txt" "tests/inputs/case1/P(400)_delta(30).txt" \
  "tests/inputs/case1/P(400)_delta(40).txt" "tests/inputs/case1/P(400)_delta(50).txt"
```

Swept values can also be given explicitly, which is required when the file names do not carry the parameters:

```bash
npx tsx src/cli.ts --kind A --swept l --values 90,92,94,96,98 --targetN 3 \
  "tests/inputs/case2/l(90).txt" "tests/inputs/case2/l(92).txt" "tests/inputs/case2/l(94).txt" \
  "tests/inputs/case2/l(96).txt" "tests/inputs/case2/l(98).txt"
```

### Dimensionless settings

With `--normalize-by bandwidth` or `--normalize-by center_freq`, the frequency settings are multiplied by the bandwidth (maximum minus minimum frequency of the spectra used) or by the center frequency of that range. To reproduce the paper thresholds, pass the paper value divided by that scale, for example `--normalize-by bandwidth --tau-f 0.024` for a bandwidth of 0.50 THz (0.012 / 0.50). If no values are passed, the numeric defaults (0.012, 0.3, 0.02, 0.09, 0.05) are themselves multiplied by the scale. τ<sub>D</sub> and *p*<sub>min</sub> are not frequencies and are never scaled.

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

The FDTD spectra used in Table 2 are included under `tests/inputs/case1/` and `tests/inputs/case2/` (see **Test data** below). Run all 13 sweeps from the repository root with:

```bash
npx tsx tests/reproduce_sweeps.ts
```

The same classifications can be obtained with the command-line runner. Sweeps whose file names already carry the scanned parameter can be listed directly. Sweeps that reuse a shared spectrum, or whose names omit parentheses around one parameter, need `--swept` and `--values`.

1. Period sweep of the cross-hole metasensor at δ = 40 µm (*N\** = 2):

```bash
npx tsx src/cli.ts --kind T --target open --swept P --candidates "delta, L, R1" --targetN 2 \
  "tests/inputs/case1/P(380)_delta(40).txt" "tests/inputs/case1/P(400)_delta(40).txt" \
  "tests/inputs/case1/P(420)_delta(40).txt" "tests/inputs/case1/P(440)_delta(40).txt"
```

Expected overall role: `both` (mixed). Peak-count sequence: 2, 2, 2, 2.

2. Asymmetry sweep at P = 400 µm:

```bash
npx tsx src/cli.ts --kind T --target open --swept delta --candidates "P, L, R1" --targetN 2 \
  "tests/inputs/case1/P(400)_delta(0).txt" "tests/inputs/case1/P(400)_delta(10).txt" \
  "tests/inputs/case1/P(400)_delta(20).txt" "tests/inputs/case1/P(400)_delta(30).txt" \
  "tests/inputs/case1/P(400)_delta(40).txt" "tests/inputs/case1/P(400)_delta(50).txt"
```

Expected overall role: `open` (mode-opening). Peak-count sequence: 1, 1, 1, 1, 2, 2.

3. Asymmetry sweep at P = 380 µm:

```bash
npx tsx src/cli.ts --kind T --target open --swept delta --candidates "P, L, R1" --targetN 2 \
  --values 0,20,40,50 \
  "tests/inputs/case1/P380_delta(0).txt" "tests/inputs/case1/P380_delta(20).txt" \
  "tests/inputs/case1/P380_delta(40).txt" "tests/inputs/case1/P380_delta(50).txt"
```

Expected overall role: `open`. Peak-count sequence: 1, 1, 2, 2.

4. Asymmetry sweep at P = 420 µm:

```bash
npx tsx src/cli.ts --kind T --target open --swept delta --candidates "P, L, R1" --targetN 2 \
  --values 0,20,40,50 \
  "tests/inputs/case1/P420_delta(0).txt" "tests/inputs/case1/P420_delta(20).txt" \
  "tests/inputs/case1/P420_delta(40).txt" "tests/inputs/case1/P420_delta(50).txt"
```

Expected overall role: `open`. Peak-count sequence: 1, 1, 2, 2.

5. Arm-length sweep at P = 400 µm. The L = 280 µm point is the shared spectrum `P(400)_delta(40).txt`:

```bash
npx tsx src/cli.ts --kind T --target open --swept L --candidates "P, delta, R1" --targetN 2 \
  --values 260,280,300,320 \
  "tests/inputs/case1/L(260).txt" "tests/inputs/case1/P(400)_delta(40).txt" \
  "tests/inputs/case1/L(300).txt" "tests/inputs/case1/L(320).txt"
```

Expected overall role: `both`. Peak-count sequence: 2, 2, 1, 1.

6. Corner-radius sweep at P = 400 µm. The R<sub>1</sub> = 80 µm point is the same shared spectrum:

```bash
npx tsx src/cli.ts --kind T --target open --swept R1 --candidates "P, delta, L" --targetN 2 \
  --values 60,70,80,90 \
  "tests/inputs/case1/R1(60).txt" "tests/inputs/case1/R1(70).txt" \
  "tests/inputs/case1/P(400)_delta(40).txt" "tests/inputs/case1/R1(90).txt"
```

Expected overall role: `open`. Peak-count sequence: 1, 2, 2, 2.

7. Patch-length sweep of the gap-free absorber (*N\** = 3):

```bash
npx tsx src/cli.ts --kind A --target open --swept l --candidates "delta, delta2" --targetN 3 \
  "tests/inputs/case2/l(90).txt" "tests/inputs/case2/l(92).txt" "tests/inputs/case2/l(94).txt" \
  "tests/inputs/case2/l(96).txt" "tests/inputs/case2/l(98).txt"
```

Expected overall role: `both`. Peak-count sequence: 1, 1, 1, 1, 1.

8. First-gap offset sweep:

```bash
npx tsx src/cli.ts --kind A --target open --swept delta --candidates "delta2, l" --targetN 3 \
  "tests/inputs/case2/delta(0).txt" "tests/inputs/case2/delta(5).txt" "tests/inputs/case2/delta(10).txt" \
  "tests/inputs/case2/delta(15).txt" "tests/inputs/case2/delta(20).txt"
```

Expected overall role: `both` with Δ*N* = 1. Peak-count sequence: 1, 2, 2, 2, 2.

9. Second-gap offset sweep:

```bash
npx tsx src/cli.ts --kind A --target open --swept delta2 --candidates "delta, l" --targetN 3 \
  "tests/inputs/case2/delta2(12).txt" "tests/inputs/case2/delta2(14).txt" "tests/inputs/case2/delta2(16).txt" \
  "tests/inputs/case2/delta2(18).txt" "tests/inputs/case2/delta2(20).txt"
```

Expected overall role: `both`. Peak-count sequence: 3, 3, 3, 3, 3.

10. Auxiliary period sweep at δ = 0 µm:

```bash
npx tsx src/cli.ts --kind T --target open --swept P --targetN 2 --values 380,400,420 \
  "tests/inputs/case1/P380_delta(0).txt" "tests/inputs/case1/P(400)_delta(0).txt" \
  "tests/inputs/case1/P420_delta(0).txt"
```

Expected overall role: `shift`. Peak-count sequence: 1, 1, 1.

11. Auxiliary period sweep at δ = 20 µm:

```bash
npx tsx src/cli.ts --kind T --target open --swept P --targetN 2 --values 380,400,420 \
  "tests/inputs/case1/P380_delta(20).txt" "tests/inputs/case1/P(400)_delta(20).txt" \
  "tests/inputs/case1/P420_delta(20).txt"
```

Expected overall role: `shift`. Peak-count sequence: 1, 1, 1.

12. Auxiliary period sweep at δ = 40 µm:

```bash
npx tsx src/cli.ts --kind T --target open --swept P --targetN 2 --values 380,400,420 \
  "tests/inputs/case1/P(380)_delta(40).txt" "tests/inputs/case1/P(400)_delta(40).txt" \
  "tests/inputs/case1/P(420)_delta(40).txt"
```

Expected overall role: `both`. Peak-count sequence: 2, 2, 2.

13. Auxiliary period sweep at δ = 50 µm:

```bash
npx tsx src/cli.ts --kind T --target open --swept P --targetN 2 --values 380,400,420 \
  "tests/inputs/case1/P380_delta(50).txt" "tests/inputs/case1/P(400)_delta(50).txt" \
  "tests/inputs/case1/P420_delta(50).txt"
```

Expected overall role: `both`. Peak-count sequence: 2, 2, 2.

## Robustness analysis

`robustness/` contains the threshold, noise, sparse-sampling, and tracking-window tests of Section 3.3 and the script that recomputes the engine tables; see `robustness/README.md`.

## Test data

`tests/inputs/case1/` and `tests/inputs/case2/` contain the formatted sweep spectra used for Table 2: the cross-hole metasensor sweeps (plate thickness 50 µm) and the absorber sweeps (no gap, one gap, and two gaps). The files are included so the commands above, `tests/reproduce_sweeps.ts`, and the label-ablation test run from a fresh clone.

## Tests

```bash
npm run typecheck                 # TypeScript type check
npx tsx tests/reproduce_sweeps.ts # reproduce the 13 Table 2 sweeps
npx tsx tests/ablation_labels.ts  # semantic vs anonymized parameter labels, using tests/inputs/
```

## Browser interface

`src/compass-app.tsx` is the React user interface described in the paper (drag-and-drop files, run the classifier, copy the report). It accepts `.mat`, `.csv`, `.txt` and `.dat` files, and its advanced-settings panel exposes the thresholds, the smoothed-level switch, the dimensionless option and the recommendation mode. It is a component, not a stand-alone site: it expects a React 18 host with Tailwind-style utility classes and the packages `lucide-react` and `recharts`. The classifier itself does not depend on that interface; the command-line runner is sufficient to obtain the classifications in the paper.

## Data availability

The original contributions presented in this study are included in the article and its Supplementary Materials. The simulated spectra supporting the classification results (Figures 3–5) are included under `tests/inputs/`, and the classification and robustness-analysis code is publicly available at https://github.com/SDUMrTina/-MetaCompass- and https://doi.org/10.5281/zenodo.24774653. Further inquiries can be directed to the corresponding author.

## License

MIT License. Copyright (c) 2026 Chengjun Tian.
