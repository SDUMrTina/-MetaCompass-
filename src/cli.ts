/**
 * Command-line runner for the MetaCompass classifier.
 * This file only loads .mat spectra and prints the report; it does not change
 * the classification rules in analyze.ts.
 *
 * Usage:
 *   npx tsx src/cli.ts [options] file1.mat file2.mat ...
 *
 * Options:
 *   --kind auto|A|T       Spectrum type (default: auto)
 *   --target open|shift   Design goal (default: open)
 *   --swept <name>        Swept parameter key, if not obvious from the file names
 *   --candidates <list>   Comma-separated candidate degrees of freedom
 *   --targetN <n>         Target peak count N* (default: 2)
 *   --fMin <THz>          Optional lower frequency bound
 *   --fMax <THz>          Optional upper frequency bound
 */
import fs from "node:fs";
import path from "node:path";
import { analyzeFiles, type LoadedFile, type SpectrumKind, type Target } from "@/lib/compass/analyze";

function arg(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function files(): string[] {
  const flags = new Set(["--kind", "--target", "--swept", "--candidates", "--targetN", "--fMin", "--fMax"]);
  const out: string[] = [];
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (flags.has(argv[i])) {
      i += 1;
      continue;
    }
    if (argv[i].startsWith("-")) {
      console.error("Unknown option:", argv[i]);
      process.exit(1);
    }
    out.push(argv[i]);
  }
  return out;
}

const paths = files();
if (paths.length < 2) {
  console.error("Usage: npx tsx src/cli.ts [options] file1.mat file2.mat ...");
  console.error("  --kind auto|A|T   --target open|shift   --swept <name>");
  console.error("  --candidates <a,b,c>   --targetN <n>   --fMin <THz>   --fMax <THz>");
  process.exit(1);
}

const loaded: LoadedFile[] = paths.map((p) => {
  const buf = fs.readFileSync(p);
  const copy = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return { name: path.basename(p), buffer: copy as ArrayBuffer };
});

const kind = (arg("--kind") ?? "auto") as SpectrumKind;
const target = (arg("--target") ?? "open") as Target;
const fMin = arg("--fMin") !== undefined ? Number(arg("--fMin")) : undefined;
const fMax = arg("--fMax") !== undefined ? Number(arg("--fMax")) : undefined;
const targetN = arg("--targetN") !== undefined ? Number(arg("--targetN")) : undefined;

const result = analyzeFiles(loaded, {
  kind,
  target,
  sweptKey: arg("--swept"),
  candidates: arg("--candidates") ?? "",
  fMin,
  fMax,
  targetN,
});

console.log(result.report);
console.log("");
console.log(
  `overall=${result.overall}  peakCounts=${result.peakCounts.join(",")}  next=${result.nextKeys.join(", ") || "(none)"}`,
);
