
/** R2 #2 ablation: original parameter names vs anonymized x1, x2, ... labels, legacy vs label-free recommendation. */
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

type Sweep = { id: string; kind: "A" | "T"; targetN: number; swept: string; cands: string; files: string[]; map: Record<string, string> };
const sweeps: Sweep[] = [
  { id: "c1_P_d2", kind: "T", targetN: 2, swept: "P", cands: "delta, L", files: [360, 380, 400, 420, 440].map((p) => "P(" + p + ")_delta(2).csv"), map: { P: "x1", delta: "x2", L: "x3" } },
  { id: "c1_P_d8", kind: "T", targetN: 2, swept: "P", cands: "delta, L", files: [360, 380, 400, 420, 440].map((p) => "P(" + p + ")_delta(8).csv"), map: { P: "x1", delta: "x2", L: "x3" } },
  { id: "c1_delta", kind: "T", targetN: 2, swept: "delta", cands: "P, L", files: [0, 2, 4, 6, 8, 10].map((d) => "P(400)_delta(" + d + ").csv"), map: { P: "x1", delta: "x2", L: "x3" } },
  { id: "c2_l", kind: "A", targetN: 3, swept: "l", cands: "delta, gap", files: [90, 92, 94, 96, 98].map((l) => "l(" + l + ").csv"), map: { l: "x1", delta: "x2", gap: "x3" } },
  { id: "c2_delta", kind: "A", targetN: 3, swept: "delta", cands: "delta2, gap, l", files: [0, 5, 10, 15, 20].map((d) => "delta(" + d + ")_g(6)_l(94).csv"), map: { delta: "x1", g: "x2", l: "x3", delta2: "x4", gap: "x5" } },
  { id: "c2_delta2", kind: "A", targetN: 3, swept: "delta2", cands: "l, g", files: [0, 10, 15, 20, 25].map((d) => "delta2(" + d + ")_delta(10)_g(6)_g2(4)_l(94).csv"), map: { delta2: "x1", delta: "x2", g: "x3", g2: "x4", l: "x5" } },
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
  const orig = s.files.map((f) => path.join(IN, s.id, f));
  const anon = s.files.map((f) => {
    const nn = renameFile(f, s.map);
    fs.copyFileSync(path.join(IN, s.id, f), path.join(dir, nn));
    return path.join(dir, nn);
  });
  say("  anonymized files: " + anon.map((f) => path.basename(f)).join(", "));
  const anonCands = s.cands.split(",").map((c) => s.map[c.trim()] ?? c.trim()).join(", ");
  const res: Record<string, string> = {};
  for (const mode of ["legacy", "label-free"]) {
    res["orig_" + mode] = cli(["--kind", s.kind, "--swept", s.swept, "--candidates", s.cands, "--targetN", String(s.targetN), "--recommend", mode, ...orig]);
    res["anon_" + mode] = cli(["--kind", s.kind, "--swept", s.map[s.swept], "--candidates", anonCands, "--targetN", String(s.targetN), "--recommend", mode, ...anon]);
    for (const names of ["orig", "anon"]) {
      const o = res[names + "_" + mode];
      const nx = nextOf(o);
      table.push([s.id, names === "orig" ? "semantic" : "anonymized", mode, names === "orig" ? s.swept : s.map[s.swept], (summary(o).match(/overall=(\w+)/) ?? [])[1], (summary(o).match(/peakCounts=([^ ]+)/) ?? [])[1], nx.replace(/, /g, " "), (names === "anon" ? back(nx, s.map) : nx).replace(/, /g, " ")].join(","));
      say("  " + (names === "orig" ? "semantic  " : "anonymized") + "  " + mode.padEnd(10) + "  " + summary(o) + (names === "anon" ? "   [translated back: next=" + back(nx, s.map) + "]" : ""));
    }
  }
  // classification must not depend on names
  const cls = (o: string) => summary(o).replace(/next=.*$/, "");
  check(s.id + ": role and peak counts identical for semantic and anonymized names (legacy)", cls(res.orig_legacy) === cls(res.anon_legacy));
  check(s.id + ": role and peak counts identical for semantic and anonymized names (label-free)", cls(res["orig_label-free"]) === cls(res["anon_label-free"]));
  check(s.id + ": label-free recommendation is invariant under renaming (translated back)", back(nextOf(res["anon_label-free"]), s.map) === nextOf(res["orig_label-free"]), nextOf(res["orig_label-free"]) + " vs " + back(nextOf(res["anon_label-free"]), s.map));
  const legacyChanged = back(nextOf(res.anon_legacy), s.map) !== nextOf(res.orig_legacy);
  say("  legacy keyword ordering changed by anonymization: " + (legacyChanged ? "YES" : "no") + "  (semantic: " + nextOf(res.orig_legacy) + " | anonymized->back: " + back(nextOf(res.anon_legacy), s.map) + ")");
  // numeric part of the report (sections 1, 2, 4) identical after translating labels back
  fs.writeFileSync(path.join(OUT, s.id + "_label-free_semantic.txt"), res["orig_label-free"]);
  fs.writeFileSync(path.join(OUT, s.id + "_label-free_anonymized.txt"), res["anon_label-free"]);
}
fs.writeFileSync(path.join(OUT, "ablation_table.csv"), table.join("\n") + "\n");
say("\n" + pass + " passed, " + fail + " failed");
fs.writeFileSync(path.join(OUT, "ablation_log.txt"), lines.join("\n") + "\n");
