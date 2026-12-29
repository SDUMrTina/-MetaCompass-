import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeFiles, DEFAULT_SETTINGS, type SpectrumKind } from "@/lib/compass/analyze";
import { readTextSpectrum } from "@/lib/text/readText";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "..");
export const DATA = process.env.MC_DATA ? path.resolve(process.env.MC_DATA) : path.join(ROOT, "tests", "inputs");

export type LoadedSpec = { name: string; spectrum: { freq: number[]; y: number[]; kind: "A" | "T" } };

export type SweepDef = {
  id: string;
  group: "main9" | "coupling";
  label: string;
  kind: SpectrumKind;
  targetN: number;
  candidates?: string;
  files: string[];
  overrideNames?: string[];
};

const C1 = path.join(DATA, "case1");
const C2 = path.join(DATA, "case2");

export const main9: SweepDef[] = [
  { id: "C1_P4", group: "main9", label: "P (δ = 40 µm)", kind: "T", targetN: 2, candidates: "delta,L,R1", files: [
    path.join(C1, "P(380)_delta(40).txt"),
    path.join(C1, "P(400)_delta(40).txt"),
    path.join(C1, "P(420)_delta(40).txt"),
    path.join(C1, "P(440)_delta(40).txt"),
  ]},
  { id: "C1_dP400", group: "main9", label: "δ (P = 400 µm)", kind: "T", targetN: 2, candidates: "P,L,R1", files: [
    path.join(C1, "P(400)_delta(0).txt"),
    path.join(C1, "P(400)_delta(10).txt"),
    path.join(C1, "P(400)_delta(20).txt"),
    path.join(C1, "P(400)_delta(30).txt"),
    path.join(C1, "P(400)_delta(40).txt"),
    path.join(C1, "P(400)_delta(50).txt"),
  ]},
  { id: "C1_dP380", group: "main9", label: "δ (P = 380 µm)", kind: "T", targetN: 2, candidates: "P,L,R1", files: [
    path.join(C1, "P380_delta(0).txt"),
    path.join(C1, "P380_delta(20).txt"),
    path.join(C1, "P380_delta(40).txt"),
    path.join(C1, "P380_delta(50).txt"),
  ]},
  { id: "C1_dP420", group: "main9", label: "δ (P = 420 µm)", kind: "T", targetN: 2, candidates: "P,L,R1", files: [
    path.join(C1, "P420_delta(0).txt"),
    path.join(C1, "P420_delta(20).txt"),
    path.join(C1, "P420_delta(40).txt"),
    path.join(C1, "P420_delta(50).txt"),
  ]},
  { id: "C1_L", group: "main9", label: "L (P = 400 µm)", kind: "T", targetN: 2, candidates: "P,delta,R1", files: [
    path.join(C1, "L(260).txt"),
    path.join(C1, "P(400)_delta(40).txt"),
    path.join(C1, "L(300).txt"),
    path.join(C1, "L(320).txt"),
  ], overrideNames: ["L(260).txt", "L(280).txt", "L(300).txt", "L(320).txt"] },
  { id: "C1_R1", group: "main9", label: "R1 (P = 400 µm)", kind: "T", targetN: 2, candidates: "P,delta,L", files: [
    path.join(C1, "R1(60).txt"),
    path.join(C1, "R1(70).txt"),
    path.join(C1, "P(400)_delta(40).txt"),
    path.join(C1, "R1(90).txt"),
  ], overrideNames: ["R1(60).txt", "R1(70).txt", "R1(80).txt", "R1(90).txt"] },
  { id: "C2_l", group: "main9", label: "l (no-gap, 90..98 µm)", kind: "A", targetN: 3, candidates: "delta,delta2", files: [
    path.join(C2, "l(90).txt"),
    path.join(C2, "l(92).txt"),
    path.join(C2, "l(94).txt"),
    path.join(C2, "l(96).txt"),
    path.join(C2, "l(98).txt"),
  ]},
  { id: "C2_d1", group: "main9", label: "δ (one-gap, 0..20 µm)", kind: "A", targetN: 3, candidates: "delta2", files: [
    path.join(C2, "delta(0).txt"),
    path.join(C2, "delta(5).txt"),
    path.join(C2, "delta(10).txt"),
    path.join(C2, "delta(15).txt"),
    path.join(C2, "delta(20).txt"),
  ]},
  { id: "C2_d2", group: "main9", label: "δ2 (two-gap, 12..20 µm)", kind: "A", targetN: 3, candidates: "", files: [
    path.join(C2, "delta2(12).txt"),
    path.join(C2, "delta2(14).txt"),
    path.join(C2, "delta2(16).txt"),
    path.join(C2, "delta2(18).txt"),
    path.join(C2, "delta2(20).txt"),
  ]},
];

