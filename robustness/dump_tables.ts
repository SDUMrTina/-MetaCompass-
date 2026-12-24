/** Recompute Table 2 / Table A1 quantities from the figure CSVs with the unchanged engine. */
import fs from "node:fs";
import path from "node:path";
import { analyzeFiles } from "@/lib/compass/analyze";
const DATA = process.env.MC_DATA ?? "";
if (!DATA) { console.error("Set MC_DATA to the folder containing the spectrum CSV files."); process.exit(2); }
const sweeps: [string, number, "A" | "T", [string, string][]][] = [
  ["c1_P_d2", 2, "T", [360, 380, 400, 420, 440].map((p) => [`Fig2_P${p}_delta2.csv`, `P(${p})_delta(2).mat`])],
  ["c1_P_d8", 2, "T", [360, 380, 400, 420, 440].map((p) => [`Fig2_P${p}_delta8.csv`, `P(${p})_delta(8).mat`])],
  ["c1_delta", 2, "T", [0, 2, 4, 6, 8, 10].map((d) => [`Fig3_delta${d}.csv`, `P(400)_delta(${d}).mat`])],
  ["c2_l", 3, "A", [90, 92, 94, 96, 98].map((l) => [`Fig4_l${l}.csv`, `l(${l}).mat`])],
  ["c2_delta", 3, "A", [0, 5, 10, 15, 20].map((d) => [`Fig4_delta${d}_onegap.csv`, `delta(${d})_g(6)_l(94).mat`])],
  ["c2_delta2", 3, "A", [0, 10, 15, 20, 25].map((d) => [`Fig4_delta2_${d}.csv`, `delta2(${d})_delta(10)_g(6)_g2(4)_l(94).mat`])],
];
const out: any = {};
for (const [id, targetN, kind, files] of sweeps) {
  const loaded = files.map(([csv, name]) => {
    const lines = fs.readFileSync(path.join(DATA, csv), "utf8").trim().split(/\r?\n/);
    const key = lines[0].split(",")[1].trim();
    const f: number[] = [], y: number[] = [];
    for (const l of lines.slice(1)) { const [a, b] = l.split(",").map(Number); f.push(a); y.push(b); }
    const buf = new TextEncoder().encode(JSON.stringify({ f_THz: f, [key]: y }));
    return { name, buffer: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer };
  });
  const r = analyzeFiles(loaded, { kind, target: "open", candidates: "", targetN });
  out[id] = { swept: r.sweptKey, role: r.overall, counts: r.peakCounts, next: r.nextKeys,
    modes: r.modes, rows: r.rows.map((row) => ({ x: row.value, cells: row.cells })) };
}
fs.writeFileSync("engine_tables.json", JSON.stringify(out, null, 1));
console.log("ok");
