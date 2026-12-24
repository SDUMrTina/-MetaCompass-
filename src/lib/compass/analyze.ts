import { parseFileName, readMatBuffer } from "@/lib/mat/readMat";

export type SpectrumKind = "auto" | "A" | "T";
export type Target = "open" | "shift";
export type Role = "shift" | "open" | "both" | "weak";

/**
 * One input spectrum. Either a MATLAB buffer (buffer) or a spectrum already read from a
 * two-column CSV/TXT file (spectrum, frequencies in THz). spectrum.kind is the type inferred
 * from the text header, if any.
 */
export type LoadedFile = {
  name: string;
  buffer?: ArrayBuffer;
  spectrum?: { freq: number[]; y: number[]; kind: "A" | "T" | null };
};

/** Detection, tracking and classification settings. Defaults are the values validated in the paper. */
export type Settings = {
  tauF: number; // frequency-span threshold, THz (paper 0.012)
  tauD: number; // depth/height-span threshold (paper 0.06)
  pMin: number; // prominence threshold pmin (paper 0.08)
  trackingWindow: number; // half-width of the tracking window, THz (paper 0.3)
  smoothWidth: number; // Savitzky-Golay window width, THz (paper 0.02)
  smoothPoints: number | null; // SG window in points (odd); overrides smoothWidth when set
  sgOrder: number; // SG polynomial order (paper 2)
  shoulderHalf: number; // half-width of the prominence shoulder window, THz (paper 0.09)
  mergeDist: number; // merge distance, THz (paper 0.05)
  useSmoothedLevels: boolean; // read levels from the SG-smoothed spectrum (paper: false)
  normalizeBy: "none" | "bandwidth" | "center_freq"; // dimensionless interpretation of frequency settings
  recommend: "legacy" | "label-free"; // candidate ordering / recommendation wording
  explored: Record<string, Role>; // label-free mode: roles already measured for other parameters
};

export const DEFAULT_SETTINGS: Settings = {
  tauF: 0.012,
  tauD: 0.06,
  pMin: 0.08,
  trackingWindow: 0.3,
  smoothWidth: 0.02,
  smoothPoints: null,
  sgOrder: 2,
  shoulderHalf: 0.09,
  mergeDist: 0.05,
  useSmoothedLevels: false,
  normalizeBy: "none",
  recommend: "label-free",
  explored: {},
};

export type ResolvedSettings = Settings & {
  /** Scale (THz) by which dimensionless frequency settings were multiplied; 1 in absolute mode. */
  scale: number;
  bandwidth: number;
  centerFreq: number;
  effective: { tauF: number; trackingWindow: number; smoothWidth: number; shoulderHalf: number; mergeDist: number };
};

export type ModeStat = {
  label: string;
  freqSpan: number;
  depthSpan: number;
  slopeF: number;
  slopeD: number;
  role: Role;
};

/** Diagnostic only (never affects spans, slopes or role): presence across the sweep and depth-trend direction. */
export type ModeDiagnostic = {
  presentCount: number;
  totalCount: number;
  partialPresence: boolean;
  presenceNote: string | null;
  depthTrend: DepthTrend;
};

/** Direction of the tracked depth along increasing swept value. Diagnostic only. */
export type DepthTrend = "deepening" | "weakening" | "mixed" | "flat" | "undetermined";

export type TableRow = {
  value: number;
  file: string;
  cells: { freq: number | null; depth: number | null; prominence: number | null }[];
};

export type ChartSeries = { name: string; color: string; points: { f: number; y: number }[] };

export type Analysis = {
  sweptKey: string;
  kind: "A" | "T";
  fixed: { key: string; value: number }[];
  unusedSweeps: string[];
  rows: TableRow[];
  modes: ModeStat[];
  overall: Role;
  files: { name: string; params: Record<string, number>; points: number; error?: string }[];
  chart: ChartSeries[];
  freqMin: number;
  freqMax: number;
  report: string;
  headline: string;
  nextKeys: string[];
  targetN: number;
  peakCounts: number[];
  maxPeakCount: number;
  firstPeakCount: number;
  deltaN: number;
  bandMultiplying: boolean;
  recommendation: RecommendationSummary;
  settings: ResolvedSettings;
  /** Per tracked mode, same order as modes. Diagnostic wording only. */
  diagnostics: ModeDiagnostic[];
  /** Overall depth direction. Diagnostic wording only; never changes overall or role codes. */
  depthDirection: DepthDirection;
};

export type RecommendationSummary = {
  mode: "legacy" | "label-free";
  /** Candidates in the order used for the recommendation. */
  candidates: string[];
  /** Candidates already examined elsewhere, with their measured role (label-free mode only). */
  explored: { key: string; role: Role }[];
  /** Candidates not yet examined. */
  unexplored: string[];
  action: string;
};

const SERIES = [
  "var(--color-series-1)",
  "var(--color-series-2)",
  "var(--color-series-3)",
  "var(--color-series-4)",
  "var(--color-series-5)",
  "var(--color-series-6)",
  "var(--color-series-7)",
  "var(--color-series-8)",
];

const OPEN_HINTS = ["delta", "d", "alpha", "theta", "asym", "gap", "opening", "s"];

function toTHz(values: number[]): number[] {
  let max = 0;
  for (const value of values) max = Math.max(max, Math.abs(value));
  if (max > 100) return values.map((value) => value / 1e12);
  return values;
}