export const coupling: SweepDef[] = [
  { id: "CP_P3_d0", group: "coupling", label: "P (380..420 at delta=0)", kind: "T", targetN: 2, files: [
    path.join(C1, "P380_delta(0).txt"),
    path.join(C1, "P(400)_delta(0).txt"),
    path.join(C1, "P420_delta(0).txt"),
  ], overrideNames: ["P(380).txt", "P(400).txt", "P(420).txt"] },
  { id: "CP_P3_d20", group: "coupling", label: "P (380..420 at delta=20)", kind: "T", targetN: 2, files: [
    path.join(C1, "P380_delta(20).txt"),
    path.join(C1, "P(400)_delta(20).txt"),
    path.join(C1, "P420_delta(20).txt"),
  ], overrideNames: ["P(380).txt", "P(400).txt", "P(420).txt"] },
  { id: "CP_P3_d40", group: "coupling", label: "P (380..420 at delta=40)", kind: "T", targetN: 2, files: [
    path.join(C1, "P(380)_delta(40).txt"),
    path.join(C1, "P(400)_delta(40).txt"),
    path.join(C1, "P(420)_delta(40).txt"),
  ], overrideNames: ["P(380).txt", "P(400).txt", "P(420).txt"] },
  { id: "CP_P3_d50", group: "coupling", label: "P (380..420 at delta=50)", kind: "T", targetN: 2, files: [
    path.join(C1, "P380_delta(50).txt"),
    path.join(C1, "P(400)_delta(50).txt"),
    path.join(C1, "P420_delta(50).txt"),
  ], overrideNames: ["P(380).txt", "P(400).txt", "P(420).txt"] },
];

export function loadSweep(sw: SweepDef): LoadedSpec[] {
  return sw.files.map((fp, idx) => {
    if (!fs.existsSync(fp)) throw new Error("Missing spectrum: " + fp);
    const spec = readTextSpectrum(fs.readFileSync(fp, "utf8"), { kind: sw.kind });
    const kind = spec.kind === "A" || spec.kind === "T" ? spec.kind : (sw.kind === "A" ? "A" : "T");
    return {
      name: sw.overrideNames ? sw.overrideNames[idx] : path.basename(fp),
      spectrum: { freq: spec.freq, y: spec.y, kind },
    };
  });
}

export function runMC(loaded: LoadedSpec[], sw: SweepDef, extraSettings: Partial<typeof DEFAULT_SETTINGS> = {}) {
  const r = analyzeFiles(loaded, {
    kind: sw.kind,
    target: "open",
    candidates: sw.candidates ?? "",
    targetN: sw.targetN,
    settings: { ...DEFAULT_SETTINGS, recommend: "label-free", ...extraSettings },
  });
  return {
    role: r.overall as string,
    counts: r.peakCounts.join(","),
    deltaN: r.deltaN as number,
    bandMultiplying: r.bandMultiplying as boolean,
    nextKeys: r.nextKeys as string[],
    modes: r.modes.map((m) => ({
      label: m.label,
      dF: m.freqSpan,
      dD: m.depthSpan,
      role: m.role as string,
    })),
    rows: r.rows.map((row) => ({ x: row.value, cells: row.cells })),
    freqMin: r.freqMin as number,
    freqMax: r.freqMax as number,
    swept: r.sweptKey as string,
    raw: r,
  };
}
