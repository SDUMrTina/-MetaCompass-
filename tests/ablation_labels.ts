/** Label ablation: original parameter names vs anonymized x1, x2, ... labels, legacy vs label-free recommendation. */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const IN = path.join(HERE, "inputs");
const OUT = path.join(HERE, "output", "ablation");
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

type Sweep = {
  id: string;
  kind: "A" | "T";
  targetN: number;
  swept: string;
  cands: string;
  files: string[];
  values?: string;
  map: Record<string, string>;
};

const sweeps: Sweep[] = [
  { id: "C1_P4", kind: "T", targetN: 2, swept: "P", cands: "delta, L, R1", files: ["case1/P(380)_delta(40).txt", "case1/P(400)_delta(40).txt", "case1/P(420)_delta(40).txt", "case1/P(440)_delta(40).txt"], map: { P: "x1", delta: "x2", L: "x3", R1: "x4" } },
  { id: "C1_dP400", kind: "T", targetN: 2, swept: "delta", cands: "P, L, R1", files: [0, 10, 20, 30, 40, 50].map((d) => "case1/P(400)_delta(" + d + ").txt"), map: { P: "x1", delta: "x2", L: "x3", R1: "x4" } },
  { id: "C1_dP380", kind: "T", targetN: 2, swept: "delta", cands: "P, L, R1", files: ["case1/P380_delta(0).txt", "case1/P380_delta(20).txt", "case1/P380_delta(40).txt", "case1/P380_delta(50).txt"], values: "0,20,40,50", map: { delta: "x1", P: "x2", L: "x3", R1: "x4" } },
  { id: "C1_dP420", kind: "T", targetN: 2, swept: "delta", cands: "P, L, R1", files: ["case1/P420_delta(0).txt", "case1/P420_delta(20).txt", "case1/P420_delta(40).txt", "case1/P420_delta(50).txt"], values: "0,20,40,50", map: { delta: "x1", P: "x2", L: "x3", R1: "x4" } },
  { id: "C1_L", kind: "T", targetN: 2, swept: "L", cands: "P, delta, R1", files: ["case1/L(260).txt", "case1/P(400)_delta(40).txt", "case1/L(300).txt", "case1/L(320).txt"], values: "260,280,300,320", map: { L: "x1", P: "x2", delta: "x3", R1: "x4" } },
  { id: "C1_R1", kind: "T", targetN: 2, swept: "R1", cands: "P, delta, L", files: ["case1/R1(60).txt", "case1/R1(70).txt", "case1/P(400)_delta(40).txt", "case1/R1(90).txt"], values: "60,70,80,90", map: { R1: "x1", P: "x2", delta: "x3", L: "x4" } },
  { id: "C2_l", kind: "A", targetN: 3, swept: "l", cands: "delta, delta2", files: [90, 92, 94, 96, 98].map((l) => "case2/l(" + l + ").txt"), map: { l: "x1", delta: "x2", delta2: "x3" } },
  { id: "C2_d1", kind: "A", targetN: 3, swept: "delta", cands: "delta2, l", files: [0, 5, 10, 15, 20].map((d) => "case2/delta(" + d + ").txt"), map: { delta: "x1", delta2: "x2", l: "x3" } },
  { id: "C2_d2", kind: "A", targetN: 3, swept: "delta2", cands: "delta, l", files: [12, 14, 16, 18, 20].map((d) => "case2/delta2(" + d + ").txt"), map: { delta2: "x1", delta: "x2", l: "x3" } },
];

