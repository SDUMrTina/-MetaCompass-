/** Recompute Table 2 quantities from the example spectra with the unchanged engine. */
import fs from "node:fs";
import { coupling, loadSweep, main9, runMC } from "./sweeps";

const out: Record<string, unknown> = {};
for (const sw of [...main9, ...coupling]) {
  const loaded = loadSweep(sw);
  const r = runMC(loaded, sw);
  out[sw.id] = {
    swept: r.swept,
    role: r.role,
    counts: r.raw.peakCounts,
    deltaN: r.deltaN,
    next: r.nextKeys,
    modes: r.raw.modes,
    rows: r.rows,
  };
  console.log(`${sw.id.padEnd(10)} ${r.role.padEnd(5)} N=${r.counts}`);
}
fs.writeFileSync("engine_tables.json", JSON.stringify(out, null, 1) + "\n");
console.log("ok");
