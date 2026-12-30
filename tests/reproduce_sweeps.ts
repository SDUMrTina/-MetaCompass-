/**
 * Reproduce the 13 classification sweeps (9 main + 4 auxiliary coupling)
 * on the example spectra in tests/inputs/.
 *
 * Run from the repository root:
 *   npx tsx tests/reproduce_sweeps.ts
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeFiles, DEFAULT_SETTINGS, type SpectrumKind } from "../src/lib/compass/analyze";
import { readTextSpectrum } from "../src/lib/text/readText";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const C1 = path.join(ROOT, "tests", "inputs", "case1");
const C2 = path.join(ROOT, "tests", "inputs", "case2");
const EXPECTED = JSON.parse(fs.readFileSync(path.join(HERE, "expected_sweeps.json"), "utf8")) as Array<{
  id: string;
  role: string;
  counts: string;
  deltaN: number;
  modes: Array<{ dF: number; dD: number; role: string }>;
}>;

type SweepDef = {
  id: string;
  kind: SpectrumKind;
  targetN: number;
  files: string[];
  names?: string[];
};

const sweeps: SweepDef[] = [
  { id: "C1_P4", kind: "T", targetN: 2, files: ["P(380)_delta(40).txt", "P(400)_delta(40).txt", "P(420)_delta(40).txt", "P(440)_delta(40).txt"].map((f) => path.join(C1, f)) },
  { id: "C1_dP400", kind: "T", targetN: 2, files: ["P(400)_delta(0).txt", "P(400)_delta(10).txt", "P(400)_delta(20).txt", "P(400)_delta(30).txt", "P(400)_delta(40).txt", "P(400)_delta(50).txt"].map((f) => path.join(C1, f)) },
  { id: "C1_dP380", kind: "T", targetN: 2, files: ["P380_delta(0).txt", "P380_delta(20).txt", "P380_delta(40).txt", "P380_delta(50).txt"].map((f) => path.join(C1, f)) },
  { id: "C1_dP420", kind: "T", targetN: 2, files: ["P420_delta(0).txt", "P420_delta(20).txt", "P420_delta(40).txt", "P420_delta(50).txt"].map((f) => path.join(C1, f)) },
  { id: "C1_L", kind: "T", targetN: 2, files: ["L(260).txt", "P(400)_delta(40).txt", "L(300).txt", "L(320).txt"].map((f) => path.join(C1, f)), names: ["L(260).txt", "L(280).txt", "L(300).txt", "L(320).txt"] },
  { id: "C1_R1", kind: "T", targetN: 2, files: ["R1(60).txt", "R1(70).txt", "P(400)_delta(40).txt", "R1(90).txt"].map((f) => path.join(C1, f)), names: ["R1(60).txt", "R1(70).txt", "R1(80).txt", "R1(90).txt"] },
  { id: "C2_l", kind: "A", targetN: 3, files: ["l(90).txt", "l(92).txt", "l(94).txt", "l(96).txt", "l(98).txt"].map((f) => path.join(C2, f)) },
  { id: "C2_d1", kind: "A", targetN: 3, files: ["delta(0).txt", "delta(5).txt", "delta(10).txt", "delta(15).txt", "delta(20).txt"].map((f) => path.join(C2, f)) },
  { id: "C2_d2", kind: "A", targetN: 3, files: ["delta2(12).txt", "delta2(14).txt", "delta2(16).txt", "delta2(18).txt", "delta2(20).txt"].map((f) => path.join(C2, f)) },
  { id: "CP_P3_d0", kind: "T", targetN: 2, files: ["P380_delta(0).txt", "P(400)_delta(0).txt", "P420_delta(0).txt"].map((f) => path.join(C1, f)), names: ["P(380).txt", "P(400).txt", "P(420).txt"] },
  { id: "CP_P3_d20", kind: "T", targetN: 2, files: ["P380_delta(20).txt", "P(400)_delta(20).txt", "P420_delta(20).txt"].map((f) => path.join(C1, f)), names: ["P(380).txt", "P(400).txt", "P(420).txt"] },
  { id: "CP_P3_d40", kind: "T", targetN: 2, files: ["P(380)_delta(40).txt", "P(400)_delta(40).txt", "P(420)_delta(40).txt"].map((f) => path.join(C1, f)), names: ["P(380).txt", "P(400).txt", "P(420).txt"] },
  { id: "CP_P3_d50", kind: "T", targetN: 2, files: ["P380_delta(50).txt", "P(400)_delta(50).txt", "P420_delta(50).txt"].map((f) => path.join(C1, f)), names: ["P(380).txt", "P(400).txt", "P(420).txt"] },
];

let mismatches = 0;
for (const sweep of sweeps) {
  const loaded = sweep.files.map((fp, i) => {
    const spec = readTextSpectrum(fs.readFileSync(fp, "utf8"), { kind: sweep.kind });
    return {
      name: sweep.names ? sweep.names[i] : path.basename(fp),
      spectrum: { freq: spec.freq, y: spec.y, kind: spec.kind },
    };
  });
  const result = analyzeFiles(loaded, {
    kind: sweep.kind,
    target: "open",
    candidates: "",
    targetN: sweep.targetN,
    settings: { ...DEFAULT_SETTINGS, recommend: "label-free" },
  });
  const expected = EXPECTED.find((row) => row.id === sweep.id);
  if (!expected) {
    console.error("MISSING expected row:", sweep.id);
    mismatches++;
    continue;
  }
  const okRole = result.overall === expected.role;
  const okN = result.peakCounts.join(",") === expected.counts;
  const okDeltaN = result.deltaN === expected.deltaN;
  const okModes = result.modes.length === expected.modes.length && result.modes.every((mode, idx) =>
    Math.abs(mode.freqSpan - expected.modes[idx].dF) < 1e-9
    && Math.abs(mode.depthSpan - expected.modes[idx].dD) < 1e-9
    && mode.role === expected.modes[idx].role
  );
  if (!okRole || !okN || !okDeltaN || !okModes) {
    console.error("MISMATCH:", sweep.id, {
      role: result.overall,
      expectedRole: expected.role,
      counts: result.peakCounts.join(","),
      expectedCounts: expected.counts,
      deltaN: result.deltaN,
      expectedDeltaN: expected.deltaN,
      modes: result.modes.map((mode) => ({ dF: mode.freqSpan, dD: mode.depthSpan, role: mode.role })),
      expectedModes: expected.modes,
    });
    mismatches++;
  } else {
    console.log("VERIFIED:", sweep.id.padEnd(10), result.overall.padEnd(5), "N=" + expected.counts);
  }
}

if (mismatches > 0) {
  console.error(mismatches + " sweep(s) did not match the reference table.");
  process.exit(1);
}
console.log("All 13 sweeps reproduced.");