function cli(args: string[]) {
  return execFileSync(path.join(ROOT, "node_modules/.bin/tsx"), ["src/cli.ts", ...args], { cwd: ROOT, encoding: "utf8" });
}
function summary(out: string) { return out.trim().split("\n").filter((l) => l.startsWith("overall=")).pop() ?? ""; }
function nextOf(out: string) { const m = summary(out).match(/next=(.*)$/); return m ? m[1] : ""; }
function renameFile(name: string, map: Record<string, string>) {
  return name.replace(/([A-Za-z][A-Za-z0-9]*?)\(/g, (all, key) => (map[key] ?? key) + "(");
}
function back(text: string, map: Record<string, string>) {
  const inv = Object.fromEntries(Object.entries(map).map(([k, v]) => [v, k]));
  return text.replace(/\bx\d\b/g, (x) => inv[x] ?? x);
}

const lines: string[] = [];
const say = (s: string) => { lines.push(s); console.log(s); };
const table: string[] = ["sweep,names,recommend_mode,swept,overall,peak_counts,next_candidates,next_candidates_translated_back"];
let pass = 0, fail = 0;
const check = (n: string, ok: boolean, d = "") => { if (ok) pass++; else fail++; say((ok ? "PASS" : "FAIL") + "  " + n + (d ? "  -- " + d : "")); };

for (const s of sweeps) {
  say("\n## " + s.id);
  const dir = path.join(OUT, s.id + "_anon");
  fs.mkdirSync(dir, { recursive: true });
  const orig = s.files.map((f) => path.join(IN, f));
  const anon = s.files.map((f) => {
    const base = path.basename(f);
    const nn = renameFile(base, s.map);
    fs.copyFileSync(path.join(IN, f), path.join(dir, nn));
    return path.join(dir, nn);
  });
  say("  anonymized files: " + anon.map((f) => path.basename(f)).join(", "));
  const anonCands = s.cands.split(",").map((c) => s.map[c.trim()] ?? c.trim()).join(", ");
  const valueArgs = s.values ? ["--values", s.values] : [];
  const res: Record<string, string> = {};
  for (const mode of ["legacy", "label-free"]) {
    res["orig_" + mode] = cli(["--kind", s.kind, "--swept", s.swept, "--candidates", s.cands, "--targetN", String(s.targetN), "--recommend", mode, ...valueArgs, ...orig]);
    res["anon_" + mode] = cli(["--kind", s.kind, "--swept", s.map[s.swept], "--candidates", anonCands, "--targetN", String(s.targetN), "--recommend", mode, ...valueArgs, ...anon]);
    for (const names of ["orig", "anon"]) {
      const o = res[names + "_" + mode];
      const nx = nextOf(o);
      table.push([s.id, names === "orig" ? "semantic" : "anonymized", mode, names === "orig" ? s.swept : s.map[s.swept], (summary(o).match(/overall=(\w+)/) ?? [])[1], (summary(o).match(/peakCounts=([^ ]+)/) ?? [])[1], nx.replace(/, /g, " "), (names === "anon" ? back(nx, s.map) : nx).replace(/, /g, " ")].join(","));
      say("  " + (names === "orig" ? "semantic  " : "anonymized") + "  " + mode.padEnd(10) + "  " + summary(o) + (names === "anon" ? "   [translated back: next=" + back(nx, s.map) + "]" : ""));
    }
  }
  const cls = (o: string) => summary(o).replace(/next=.*$/, "");
  check(s.id + ": role and peak counts identical for semantic and anonymized names (legacy)", cls(res.orig_legacy) === cls(res.anon_legacy));
  check(s.id + ": role and peak counts identical for semantic and anonymized names (label-free)", cls(res["orig_label-free"]) === cls(res["anon_label-free"]));
  check(s.id + ": label-free recommendation is invariant under renaming (translated back)", back(nextOf(res["anon_label-free"]), s.map) === nextOf(res["orig_label-free"]), nextOf(res["orig_label-free"]) + " vs " + back(nextOf(res["anon_label-free"]), s.map));
  const legacyChanged = back(nextOf(res.anon_legacy), s.map) !== nextOf(res.orig_legacy);
  say("  legacy keyword ordering changed by anonymization: " + (legacyChanged ? "YES" : "no") + "  (semantic: " + nextOf(res.orig_legacy) + " | anonymized->back: " + back(nextOf(res.anon_legacy), s.map) + ")");
  fs.writeFileSync(path.join(OUT, s.id + "_label-free_semantic.txt"), res["orig_label-free"]);
  fs.writeFileSync(path.join(OUT, s.id + "_label-free_anonymized.txt"), res["anon_label-free"]);
}
fs.writeFileSync(path.join(OUT, "ablation_table.csv"), table.join("\n") + "\n");
say("\n" + pass + " passed, " + fail + " failed");
fs.writeFileSync(path.join(OUT, "ablation_log.txt"), lines.join("\n") + "\n");
if (fail > 0) process.exit(1);