function pickSpectrum(vars: Record<string, number[]>, kind: SpectrumKind): { y: number[]; kind: "A" | "T"; freq: number[] } {
  const freqKey = ["f_THz", "f", "freq", "frequency"].find((key) => (vars[key]?.length ?? 0) > 4);
  if (!freqKey) throw new Error("没有频率变量 f");
  const rawFreq = vars[freqKey];
  const freq = toTHz(rawFreq);
  const preferA = kind === "A" || (kind === "auto" && vars.A && vars.A.length > 4);
  const yKey = preferA ? "A" : kind === "T" ? "T" : vars.A && vars.A.length > 4 ? "A" : vars.T && vars.T.length > 4 ? "T" : vars.R && vars.R.length > 4 ? "R" : "";
  if (!yKey || !vars[yKey]) throw new Error("没有 A 或 T");
  const yValues = vars[yKey];
  const n = Math.min(freq.length, yValues.length);
  const pairs = Array.from({ length: n }, (_, index) => ({ freq: freq[index], y: yValues[index] }))
    .filter((pair) => Number.isFinite(pair.freq) && Number.isFinite(pair.y))
    .sort((a, b) => a.freq - b.freq);
  return {
    freq: pairs.map((pair) => pair.freq),
    y: pairs.map((pair) => pair.y),
    kind: yKey === "T" || yKey === "R" ? "T" : "A",
  };
}

// depth: level-based resonance strength used for spans, roles and the table
//        (A: peak level y; T: dip depth 1 − y). prom: prominence vs. shoulders, used only for detection,
//        merging, the per-spectrum cap and seed selection.
type Peak = { freq: number; depth: number; level: number; prom: number };

function levelDepth(level: number, kind: "A" | "T"): number {
  return kind === "A" ? level : 1 - level;
}

// v6 detection constants (THz). Broad, noisy FDTD absorbers (FWHM ~0.1 THz) need
// smoothing, a wider shoulder window and a wider merge distance than QBIC lines.

function sgSmooth(y: number[], m: number, order = 2): number[] {
  // quadratic/cubic Savitzky-Golay, half-length m: c_k = 3(3m^2+3m-1-5k^2)/((2m-1)(2m+1)(2m+3))
  if (m < 2 || y.length < 2 * m + 1) return y.slice();
  let c: number[];
  if (order === 2 || order === 3) {
    const norm = (2 * m - 1) * (2 * m + 1) * (2 * m + 3);
    c = [];
    for (let k = -m; k <= m; k++) c.push((3 * (3 * m * m + 3 * m - 1 - 5 * k * k)) / norm);
  } else {
    c = sgCoefficients(m, order);
  }
  const out = y.slice();
  for (let i = m; i < y.length - m; i++) {
    let s = 0;
    for (let k = -m; k <= m; k++) s += c[k + m] * y[i + k];
    out[i] = s;
  }
  return out;
}

// General Savitzky-Golay smoothing coefficients (value of the fitted polynomial at the centre).
function sgCoefficients(m: number, order: number): number[] {
  const p = Math.min(order, 2 * m - 1);
  const n = p + 1;
  const A: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let j1 = 0; j1 < n; j1++) {
    for (let j2 = 0; j2 < n; j2++) {
      let s = 0;
      for (let k = -m; k <= m; k++) s += k ** (j1 + j2);
      A[j1][j2] = s;
    }
  }
  const coeff0 = (k: number): number => {
    // solve A z = v_k, v_k[j] = k^j ; z[0] is the coefficient for sample k
    const M = A.map((row, i) => [...row, k ** i]);
    for (let col = 0; col < n; col++) {
      let piv = col;
      for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
      [M[col], M[piv]] = [M[piv], M[col]];
      for (let r = 0; r < n; r++) {
        if (r === col) continue;
        const f = M[r][col] / M[col][col];
        for (let cc = col; cc <= n; cc++) M[r][cc] -= f * M[col][cc];
      }
    }
    return M[0][n] / M[0][0];
  };
  const c: number[] = [];
  for (let k = -m; k <= m; k++) c.push(coeff0(k));
  return c;
}

function findPeaks(freq: number[], yRaw: number[], kind: "A" | "T", maxPeaks: number, st: ResolvedSettings): Peak[] {
  if (freq.length < 8) return [];
  const df = Math.abs(freq[1] - freq[0]) || 0.001;
  const m =
    st.smoothPoints != null
      ? Math.max(2, Math.floor((st.smoothPoints - 1) / 2))
      : Math.max(2, Math.round(st.effective.smoothWidth / df / 2)); // window 2m+1 >= 5 points
  const y = sgSmooth(yRaw, m, st.sgOrder);
  const half = Math.max(3, Math.round(st.effective.shoulderHalf / df));
  const r = Math.max(2, Math.min(m, 5)); // local-extremum test half-width (points)
  const peaks: Peak[] = [];
  for (let i = r; i < y.length - r; i++) {
    let extreme = true;
    for (let k = 1; k <= r; k++) {
      const higher = kind === "A" ? y[i] < y[i - k] || y[i] < y[i + k] : y[i] > y[i - k] || y[i] > y[i + k];
      if (higher) extreme = false;
    }
    if (!extreme) continue;
    const left = y.slice(Math.max(0, i - half), i);
    const right = y.slice(i + 1, Math.min(y.length, i + half + 1));
    if (left.length === 0 || right.length === 0) continue;
    // standard prominence: reference = the higher of the two side minima (for A),
    // so a shoulder on the flank of a larger peak is not counted.
    const shoulder = kind === "A" ? Math.max(Math.min(...left), Math.min(...right)) : Math.min(Math.max(...left), Math.max(...right));
    const prominence = kind === "A" ? y[i] - shoulder : shoulder - y[i];
    if (prominence < st.pMin) continue;
    // report level/depth from the unsmoothed spectrum (paper); optionally from the smoothed one
    const level = st.useSmoothedLevels ? y[i] : yRaw[i];
    const pk = { freq: freq[i], depth: levelDepth(level, kind), level, prom: prominence };
    const prev = peaks[peaks.length - 1];
    if (prev && Math.abs(freq[i] - prev.freq) < st.effective.mergeDist) {
      if (prominence > prev.prom) peaks[peaks.length - 1] = pk;
      continue;
    }
    peaks.push(pk);
  }
  return peaks.sort((a, b) => b.prom - a.prom).slice(0, Math.max(2, maxPeaks)).sort((a, b) => a.freq - b.freq);
}

