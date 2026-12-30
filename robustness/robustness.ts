/**
 * Threshold, noise, sparse-sampling, and tracking-window tests of the classifier.
 * Uses the unchanged engine and the example spectra in tests/inputs/.
 *
 * Run from robustness/:
 *   ../node_modules/.bin/tsx --tsconfig tsconfig.json robustness.ts
 */
import fs from "node:fs";
import { loadSweep, main9, runMC, type LoadedSpec } from "./sweeps";

function mulberry32(a: number) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(rng: () => number) {
  let u = 0, v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const LEVELS = [0.0025, 0.005, 0.01, 0.015, 0.02, 0.03, 0.05];
const NTRIALS = Number(process.env.MC_TRIALS ?? 200);
const loadedMain9 = main9.map((sw) => ({ sw, loaded: loadSweep(sw), ref: runMC(loadSweep(sw), sw) }));

const refRows: string[] = ["sweep,role,N_sequence,deltaN,mode,dF_THz,dD,mode_role"];
for (const item of loadedMain9) {
  item.ref.modes.forEach((m, i) => {
    refRows.push(`${item.sw.id},${item.ref.role},"${item.ref.counts}",${item.ref.deltaN},${i + 1},${m.dF.toFixed(4)},${m.dD.toFixed(4)},${m.role}`);
  });
  console.log(`${item.sw.id}: ref role=${item.ref.role} N=${item.ref.counts} modes=${JSON.stringify(item.ref.modes.map((m) => [Number(m.dF.toFixed(4)), Number(m.dD.toFixed(4)), m.role]))}`);
}
fs.writeFileSync("reference_results.csv", refRows.join("\n") + "\n");

const tauFGrid = [0.004, 0.008, 0.010, 0.012, 0.016, 0.020, 0.028];
const tauDGrid = [0.02, 0.03, 0.04, 0.06, 0.08, 0.10, 0.12];
const gridRows: string[] = ["tauF,tauD,agree_count,agree_pct,mismatches"];
let grid9of9 = 0;
for (const tf of tauFGrid) {
  for (const td of tauDGrid) {
    let ok = 0;
    const mm: string[] = [];
    for (const item of loadedMain9) {
      const r = runMC(item.loaded, item.sw, { tauF: tf, tauD: td });
      if (r.role === item.ref.role) ok++;
      else mm.push(`${item.sw.id}:${r.role}`);
    }
    if (ok === main9.length) grid9of9++;
    gridRows.push(`${tf},${td},${ok},${((100 * ok) / main9.length).toFixed(1)},"${mm.join(";")}"`);
  }
}
fs.writeFileSync("threshold_grid_7x7.csv", gridRows.join("\n") + "\n");
console.log(`7x7 grid: ${grid9of9}/${tauFGrid.length * tauDGrid.length} cells have 9/9 agreement`);

const stabRows: string[] = ["sweep,tauF_min,tauF_max,tauD_min,tauD_max,BW,fc,tauF_BW_min,tauF_BW_max,tauF_fc_min,tauF_fc_max"];
for (const item of loadedMain9) {
  const BW = item.ref.freqMax - item.ref.freqMin;
  const fc = 0.5 * (item.ref.freqMax + item.ref.freqMin);
  let tfMin = 999, tfMax = -1;
  for (let i = 1; i <= 500; i++) {
    const tf = i * 0.001;
    const r = runMC(item.loaded, item.sw, { tauF: tf, tauD: 0.06 });
    if (r.role === item.ref.role) { if (tf < tfMin) tfMin = tf; if (tf > tfMax) tfMax = tf; }
  }
  let tdMin = 999, tdMax = -1;
  for (let i = 1; i <= 500; i++) {
    const td = i * 0.001;
    const r = runMC(item.loaded, item.sw, { tauF: 0.012, tauD: td });
    if (r.role === item.ref.role) { if (td < tdMin) tdMin = td; if (td > tdMax) tdMax = td; }
  }
  stabRows.push(`${item.sw.id},${tfMin.toFixed(3)},${tfMax.toFixed(3)},${tdMin.toFixed(3)},${tdMax.toFixed(3)},${BW.toFixed(3)},${fc.toFixed(3)},${(tfMin / BW).toFixed(4)},${(tfMax / BW).toFixed(4)},${(tfMin / fc).toFixed(4)},${(tfMax / fc).toFixed(4)}`);
  console.log(`${item.sw.id.padEnd(10)} tauF:[${tfMin.toFixed(3)},${tfMax.toFixed(3)}] tauD:[${tdMin.toFixed(3)},${tdMax.toFixed(3)}]`);
}
fs.writeFileSync("threshold_stability_intervals.csv", stabRows.join("\n") + "\n");

const nwLines: string[] = [];
for (const item of loadedMain9) {
  const BW = item.ref.freqMax - item.ref.freqMin;
  const fc = 0.5 * (item.ref.freqMax + item.ref.freqMin);
  for (const [mode, scale] of [["BW", BW], ["fc", fc]] as [string, number][]) {
    const okK: number[] = [];
    for (let ki = 1; ki <= 300; ki++) {
      const k = ki / 100;
      const r = runMC(item.loaded, item.sw, { trackingWindow: k * scale });
      if (r.role === item.ref.role && r.counts === item.ref.counts) okK.push(k);
    }
    const line = `${item.sw.id.padEnd(10)} k*${mode.padEnd(2)} (scale=${scale.toFixed(3)}): ok_range=[${okK[0]?.toFixed(2) ?? "none"}..${okK[okK.length - 1]?.toFixed(2) ?? "none"}] count=${okK.length}/300 def_k=${(0.3 / scale).toFixed(3)}`;
    nwLines.push(line);
    console.log(line);
  }
}
fs.writeFileSync("normwin_main9.txt", nwLines.join("\n") + "\n");

const noiseRows = ["sweep,label,n_pts,sigma_pct,role_agree_pct,counts_agree_pct"];
console.log(`noise: ${NTRIALS} trials x ${LEVELS.length} levels`);
for (let si = 0; si < loadedMain9.length; si++) {
  const item = loadedMain9[si];
  const summary: string[] = [];
  for (let li = 0; li < LEVELS.length; li++) {
    const sig = LEVELS[li];
    const rng = mulberry32(20261230 + si * 1000 + li * 37);
    let rOk = 0, cOk = 0;
    for (let tr = 0; tr < NTRIALS; tr++) {
      const noisy: LoadedSpec[] = item.loaded.map((sp) => ({
        name: sp.name,
        spectrum: {
          freq: sp.spectrum.freq,
          kind: sp.spectrum.kind,
          y: sp.spectrum.y.map((v) => Math.max(0, Math.min(1, v + sig * gauss(rng)))),
        },
      }));
      const r = runMC(noisy, item.sw);
      if (r.role === item.ref.role) rOk++;
      if (r.counts === item.ref.counts) cOk++;
    }
    const rPct = (100 * rOk) / NTRIALS;
    const cPct = (100 * cOk) / NTRIALS;
    noiseRows.push(`${item.sw.id},"${item.sw.label}",${item.loaded.length},${(sig * 100).toFixed(2)},${rPct.toFixed(1)},${cPct.toFixed(1)}`);
    summary.push(`${(sig * 100).toFixed(2)}%:${rPct.toFixed(0)}%`);
  }
  console.log(`${item.sw.id.padEnd(10)} ${summary.join("  ")}`);
}
fs.writeFileSync("noise_results.csv", noiseRows.join("\n") + "\n");

const combos = (k: number, from: number[]): number[][] =>
  k === 0 ? [[]] : from.flatMap((v, i) => combos(k - 1, from.slice(i + 1)).map((c) => [v, ...c]));
const sparseRows = ["sweep,label,n_pts,K,endpoints_only,agree,total,agree_pct"];
for (const item of loadedMain9) {
  const n = item.loaded.length;
  const idxAll = Array.from({ length: n }, (_, i) => i);
  const parts: string[] = [];
  for (const K of [3, 4]) {
    if (K >= n) continue;
    const allC = combos(K, idxAll);
    const epC = allC.filter((c) => c[0] === 0 && c[c.length - 1] === n - 1);
    for (const [epFlag, list] of [[true, epC], [false, allC]] as [boolean, number[][]][]) {
      let ok = 0;
      for (const c of list) {
        const sub = c.map((i) => item.loaded[i]);
        const r = runMC(sub, item.sw);
        if (r.role === item.ref.role) ok++;
      }
      const pct = (100 * ok) / list.length;
      sparseRows.push(`${item.sw.id},"${item.sw.label}",${n},${K},${epFlag},${ok},${list.length},${pct.toFixed(1)}`);
      parts.push(`K${K}${epFlag ? "ep" : "all"}:${ok}/${list.length}`);
    }
  }
  console.log(`${item.sw.id.padEnd(10)} ${parts.join("  ")}`);
}
fs.writeFileSync("sparse_results.csv", sparseRows.join("\n") + "\n");
console.log("wrote robustness outputs");
