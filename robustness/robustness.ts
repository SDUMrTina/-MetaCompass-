/**
 * Noise-robustness and sparse-sampling test of the MetaCompass classifier.
 * Uses the unchanged engine (src/lib/compass/analyze.ts) and the
 * FDTD spectra in csv_for_figures. No thresholds or detection settings are changed.
 * Run: cd robustness && ../node_modules/.bin/tsx --tsconfig tsconfig.json robustness.ts
 */
import fs from "node:fs";
import path from "node:path";
import { analyzeFiles } from "@/lib/compass/analyze";

const DATA = process.env.MC_DATA ?? "";
if (!DATA) { console.error("Set MC_DATA to the folder containing the spectrum CSV files."); process.exit(2); }
type Spec = { name: string; f: number[]; y: number[]; key: "A" | "T" };
type Sweep = { id: string; label: string; targetN: number; kind: "A" | "T"; files: [string, string][] };

const sweeps: Sweep[] = [
  { id: "c1_P_d2", label: "1 / period, δ = 2 µm", targetN: 2, kind: "T",
    files: [360, 380, 400, 420, 440].map((p) => [`Fig2_P${p}_delta2.csv`, `P(${p})_delta(2).mat`]) },
  { id: "c1_P_d8", label: "1 / period, δ = 8 µm", targetN: 2, kind: "T",
    files: [360, 380, 400, 420, 440].map((p) => [`Fig2_P${p}_delta8.csv`, `P(${p})_delta(8).mat`]) },
  { id: "c1_delta", label: "1 / asymmetry δ", targetN: 2, kind: "T",
    files: [0, 2, 4, 6, 8, 10].map((d) => [`Fig3_delta${d}.csv`, `P(400)_delta(${d}).mat`]) },
  { id: "c2_l", label: "2 / patch length l", targetN: 3, kind: "A",
    files: [90, 92, 94, 96, 98].map((l) => [`Fig4_l${l}.csv`, `l(${l}).mat`]) },
  { id: "c2_delta", label: "2 / first-gap offset δ", targetN: 3, kind: "A",
    files: [0, 5, 10, 15, 20].map((d) => [`Fig4_delta${d}_onegap.csv`, `delta(${d})_g(6)_l(94).mat`]) },
  { id: "c2_delta2", label: "2 / second-gap offset δ2", targetN: 3, kind: "A",
    files: [0, 10, 15, 20, 25].map((d) => [`Fig4_delta2_${d}.csv`, `delta2(${d})_delta(10)_g(6)_g2(4)_l(94).mat`]) },
];

function readCsv(file: string): { f: number[]; y: number[]; key: "A" | "T" } {
  const lines = fs.readFileSync(path.join(DATA, file), "utf8").trim().split(/\r?\n/);
  const head = lines[0].split(",");
  const key = head[1].trim() as "A" | "T";
  const f: number[] = [], y: number[] = [];
  for (const line of lines.slice(1)) { const [a, b] = line.split(",").map(Number); f.push(a); y.push(b); }
  return { f, y, key };
}

function mulberry32(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function gauss(rng: () => number) { let u = 0; while (u === 0) u = rng(); const v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

function run(specs: Spec[], sw: Sweep) {
  const loaded = specs.map((s) => {
    const vars: Record<string, number[]> = { f_THz: s.f, [s.key]: s.y };
    const buf = new TextEncoder().encode(JSON.stringify(vars));
    return { name: s.name, buffer: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer };
  });
  const r = analyzeFiles(loaded, { kind: sw.kind, target: "open", candidates: "", targetN: sw.targetN });
  return { role: r.overall, counts: r.peakCounts.join(","), modes: r.modes.map((m) => [m.freqSpan, m.depthSpan, m.role]) };
}

const LEVELS = [0.0025, 0.005, 0.01, 0.015, 0.02, 0.03, 0.05];
const NTRIALS = Number(process.env.MC_TRIALS ?? 200);
const noiseRows: string[] = ["sweep,sigma_rel,trials,role_match,nseq_match,both_match,roles_seen"];
const sparseRows: string[] = ["sweep,K,subset_type,subsets,role_match,indices_failed"];
const refRows: string[] = ["sweep,role,N_sequence,mode,dF_THz,dD,mode_role"];

for (const [si, sw] of sweeps.entries()) {
  const clean: Spec[] = sw.files.map(([csv, name]) => ({ name, ...readCsv(csv) }));
  const ref = run(clean, sw);
  ref.modes.forEach((m, i) => refRows.push(`${sw.id},${ref.role},"${ref.counts}",${i + 1},${(m[0] as number).toFixed(4)},${(m[1] as number).toFixed(4)},${m[2]}`));
  console.log(`${sw.id}: ref role=${ref.role} N=${ref.counts} modes=${JSON.stringify(ref.modes.map((m) => [Number((m[0] as number).toFixed(4)), Number((m[1] as number).toFixed(4)), m[2]]))}`);
  // ---- noise ----
  for (const [li, lev] of LEVELS.entries()) {
    let okRole = 0, okN = 0, okBoth = 0; const seen: Record<string, number> = {};
    for (let t = 0; t < NTRIALS; t++) {
      const rng = mulberry32(1000003 * (si + 1) + 7919 * (li + 1) + t);
      const noisy = clean.map((s) => { const mx = Math.max(...s.y.map(Math.abs)); return { ...s, y: s.y.map((v) => v + lev * mx * gauss(rng)) }; });
      const r = run(noisy, sw);
      seen[r.role] = (seen[r.role] ?? 0) + 1;
      if (r.role === ref.role) okRole++;
      if (r.counts === ref.counts) okN++;
      if (r.role === ref.role && r.counts === ref.counts) okBoth++;
    }
    noiseRows.push(`${sw.id},${lev},${NTRIALS},${(okRole / NTRIALS).toFixed(3)},${(okN / NTRIALS).toFixed(3)},${(okBoth / NTRIALS).toFixed(3)},"${JSON.stringify(seen).replace(/"/g, "'")}"`);
    console.log(`  noise ${lev}: role ${okRole}/${NTRIALS}  Nseq ${okN}/${NTRIALS}  ${JSON.stringify(seen)}`);
  }
  // ---- sparse ----
  const n = clean.length;
  const combos = (k: number, from: number[]): number[][] => k === 0 ? [[]] : from.flatMap((v, i) => combos(k - 1, from.slice(i + 1)).map((c) => [v, ...c]));
  for (const K of [3, 4]) {
    const all = combos(K, [...Array(n).keys()]);
    for (const [type, subs] of [["endpoints", all.filter((c) => c[0] === 0 && c[c.length - 1] === n - 1)], ["all", all]] as [string, number[][]][]) {
      let ok = 0; const failed: string[] = [];
      for (const c of subs) { const r = run(c.map((i) => clean[i]), sw); if (r.role === ref.role) ok++; else failed.push(c.join("-") + ":" + r.role); }
      sparseRows.push(`${sw.id},${K},${type},${subs.length},${(ok / subs.length).toFixed(3)},"${failed.join(" ")}"`);
      console.log(`  K=${K} ${type}: ${ok}/${subs.length} ${failed.join(" ")}`);
    }
  }
}
fs.writeFileSync("noise_results.csv", noiseRows.join("\n") + "\n");
fs.writeFileSync("sparse_results.csv", sparseRows.join("\n") + "\n");
fs.writeFileSync("reference_results.csv", refRows.join("\n") + "\n");