function linreg(xs: number[], ys: number[]): { slope: number; span: number } {
  const pairs = xs.map((x, i) => ({ x, y: ys[i] })).filter((pair) => pair.y != null && Number.isFinite(pair.y));
  if (pairs.length < 2) return { slope: 0, span: 0 };
  const n = pairs.length;
  const mx = pairs.reduce((sum, pair) => sum + pair.x, 0) / n;
  const my = pairs.reduce((sum, pair) => sum + pair.y, 0) / n;
  let num = 0;
  let den = 0;
  for (const pair of pairs) {
    num += (pair.x - mx) * (pair.y - my);
    den += (pair.x - mx) ** 2;
  }
  const finite = pairs.map((pair) => pair.y);
  return { slope: den === 0 ? 0 : num / den, span: Math.max(...finite) - Math.min(...finite) };
}

function roleOf(freqSpan: number, depthSpan: number, st: ResolvedSettings): Role {
  const shifts = freqSpan >= st.effective.tauF;
  const opens = depthSpan >= st.tauD;
  if (shifts && opens) return "both";
  if (opens && !shifts) return "open";
  if (shifts && !opens) return "shift";
  return "weak";
}

/** Depth-trend direction from the tracked (present) depths, ordered by increasing swept value. */
function depthTrendOf(depths: number[], slope: number): DepthTrend {
  if (depths.length < 2) return "undetermined";
  const eps = 1e-9;
  let up = false;
  let down = false;
  for (let i = 1; i < depths.length; i++) {
    const d = depths[i] - depths[i - 1];
    if (d > eps) up = true;
    else if (d < -eps) down = true;
  }
  if (up && down) return "mixed";
  if (up && slope > 0) return "deepening";
  if (down && slope < 0) return "weakening";
  return "flat";
}

const DEPTH_TREND_ZH: Record<DepthTrend, string> = {
  deepening: "变深",
  weakening: "变浅/减弱（关闭）",
  mixed: "非单调/混合",
  flat: "基本不变",
  undetermined: "无法判断（检出点不足 2 个）",
};

/** Label-free per-mode role wording: same as roleLabel, except an "open"/"both" role whose depth decreases is not called 打开. */
function roleLabelDirected(mode: ModeStat, diag: ModeDiagnostic): string {
  if (mode.role === "open" && diag.depthTrend === "weakening") return "深度变化（随参数增大而变浅/减弱，不是打开）";
  if (mode.role === "open" && diag.depthTrend === "mixed") return "深度变化（非单调/混合）";
  if (mode.role === "both" && diag.depthTrend === "weakening") return "峰位移动且深度变浅/减弱";
  if (mode.role === "weak" && diag.presentCount <= 1 && diag.partialPresence) return "仅部分样本检出，无法由跨度判断";
  return roleLabel(mode.role);
}

/** Overall depth direction of the sweep (diagnostic wording only). */
export type DepthDirection = "deepening" | "weakening" | "mixed" | "none";

function depthDirectionOf(modes: ModeStat[], diagnostics: ModeDiagnostic[], peakCounts: number[]): DepthDirection {
  const depthModes = modes
    .map((m, i) => ({ role: m.role, depthTrend: diagnostics[i].depthTrend }))
    .filter((m) => m.role === "open" || m.role === "both");
  const last = peakCounts.length ? peakCounts[peakCounts.length - 1] : 0;
  const first = peakCounts.length ? peakCounts[0] : 0;
  const countFalls = last < first;
  const countRises = last > first;
  const weak = depthModes.some((m) => m.depthTrend === "weakening");
  const deep = depthModes.some((m) => m.depthTrend === "deepening");
  const mixedMode = depthModes.some((m) => m.depthTrend === "mixed");
  if (mixedMode || (weak && deep) || (countFalls && deep) || (countRises && weak)) return "mixed";
  if (weak || countFalls) return "weakening";
  if (deep || countRises) return "deepening";
  return "none";
}

function roleLabel(role: Role): string {
  if (role === "shift") return "只搬峰";
  if (role === "open") return "打开模式";
  if (role === "both") return "峰位和深度一起变";
  return "变化很弱";
}

// Whole-token keyword matching. Names are split on non-alphanumerics, underscores and camelCase.
// Long hints match as token prefixes (e.g. asymmetry, gap2, gapOffset); "d" and "s" only as whole tokens.
const PREFIX_HINTS = new Set(["delta", "alpha", "theta", "asym", "gap", "opening"]);
function nameTokens(key: string): string[] {
  return key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+|_/)
    .filter(Boolean)
    .map((token) => token.toLowerCase());
}
function hintIndex(key: string): number {
  const tokens = nameTokens(key);
  return OPEN_HINTS.findIndex((hint) =>
    tokens.some((token) => token === hint || (PREFIX_HINTS.has(hint) && token.replace(/\d+$/, "").startsWith(hint))),
  );
}

function rankNext(fixed: { key: string; value: number }[], extra: string[]): string[] {
  const keys = [...fixed.map((item) => item.key), ...extra.map((item) => item.trim()).filter(Boolean)];
  const unique = [...new Set(keys)];
  unique.sort((a, b) => {
    const score = (key: string) => {
      const hit = hintIndex(key);
      return hit === -1 ? 50 : hit;
    };
    return score(a) - score(b);
  });
  return unique;
}

function downsample(freq: number[], y: number[], maxPoints: number): { f: number; y: number }[] {
  if (freq.length <= maxPoints) return freq.map((f, i) => ({ f, y: y[i] }));
  const out: { f: number; y: number }[] = [];
  const step = freq.length / maxPoints;
  for (let i = 0; i < maxPoints; i++) {
    const index = Math.min(freq.length - 1, Math.round(i * step));
    out.push({ f: freq[index], y: y[index] });
  }
  return out;
}

