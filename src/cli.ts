/**
 * Command-line runner for the MetaCompass classifier.
 *
 * Usage:
 *   npx tsx src/cli.ts [options] file1 file2 ...
 *
 * Inputs: Lumerical .mat files, or two-column CSV/TXT/DAT spectra (frequency, value).
 * File names must carry the geometric parameters (e.g. P(400)_delta(2).mat or .csv),
 * or the swept values can be given with --values.
 *
 * Options:
 *   --kind auto|A|T          Spectrum type (default: auto; text files use the header if present)
 *   --target open|shift      Design goal (default: open)
 *   --swept <name>           Swept parameter key, if not obvious from the file names
 *   --candidates <list>      Comma-separated candidate degrees of freedom
 *   --targetN <n>            Target peak count N* (default: 2)
 *   --fMin <THz>             Optional lower frequency bound
 *   --fMax <THz>             Optional upper frequency bound
 *   --freq-unit THz|GHz|Hz   Frequency unit of text files without a unit in the header
 *   --values <v1,v2,...>     Swept values, one per input file in the given order (overrides names)
 *   --tau-f <v>              Frequency-span threshold (default 0.012 THz; ratio if --normalize-by)
 *   --tau-d <v>              Depth/height-span threshold (default 0.06)
 *   --p-min <v>              Prominence threshold pmin (default 0.08)
 *   --tracking-window <v>    Tracking window half-width (default 0.3 THz; ratio if --normalize-by)
 *   --smooth-width <THz>     Savitzky-Golay window width (default 0.02 THz)
 *   --smooth-points <odd>    Savitzky-Golay window in points (overrides --smooth-width)
 *   --sg-order <n>           Savitzky-Golay polynomial order (default 2)
 *   --shoulder-half <THz>    Prominence shoulder half-width (default 0.09 THz)
 *   --merge-dist <THz>       Merge distance (default 0.05 THz)
 *   --use-smoothed-levels    Read resonance levels from the smoothed spectrum (default: raw)
 *   --normalize-by bandwidth|center_freq
 *                            Interpret tau-f, tracking window, smoothing width, shoulder half-width
 *                            and merge distance as fractions of the sweep bandwidth or centre frequency
 *   --recommend legacy|label-free
 *                            Candidate ordering: label-free (default; input order, uses only measured roles) or
 *                            legacy (keyword heuristic from the submitted paper)
 *   --explored <k=role,...>  Label-free mode: roles already measured for other parameters
 *                            (role = shift | open | both | weak)
 *   --export-json <file>     Write a structured JSON report
 *   --export-csv <file>      Write a structured CSV report (one row per tracked mode)
 *   --quiet                  Do not print the text report
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  analyzeFiles,
  DEFAULT_SETTINGS,
  ROLE_EN,
  type Analysis,
  type LoadedFile,
  type Role,
  type Settings,
  type SpectrumKind,
  type Target,
} from "@/lib/compass/analyze";
import { readTextSpectrum, type FreqUnit } from "@/lib/text/readText";

const VALUE_FLAGS = new Set([
  "--kind", "--target", "--swept", "--candidates", "--targetN", "--fMin", "--fMax", "--freq-unit", "--values",
  "--tau-f", "--tau-d", "--p-min", "--tracking-window", "--smooth-width", "--smooth-points", "--sg-order",
  "--shoulder-half", "--merge-dist", "--normalize-by", "--recommend", "--explored", "--export-json", "--export-csv",
]);
const BOOL_FLAGS = new Set(["--use-smoothed-levels", "--quiet", "--help"]);

function fail(msg: string): never {
  console.error("Error:", msg);
  process.exit(1);
}

const argv = process.argv.slice(2);
const opts = new Map<string, string>();
const bools = new Set<string>();
const paths: string[] = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (VALUE_FLAGS.has(a)) {
    if (i + 1 >= argv.length) fail(`${a} needs a value`);
    opts.set(a, argv[++i]);
  } else if (BOOL_FLAGS.has(a)) {
    bools.add(a);
  } else if (a.startsWith("--")) {
    fail(`Unknown option: ${a}`);
  } else {
    paths.push(a);
  }
}
if (bools.has("--help") || paths.length < 2) {
  console.error("Usage: npx tsx src/cli.ts [options] file1 file2 ...   (see header of src/cli.ts)");
  process.exit(bools.has("--help") ? 0 : 1);
}

function num(flag: string, fallback: number, check: (v: number) => boolean = (v) => v >= 0): number {
  if (!opts.has(flag)) return fallback;
  const v = Number(opts.get(flag));
  if (!Number.isFinite(v) || !check(v)) fail(`${flag} must be a valid number`);
  return v;
}
function oneOf<T extends string>(flag: string, allowed: readonly T[], fallback: T): T {
  const v = (opts.get(flag) ?? fallback) as T;
  if (!allowed.includes(v)) fail(`${flag} must be one of ${allowed.join("|")}`);
  return v;
}

const kind = oneOf("--kind", ["auto", "A", "T"] as const, "auto") as SpectrumKind;
const target = oneOf("--target", ["open", "shift"] as const, "open") as Target;
const freqUnit = opts.has("--freq-unit") ? (oneOf("--freq-unit", ["THz", "GHz", "Hz"] as const, "THz") as FreqUnit) : undefined;

const settings: Partial<Settings> = {
  tauF: num("--tau-f", DEFAULT_SETTINGS.tauF),
  tauD: num("--tau-d", DEFAULT_SETTINGS.tauD),
  pMin: num("--p-min", DEFAULT_SETTINGS.pMin),
  trackingWindow: num("--tracking-window", DEFAULT_SETTINGS.trackingWindow, (v) => v > 0),
  smoothWidth: num("--smooth-width", DEFAULT_SETTINGS.smoothWidth),
  smoothPoints: opts.has("--smooth-points") ? num("--smooth-points", 0, (v) => Number.isInteger(v) && v >= 5 && v % 2 === 1) : null,
  sgOrder: num("--sg-order", DEFAULT_SETTINGS.sgOrder, (v) => Number.isInteger(v) && v >= 1 && v <= 6),
  shoulderHalf: num("--shoulder-half", DEFAULT_SETTINGS.shoulderHalf, (v) => v > 0),
  mergeDist: num("--merge-dist", DEFAULT_SETTINGS.mergeDist, (v) => v > 0),
  useSmoothedLevels: bools.has("--use-smoothed-levels"),
  normalizeBy: oneOf("--normalize-by", ["none", "bandwidth", "center_freq"] as const, "none"),
  recommend: oneOf("--recommend", ["legacy", "label-free"] as const, "label-free"),
  explored: {},
};
if (opts.has("--explored")) {
  for (const item of opts.get("--explored")!.split(/[,，]/).map((s) => s.trim()).filter(Boolean)) {
    const [k, role] = item.split("=").map((s) => s.trim());
    if (!k || !["shift", "open", "both", "weak"].includes(role)) fail(`--explored expects key=role, got "${item}"`);
    settings.explored![k] = role as Role;
  }
}

const values = opts.has("--values") ? opts.get("--values")!.split(/[,，\s]+/).filter(Boolean).map(Number) : null;
if (values && (values.length !== paths.length || values.some((v) => !Number.isFinite(v)))) {
  fail("--values must give one finite number per input file");
}
const sweptForValues = opts.get("--swept");
if (values && !sweptForValues) fail("--values requires --swept <name>");

const provenance: { file: string; sha256: string; format: string; detail?: string }[] = [];
const loaded: LoadedFile[] = paths.map((p, i) => {
  const buf = fs.readFileSync(p);
  const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
  let name = path.basename(p);
  if (values) name = `${sweptForValues}(${values[i]})${path.extname(name)}`;
  const ext = path.extname(p).toLowerCase();
  if (ext === ".csv" || ext === ".txt" || ext === ".dat") {
    let spec;
    try {
      spec = readTextSpectrum(buf.toString("utf8"), { freqUnit, kind });
    } catch (e) {
      fail(`${p}: ${e instanceof Error ? e.message : String(e)}`);
    }
    provenance.push({ file: path.basename(p), sha256, format: "text", detail: `delimiter=${spec.delimiter}; unit=${spec.unit}; header=${spec.header ? spec.header.join("|") : "none"}` });
    return { name, spectrum: { freq: spec.freq, y: spec.y, kind: spec.kind } };
  }
  if (ext !== ".mat") fail(`${p}: unsupported extension (use .mat, .csv, .txt or .dat)`);
  provenance.push({ file: path.basename(p), sha256, format: "mat" });
  const copy = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return { name, buffer: copy as ArrayBuffer };
});

const fMin = opts.has("--fMin") ? Number(opts.get("--fMin")) : undefined;
const fMax = opts.has("--fMax") ? Number(opts.get("--fMax")) : undefined;
const targetN = opts.has("--targetN") ? Number(opts.get("--targetN")) : undefined;

let result: Analysis;
try {
  result = analyzeFiles(loaded, {
    kind,
    target,
    sweptKey: opts.get("--swept"),
    candidates: opts.get("--candidates") ?? "",
    fMin,
    fMax,
    targetN,
    settings,
  });
} catch (e) {
  fail(e instanceof Error ? e.message : String(e));
}

if (!bools.has("--quiet")) {
  console.log(result.report);
  console.log("");
  console.log(
    `overall=${result.overall}  peakCounts=${result.peakCounts.join(",")}  next=${result.nextKeys.join(", ") || "(none)"}`,
  );
}

function structured(r: Analysis) {
  const s = r.settings;
  return {
    parameter_label: r.sweptKey,
    spectrum_kind: r.kind,
    fixed_parameters: Object.fromEntries(r.fixed.map((f) => [f.key, f.value])),
    assigned_role: ROLE_EN[r.overall],
    assigned_role_code: r.overall,
    peak_counts: r.peakCounts,
    target_peak_count: r.targetN,
    max_peak_count: r.maxPeakCount,
    delta_N: r.deltaN,
    band_multiplying: r.bandMultiplying,
    tracked_modes: r.modes.map((m, i) => ({
      label: m.label,
      delta_F_THz: m.freqSpan,
      delta_D: m.depthSpan,
      slope_F: m.slopeF,
      slope_D: m.slopeD,
      role: ROLE_EN[m.role],
      role_code: m.role,
      present_count: r.diagnostics[i].presentCount,
      total_count: r.diagnostics[i].totalCount,
      partial_presence: r.diagnostics[i].partialPresence,
      presence_note: r.diagnostics[i].presenceNote,
      depth_trend: r.diagnostics[i].depthTrend,
      points: r.rows.map((row) => ({
        value: row.value,
        freq_THz: row.cells[i]?.freq ?? null,
        level: row.cells[i]?.depth ?? null,
        prominence: row.cells[i]?.prominence ?? null,
      })),
    })),
    delta_F: r.modes.map((m) => m.freqSpan),
    delta_D: r.modes.map((m) => m.depthSpan),
    recommendation: {
      ...r.recommendation,
      next_candidates: r.nextKeys,
      text: r.report.split("三、下一步")[1]?.split("四、对照表")[0]?.trim() ?? "",
    },
    thresholds_used: {
      tau_F_input: s.tauF,
      tau_F_effective_THz: s.effective.tauF,
      tau_D: s.tauD,
      p_min: s.pMin,
      tracking_window_input: s.trackingWindow,
      tracking_window_effective_THz: s.effective.trackingWindow,
      shoulder_half_effective_THz: s.effective.shoulderHalf,
      merge_dist_effective_THz: s.effective.mergeDist,
      normalize_by: s.normalizeBy,
      normalization_scale_THz: s.scale,
      sweep_bandwidth_THz: s.bandwidth,
      sweep_center_frequency_THz: s.centerFreq,
    },
    smoothing: {
      method: "Savitzky-Golay",
      order: s.sgOrder,
      window_THz: s.smoothPoints == null ? s.effective.smoothWidth : null,
      window_points: s.smoothPoints,
      levels_read_from: s.useSmoothedLevels ? "smoothed spectrum" : "raw spectrum",
    },
    provenance: {
      program: "MetaCompass",
      version: "1.2.0",
      generated_utc: new Date().toISOString(),
      inputs: provenance,
      files_used: r.rows.map((row) => row.file),
      skipped_files: r.files.filter((f) => f.error).map((f) => ({ name: f.name, error: f.error })),
    },
  };
}

function csvEscape(v: unknown): string {
  if (v == null) return "";
  const s = typeof v === "number" ? String(v) : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(r: Analysis): string {
  const j = structured(r);
  const header = [
    "parameter_label", "assigned_role", "peak_counts", "delta_N", "band_multiplying", "target_peak_count",
    "mode", "delta_F_THz", "delta_D", "slope_F", "slope_D", "mode_role",
    "tau_F_effective_THz", "tau_D", "p_min", "tracking_window_effective_THz", "normalize_by",
    "smoothing_order", "levels_read_from", "recommendation_mode", "next_candidates", "input_files",
  ];
  const rows = j.tracked_modes.map((m) => [
    j.parameter_label, j.assigned_role, j.peak_counts.join(" "), j.delta_N, j.band_multiplying, j.target_peak_count,
    m.label, m.delta_F_THz, m.delta_D, m.slope_F, m.slope_D, m.role,
    j.thresholds_used.tau_F_effective_THz, j.thresholds_used.tau_D, j.thresholds_used.p_min,
    j.thresholds_used.tracking_window_effective_THz, j.thresholds_used.normalize_by,
    j.smoothing.order, j.smoothing.levels_read_from, j.recommendation.mode, r.nextKeys.join(" "),
    j.provenance.inputs.map((p) => p.file).join(" "),
  ]);
  return [header, ...rows].map((row) => row.map(csvEscape).join(",")).join("\n") + "\n";
}

if (opts.has("--export-json")) fs.writeFileSync(opts.get("--export-json")!, JSON.stringify(structured(result), null, 2) + "\n");
if (opts.has("--export-csv")) fs.writeFileSync(opts.get("--export-csv")!, toCsv(result));