export function listSweepKeys(items: { params: Record<string, number> }[]): string[] {
  const keys = new Set<string>();
  for (const item of items) {
    if (!item?.params) continue;
    Object.keys(item.params).forEach((key) => keys.add(key));
  }
  return [...keys].filter((key) => new Set(items.map((item) => item.params?.[key])).size > 1);
}

export function analyzeFiles(
  files: LoadedFile[],
  options: {
    kind: SpectrumKind;
    target: Target;
    sweptKey?: string;
    candidates: string;
    fMin?: number;
    fMax?: number;
    targetN?: number;
    settings?: Partial<Settings>;
  },
): Analysis {
  const st0: Settings = { ...DEFAULT_SETTINGS, ...(options.settings ?? {}), explored: { ...(options.settings?.explored ?? {}) } };
  const parsed: {
    name: string;
    params: Record<string, number>;
    freq: number[];
    y: number[];
    kind: "A" | "T";
    error?: string;
    points: number;
  }[] = [];

  for (const entry of files) {
    const params = parseFileName(entry.name);
    try {
      let spectrum: { freq: number[]; y: number[]; kind: "A" | "T" };
      if (entry.spectrum) {
        const k = options.kind === "auto" ? entry.spectrum.kind : options.kind;
        if (!k) throw new Error("文本谱没有标明 A 或 T，请用 --kind A 或 --kind T 指定");
        const pairs = entry.spectrum.freq
          .map((f, i) => ({ freq: f, y: entry.spectrum!.y[i] }))
          .filter((pair) => Number.isFinite(pair.freq) && Number.isFinite(pair.y))
          .sort((a, b) => a.freq - b.freq);
        spectrum = { freq: pairs.map((q) => q.freq), y: pairs.map((q) => q.y), kind: k };
      } else {
        if (!entry.buffer) throw new Error("empty buffer " + entry.name);
        const vars = readMatBuffer(entry.buffer);
        spectrum = pickSpectrum(vars, options.kind);
      }
      let freq = spectrum.freq;
      let yValues = spectrum.y;
      if (options.fMin != null || options.fMax != null) {
        const next = freq
          .map((value, index) => ({ f: value, y: yValues[index] }))
          .filter((point) => (options.fMin == null || point.f >= options.fMin) && (options.fMax == null || point.f <= options.fMax));
        freq = next.map((point) => point.f);
        yValues = next.map((point) => point.y);
      }
      parsed.push({ name: entry.name, params, freq, y: yValues, kind: spectrum.kind, points: freq.length });
    } catch (error) {
      parsed.push({
        name: entry.name,
        params,
        freq: [],
        y: [],
        kind: "A",
        points: 0,
        error: error instanceof Error ? error.message : "读取失败",
      });
    }
  }

  const ok = parsed.filter((file) => !file.error && file.freq.length > 8);
  if (ok.length < 2) {
    const reason = parsed.find((file) => file.error)?.error ?? "有效谱少于两条";
    throw new Error(`至少需要两条可读的谱。${reason}`);
  }

  const allKeys = new Set<string>();
  ok.forEach((file) => Object.keys(file.params).forEach((key) => allKeys.add(key)));
  const varying = [...allKeys].filter((key) => new Set(ok.map((file) => file.params[key]).filter((value) => value != null)).size > 1);
  const sweptKey = options.sweptKey && (varying.includes(options.sweptKey) || allKeys.has(options.sweptKey)) ? options.sweptKey : varying[0];
  if (!sweptKey) {
    throw new Error("文件名里没有变化的参数。请用 P(400)_delta(0).mat 这类名字，或在界面里指定扫描量。");
  }

  const used = ok
    .filter((file) => file.params[sweptKey] != null)
    .sort((a, b) => a.params[sweptKey] - b.params[sweptKey]);
  if (used.length < 2) throw new Error(`扫描量 ${sweptKey} 的有效文件少于两条。`);

  const fixedKeys = [...allKeys].filter((key) => key !== sweptKey && new Set(used.map((file) => file.params[key])).size === 1);
  const fixed = fixedKeys.map((key) => ({ key, value: used[0].params[key] }));
  const unusedSweeps = varying.filter((key) => key !== sweptKey);

  // Frequency range of the spectra actually used (after the optional fMin/fMax window).
  let dataMin = Infinity;
  let dataMax = -Infinity;
  for (const file of used) {
    for (const f of file.freq) {
      if (f < dataMin) dataMin = f;
      if (f > dataMax) dataMax = f;
    }
  }
  const bandwidth = dataMax - dataMin;
  const centerFreq = (dataMax + dataMin) / 2;
  const scale = st0.normalizeBy === "bandwidth" ? bandwidth : st0.normalizeBy === "center_freq" ? centerFreq : 1;
  const st: ResolvedSettings = {
    ...st0,
    scale,
    bandwidth,
    centerFreq,
    effective: {
      tauF: st0.tauF * scale,
      trackingWindow: st0.trackingWindow * scale,
      smoothWidth: st0.smoothWidth * scale,
      shoulderHalf: st0.shoulderHalf * scale,
      mergeDist: st0.mergeDist * scale,
    },
  };

  const rawTargetN = Number(options.targetN ?? 2);
  const targetN = Number.isFinite(rawTargetN) && rawTargetN >= 1 ? Math.round(rawTargetN) : 2;
  const maxPeaks = Math.max(2, targetN);
  const perFilePeaks = used.map((file) => findPeaks(file.freq, file.y, file.kind, maxPeaks, st));
  const peakCounts = perFilePeaks.map((peaks) => peaks.length);
  const maxPeakCount = Math.max(0, ...peakCounts);
  const seedIndex = perFilePeaks.reduce((best, peaks, index) => {
    const score = peaks.reduce((sum, peak) => sum + peak.prom, 0);
    const bestScore = perFilePeaks[best].reduce((sum, peak) => sum + peak.prom, 0);
    return score > bestScore ? index : best;
  }, 0);
  const seeds = perFilePeaks[seedIndex].length > 0 ? perFilePeaks[seedIndex] : [{ freq: used[seedIndex].freq[Math.floor(used[seedIndex].freq.length / 2)], depth: 0, level: 0, prom: 0 }];

  // Chained, one-to-one tracking: walk outward from the seed spectrum; in each spectrum, match every mode
  // to the nearest unclaimed peak within the tracking window of that mode's last known frequency (greedy by distance).
  const tracked: (Peak | null)[][] = seeds.map(() => used.map(() => null));
  seeds.forEach((seed, m) => {
    if (perFilePeaks[seedIndex].length > 0) tracked[m][seedIndex] = seed;
  });
  const walk = (step: 1 | -1) => {
    const last = seeds.map((seed) => seed.freq);
    for (let index = seedIndex + step; index >= 0 && index < used.length; index += step) {
      const peaks = perFilePeaks[index];
      const pairs: { m: number; p: number; dist: number }[] = [];
      last.forEach((freq, m) => peaks.forEach((peak, p) => {
        const dist = Math.abs(peak.freq - freq);
        if (dist < st.effective.trackingWindow) pairs.push({ m, p, dist });
      }));
      pairs.sort((x, y) => x.dist - y.dist);
      const usedModes = new Set<number>();
      const usedPeaks = new Set<number>();
      for (const pair of pairs) {
        if (usedModes.has(pair.m) || usedPeaks.has(pair.p)) continue;
        usedModes.add(pair.m);
        usedPeaks.add(pair.p);
        tracked[pair.m][index] = peaks[pair.p];
        last[pair.m] = peaks[pair.p].freq;
      }
    }
  };
  walk(1);
  walk(-1);

  const xs = used.map((file) => file.params[sweptKey]);
  const modes: ModeStat[] = tracked.map((series, index) => {
    const present = series.map((peak, i) => (peak ? i : -1)).filter((i) => i >= 0);
    const closed = present.length > 0 && present.length < series.length && series[0] == null && present.every((i) => series[i]!.prom >= st.pMin);
    const fitIndex = closed ? present : series.map((_, i) => i);
    const freqs = fitIndex.map((i) => (series[i] ? series[i]!.freq : Number.NaN));
    const depths = fitIndex.map((i) => (series[i] ? series[i]!.depth : Number.NaN));
    const fitX = fitIndex.map((i) => xs[i]);
    const freqFit = linreg(fitX, freqs);
    const depthFit = linreg(fitX, depths);
    return {
      label: `Mode ${index + 1}`,
      freqSpan: freqFit.span,
      depthSpan: depthFit.span,
      slopeF: freqFit.slope,
      slopeD: depthFit.slope,
      role: roleOf(freqFit.span, depthFit.span, st),
    };
  });

  const overall: Role = modes.some((mode) => mode.role === "both" || (modes.some((item) => item.role === "open") && modes.some((item) => item.role === "shift")))
    ? modes.every((mode) => mode.role === "both" || mode.role === "weak")
      ? "both"
      : modes.some((mode) => mode.role === "open") && modes.some((mode) => mode.role === "shift")
        ? "both"
        : modes.find((mode) => mode.role !== "weak")?.role ?? "weak"
    : modes.some((mode) => mode.role === "open")
      ? "open"
      : modes.some((mode) => mode.role === "shift")
        ? "shift"
        : "weak";

  const extra = options.candidates.split(/[,，、\s]+/).filter(Boolean);
  // label-free (default): order of appearance, no name keywords. legacy: keyword heuristic on parameter names (submitted paper).
  const candidateKeys = [...new Set([...fixed.map((item) => item.key), ...extra])].filter((key) => key !== sweptKey);
  const nextKeys = st.recommend === "label-free" ? candidateKeys : rankNext(fixed, extra).filter((key) => key !== sweptKey);

  const kind = used[0].kind;
  const rows: TableRow[] = used.map((file, index) => ({
    value: file.params[sweptKey],
    file: file.name,
    cells: tracked.map((series) => ({
      freq: series[index] ? series[index]!.freq : null,
      depth: series[index] ? series[index]!.depth : null,
      prominence: series[index] ? series[index]!.prom : null,
    })),
  }));

  // Diagnostics are derived from the table rows and kept off ModeStat, so serialized mode objects stay unchanged.
  const diagnostics: ModeDiagnostic[] = modes.map((mode, m) => {
    const depths = rows.map((row) => row.cells[m]?.depth ?? null);
    const presentDepths = depths.filter((d): d is number => d != null && Number.isFinite(d));
    const presentCount = presentDepths.length;
    const totalCount = rows.length;
    const partialPresence = presentCount < totalCount;
    const presenceNote = !partialPresence
      ? null
      : presentCount <= 1
        ? `仅在 ${presentCount}/${totalCount} 个样本中检出，随 ${sweptKey} 出现或消失，未覆盖全部样本，单点无法计算跨度`
        : `仅在 ${presentCount}/${totalCount} 个样本中检出，随 ${sweptKey} 出现或消失，未覆盖全部样本，跨度仅基于已检出点`;
    return { presentCount, totalCount, partialPresence, presenceNote, depthTrend: depthTrendOf(presentDepths, mode.slopeD) };
  });

  let freqMin = Infinity;
  let freqMax = -Infinity;
  const chart: ChartSeries[] = used.map((file, index) => {
    const points = downsample(file.freq, file.y, 360);
    for (const point of points) {
      freqMin = Math.min(freqMin, point.f);
      freqMax = Math.max(freqMax, point.f);
    }
    return {
      name: `${sweptKey} = ${formatNum(file.params[sweptKey])}`,
      color: SERIES[index % SERIES.length],
      points,
    };
  });

  const firstPeakCount = peakCounts.length ? peakCounts[0] : 0;
  const countIncreased = maxPeakCount > firstPeakCount;
  const countRise = countIncreased && (overall === "shift" || overall === "weak");
  const headline = countRise
    ? `${sweptKey} 使峰数 ${firstPeakCount}→${maxPeakCount}（增加峰数），每个模式${overall === "shift" ? "只搬峰" : "作用很弱"}`
    :
    overall === "shift"
      ? `${sweptKey} 只搬峰，不负责打开共振`
      : overall === "open"
        ? `${sweptKey} 在打开共振，它就是当前主变量`
        : overall === "both"
          ? `${sweptKey} 同时改变峰位和深度`
          : `${sweptKey} 在当前窗口里几乎没有作用`;

  const report = buildReport({
    sweptKey,
    overall,
    target: options.target,
    kind,
    modes,
    fixed,
    nextKeys,
    rows,
    headline,
    targetN,
    peakCounts,
    maxPeakCount,
    firstPeakCount,
    countRise,
    recommend: st.recommend,
    explored: st.explored,
    depthDirection: depthDirectionOf(modes, diagnostics, peakCounts),
    diagnostics,
  });

  return {
    sweptKey,
    kind,
    fixed,
    unusedSweeps,
    rows,
    modes,
    overall,
    files: parsed.map((file) => ({ name: file.name, params: file.params, points: file.points, error: file.error })),
    chart,
    freqMin,
    freqMax,
    report,
    headline,
    nextKeys,
    targetN,
    peakCounts,
    maxPeakCount,
    firstPeakCount,
    deltaN: maxPeakCount - firstPeakCount,
    bandMultiplying: maxPeakCount > firstPeakCount && (overall === "shift" || overall === "weak"),
    recommendation: recommendationSummary({
      sweptKey,
      overall,
      target: options.target,
      nextKeys,
      fixed,
      targetN,
      maxPeakCount,
      firstPeakCount,
      countRise,
      recommend: st.recommend,
      explored: st.explored,
    }),
    settings: st,
    diagnostics,
    depthDirection: depthDirectionOf(modes, diagnostics, peakCounts),
  };
}

function formatNum(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 100) return value.toFixed(1);
  if (abs >= 10) return value.toFixed(2);
  return value.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
}

function buildReport(input: {
  sweptKey: string;
  overall: Role;
  target: Target;
  kind: "A" | "T";
  modes: ModeStat[];
  fixed: { key: string; value: number }[];
  nextKeys: string[];
  rows: TableRow[];
  headline: string;
  targetN: number;
  peakCounts: number[];
  maxPeakCount: number;
  firstPeakCount: number;
  countRise: boolean;
  recommend: "legacy" | "label-free";
  explored: Record<string, Role>;
  depthDirection: DepthDirection;
  diagnostics: ModeDiagnostic[];
}): string {
  if (input.recommend === "label-free") return buildReportLabelFree(input);
  const lines: string[] = [];
  lines.push("================================================================");
  lines.push("【MetaCompass】");
  lines.push("================================================================");
  lines.push("");
  lines.push("一、当前扫描");
  lines.push(`  扫描量：${input.sweptKey} = ${input.rows.map((row) => formatNum(row.value)).join(", ")}`);
  lines.push(`  谱类型：${input.kind === "A" ? "吸收率 A" : "透射率 T"}`);
  lines.push(`  科学问题：${input.target === "open" ? "谁在打开或加深共振" : "谁在移动共振频率"}`);
  lines.push(`  目标峰数 N* = ${input.targetN}，观测最大峰数 N = ${input.maxPeakCount}`);
  if (input.fixed.length) {
    lines.push(`  被固定的量：${input.fixed.map((item) => `${item.key}=${formatNum(item.value)}`).join("，")}`);
  }
  lines.push("");
  lines.push("二、机制信号");
  for (const mode of input.modes) {
    lines.push(
      `  ${mode.label}：峰位跨度 ${mode.freqSpan.toFixed(3)} THz，深度跨度 ${mode.depthSpan.toFixed(3)}，斜率 ${mode.slopeF.toFixed(5)} THz/单位、${mode.slopeD.toFixed(4)} /单位 → ${roleLabel(mode.role)}`,
    );
  }
  lines.push(`  各谱峰数：${input.peakCounts.join(", ")}`);
  lines.push(`  判断：${input.headline}`);
  lines.push("");
  lines.push("三、下一步");
  if (input.target === "open") {
    if (input.maxPeakCount < input.targetN) {
      lines.push(`  观测峰数 N = ${input.maxPeakCount} 小于目标 N* = ${input.targetN}。`);
      if (input.countRise) {
        lines.push(`  ${input.sweptKey} 已把峰数从 ${input.firstPeakCount} 增到 ${input.maxPeakCount}，但继续加密 ${input.sweptKey} 不会再增加峰数。`);
        if (input.nextKeys.length) lines.push(`  建议改扫能细分谐振器或打破对称的量：${input.nextKeys.slice(0, 3).join("，")}。`);
        else lines.push("  建议引入一个能增加峰数的自由度，例如再加一个气隙或打破对称的量。");
      } else if (input.overall === "shift" || input.overall === "weak") {
        lines.push(`  不要继续加密 ${input.sweptKey}。它只搬峰或作用很弱，没有增加峰数。`);
        if (input.nextKeys.length) lines.push(`  建议改扫能细分谐振器或打破对称的量：${input.nextKeys.slice(0, 3).join("，")}。`);
        else lines.push("  建议引入一个能增加峰数的自由度，例如再加一个气隙或打破对称的量。");
      } else if (input.overall === "open" || input.overall === "both") {
        lines.push(`  ${input.sweptKey} 已改变深度或峰数，但尚未达到 N*。检查是否还有未打开的模式，或引入下一个细分自由度。`);
      }
    } else if (input.maxPeakCount === input.targetN) {
      lines.push(`  观测峰数已达到目标 N* = ${input.targetN}。`);
      if (input.countRise) {
        lines.push(`  ${input.sweptKey} 使峰数 ${input.firstPeakCount}→${input.maxPeakCount}，已达到 N*。各模式只搬峰，不必继续加密 ${input.sweptKey}。`);
      } else if (input.overall === "shift" || input.overall === "weak") {
        lines.push(`  不要继续加密 ${input.sweptKey}。它只搬峰或作用很弱。`);
        if (input.nextKeys.length) lines.push(`  建议改扫：${input.nextKeys.slice(0, 3).join("，")}。`);
      }
      if (input.overall === "open") {
        lines.push(`  ${input.sweptKey} 就是打开模式的量。可以停在有效区间。`);
      }
      const tuning = input.nextKeys.filter((key) => hintIndex(key) === -1);
      if (tuning.length) lines.push(`  若需对频，可用：${tuning.slice(0, 3).join("，")}。`);
    } else {
      lines.push(`  观测峰数 N = ${input.maxPeakCount} 超过目标 N* = ${input.targetN}。多余的峰已报告。`);
    }
  } else if (input.overall === "shift" || input.overall === "both") {
    lines.push(`  ${input.sweptKey} 能移动峰位，适合作为对频的旋钮。`);
  } else {
    lines.push(`  ${input.sweptKey} 不太搬峰。若目标是对频，改扫周期或整体尺寸。`);
  }
  lines.push("");
  lines.push("四、对照表");
  const header = ["值", ...input.modes.flatMap((mode) => [`${mode.label} 峰位`, `${mode.label} 深度`])];
  lines.push(`  ${header.join(" | ")}`);
  for (const row of input.rows) {
    const cells = [formatNum(row.value)];
    for (const cell of row.cells) cells.push(cell.freq == null ? "—" : cell.freq.toFixed(3), cell.depth == null ? "—" : cell.depth.toFixed(3));
    lines.push(`  ${cells.join(" | ")}`);
  }
  lines.push("================================================================");
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Label-free recommendation (revision, Reviewer 2 comment 2).
// Uses only measured information: the role of the swept parameter, the peak-count
// sequence and N*, the list of remaining candidates, and roles already measured for
// other parameters (options.settings.explored). Parameter names are never inspected.
// ---------------------------------------------------------------------------
type RecInput = {
  sweptKey: string;
  overall: Role;
  target: Target;
  nextKeys: string[];
  fixed: { key: string; value: number }[];
  targetN: number;
  maxPeakCount: number;
  firstPeakCount: number;
  countRise: boolean;
  recommend: "legacy" | "label-free";
  explored: Record<string, Role>;
};

const ROLE_EN: Record<Role, string> = { shift: "frequency-shifting", open: "mode-opening", both: "mixed", weak: "ineffective" };

function roleZh(role: Role): string {
  return role === "shift" ? "只搬峰" : role === "open" ? "打开模式" : role === "both" ? "峰位和深度一起变" : "变化很弱";
}

function splitExplored(keys: string[], explored: Record<string, Role>) {
  const known = keys.filter((k) => explored[k] != null).map((k) => ({ key: k, role: explored[k] }));
  const unknown = keys.filter((k) => explored[k] == null);
  return { known, unknown };
}

function recommendationSummary(input: RecInput): RecommendationSummary {
  const { known, unknown } = splitExplored(input.nextKeys, input.recommend === "label-free" ? input.explored : {});
  let action: string;
  if (input.target === "open") {
    if (input.maxPeakCount < input.targetN) {
      action =
        input.overall === "open" || input.overall === "both"
          ? "refine_or_check_unopened_modes_or_examine_next_candidate"
          : "do_not_refine_swept_parameter; examine_unexplored_candidates";
    } else if (input.maxPeakCount === input.targetN) {
      action = "target_reached; remaining_candidates_available_for_frequency_placement";
    } else {
      action = "peak_count_exceeds_target; excess_reported";
    }
  } else {
    action = input.overall === "shift" || input.overall === "both" ? "swept_parameter_is_a_tuning_knob" : "examine_other_candidates_for_tuning";
  }
  return { mode: input.recommend, candidates: input.nextKeys, explored: known, unexplored: unknown, action };
}

function buildReportLabelFree(input: RecInput & { kind: "A" | "T"; modes: ModeStat[]; rows: TableRow[]; headline: string; peakCounts: number[]; depthDirection: DepthDirection; diagnostics: ModeDiagnostic[] }): string {
  const lines: string[] = [];
  lines.push("================================================================");
  lines.push("【MetaCompass】（不依赖参数名的推荐 / label-free recommendation）");
  lines.push("================================================================");
  lines.push("");
  lines.push("一、当前扫描");
  lines.push(`  扫描量：${input.sweptKey} = ${input.rows.map((row) => formatNum(row.value)).join(", ")}`);
  lines.push(`  谱类型：${input.kind === "A" ? "吸收率 A" : "透射率 T"}`);
  lines.push(`  科学问题：${input.target === "open" ? "谁在打开或加深共振" : "谁在移动共振频率"}`);
  lines.push(`  目标峰数 N* = ${input.targetN}，观测最大峰数 N = ${input.maxPeakCount}`);
  if (input.fixed.length) {
    lines.push(`  被固定的量：${input.fixed.map((item) => `${item.key}=${formatNum(item.value)}`).join("，")}`);
  }
  lines.push("");
  lines.push("二、机制信号");
  input.modes.forEach((mode, i) => {
    const diag = input.diagnostics[i];
    lines.push(
      `  ${mode.label}：峰位跨度 ${mode.freqSpan.toFixed(3)} THz，深度跨度 ${mode.depthSpan.toFixed(3)}，斜率 ${mode.slopeF.toFixed(5)} THz/单位、${mode.slopeD.toFixed(4)} /单位 → ${roleLabelDirected(mode, diag)}`,
    );
    lines.push(`    检出 ${diag.presentCount}/${diag.totalCount} 个样本${diag.presenceNote ? `：${diag.presenceNote}` : ""}；深度趋势：${DEPTH_TREND_ZH[diag.depthTrend]}`);
  });
  lines.push(`  各谱峰数：${input.peakCounts.join(", ")}`);
  const lastN = input.peakCounts.length ? input.peakCounts[input.peakCounts.length - 1] : 0;
  const closing = (input.overall === "open" || input.overall === "both") && input.depthDirection === "weakening";
  const mixedDir = (input.overall === "open" || input.overall === "both") && input.depthDirection === "mixed";
  const judgement = closing
    ? `${input.sweptKey} 使模式变浅或消失（减弱/关闭），不是在打开共振`
    : mixedDir
      ? `${input.sweptKey} 改变了深度，但深度变化方向不一致（非单调/混合）`
      : input.headline;
  lines.push(`  判断：${judgement}`);
  if (lastN < input.firstPeakCount) {
    lines.push(`  峰数变化：N 从 ${input.firstPeakCount} 降到 ${lastN}，有模式随 ${input.sweptKey} 增大而消失。`);
  } else if (input.maxPeakCount > input.firstPeakCount) {
    lines.push(`  峰数变化：N 从 ${input.firstPeakCount} 增到最多 ${input.maxPeakCount}（ΔN = ${input.maxPeakCount - input.firstPeakCount}），有模式随 ${input.sweptKey} 出现。`);
  }
  lines.push("");
  lines.push("三、下一步（只依据已测得的角色、峰数和候选清单，不看参数名）");
  const { known, unknown } = splitExplored(input.nextKeys, input.explored);
  const listAll = input.nextKeys.length ? input.nextKeys.join("，") : "";
  const knownText = known.map((k) => `${k.key}（${roleZh(k.role)}）`).join("，");
  if (input.target === "open") {
    if (input.maxPeakCount < input.targetN) {
      lines.push(`  观测峰数 N = ${input.maxPeakCount} 小于目标 N* = ${input.targetN}。`);
      if (input.countRise) {
        lines.push(`  ${input.sweptKey} 已把峰数从 ${input.firstPeakCount} 增到 ${input.maxPeakCount}，但继续加密 ${input.sweptKey} 不会再增加峰数。`);
      } else if (input.overall === "shift" || input.overall === "weak") {
        lines.push(`  不要继续加密 ${input.sweptKey}。它只搬峰或作用很弱，没有增加峰数。`);
      } else {
        lines.push(`  ${input.sweptKey} 已改变深度或峰数，但尚未达到 N*。检查是否还有未打开的模式，或考察下一个候选量。`);
      }
      if (known.length) {
        const good = known.filter((k) => k.role === "open" || k.role === "both").map((k) => k.key);
        const bad = known.filter((k) => k.role === "shift" || k.role === "weak").map((k) => k.key);
        if (good.length) lines.push(`  已测得能打开或加深模式的候选：${good.join("，")}。`);
        if (bad.length) lines.push(`  已测得只搬峰或作用很弱的候选，不必为增加峰数再加密：${bad.join("，")}。`);
      }
      if (unknown.length) lines.push(`  尚未检验的候选（按输入顺序，先后需逐个短扫描确定）：${unknown.join("，")}。`);
      else if (!known.length) lines.push("  没有给出候选量。请引入一个尚未检验的几何自由度并做短扫描。");
    } else if (input.maxPeakCount === input.targetN) {
      lines.push(`  观测峰数已达到目标 N* = ${input.targetN}。`);
      if (input.countRise) {
        lines.push(`  ${input.sweptKey} 使峰数 ${input.firstPeakCount}→${input.maxPeakCount}，已达到 N*。各模式只搬峰，不必继续加密 ${input.sweptKey}。`);
      } else if (input.overall === "shift" || input.overall === "weak") {
        lines.push(`  不要继续加密 ${input.sweptKey}。它只搬峰或作用很弱。`);
      } else if (input.overall === "open") {
        if (closing) lines.push(`  ${input.sweptKey} 在当前区间使模式变浅或消失（减弱/关闭），不是打开模式的方向；若目标是打开或加深共振，应沿相反方向或考察其余候选。`);
        else if (mixedDir) lines.push(`  ${input.sweptKey} 改变了深度，但方向不一致（非单调/混合），需要看对照表确认是变深还是变浅。`);
        else lines.push(`  ${input.sweptKey} 就是打开模式的量。可以停在有效区间。`);
      }
      if (listAll) lines.push(`  若需对频，可从其余候选中选：${listAll}${knownText ? `（已知角色：${knownText}）` : ""}。`);
    } else {
      lines.push(`  观测峰数 N = ${input.maxPeakCount} 超过目标 N* = ${input.targetN}。多余的峰已报告。`);
    }
  } else if (input.overall === "shift" || input.overall === "both") {
    lines.push(`  ${input.sweptKey} 能移动峰位，适合作为对频的旋钮。`);
  } else {
    lines.push(`  ${input.sweptKey} 不太搬峰。若目标是对频，考察其余候选${listAll ? `：${listAll}` : ""}。`);
  }
  lines.push("");
  lines.push("四、对照表");
  const header = ["值", ...input.modes.flatMap((mode) => [`${mode.label} 峰位`, `${mode.label} 深度`])];
  lines.push(`  ${header.join(" | ")}`);
  for (const row of input.rows) {
    const cells = [formatNum(row.value)];
    for (const cell of row.cells) cells.push(cell.freq == null ? "—" : cell.freq.toFixed(3), cell.depth == null ? "—" : cell.depth.toFixed(3));
    lines.push(`  ${cells.join(" | ")}`);
  }
  lines.push("================================================================");
  return lines.join("\n");
}

export { ROLE_EN };
