/**
 * Plain-text spectrum reader (two-column CSV / TXT / DAT), added for the revision (Reviewer 1, comment 6).
 * The file name still carries the geometric parameters, as for .mat files.
 *
 * Rules:
 * - Blank lines and comment lines starting with "#", "%", "//" or "!" are skipped.
 * - The delimiter (comma, semicolon, tab, or whitespace) is detected automatically.
 * - Leading non-numeric lines are treated as column headers. A frequency unit in the first
 *   header cell (THz, GHz, Hz) is honored. If a numeric frequency exceeds 100 and no unit is
 *   given (and --freq-unit is not given), the file is rejected: pass freqUnit ("THz" | "GHz" | "Hz") explicitly, or name the
 *   unit in the header. Units are never guessed silently.
 * - A spectrum-type hint is read from the second header cell (T, A, R) when present; otherwise
 *   kind is null and the caller must pass --kind A or --kind T.
 * - Rows must have at least two finite numeric values. Any other row is an error (no silent drops).
 * - Rows are sorted by ascending frequency.
 */
export type FreqUnit = "THz" | "GHz" | "Hz";
export type TextSpectrum = { freq: number[]; y: number[]; kind: "A" | "T" | null; unit: FreqUnit; delimiter: string; header: string[] | null };

const NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;

function splitRow(line: string, delim: string): string[] {
  if (delim === "ws") return line.trim().split(/\s+/);
  return line.split(delim).map((c) => c.trim());
}

function detectDelimiter(line: string): string {
  if (line.includes(",")) return ",";
  if (line.includes(";")) return ";";
  if (line.includes("\t")) return "\t";
  return "ws";
}

function isNumericRow(cells: string[]): boolean {
  return cells.length >= 2 && NUM.test(cells[0]) && NUM.test(cells[1]);
}

function unitFromHeader(cell: string): FreqUnit | null {
  const c = cell.toLowerCase();
  if (/thz/.test(c)) return "THz";
  if (/ghz/.test(c)) return "GHz";
  if (/(^|[^a-z])hz([^a-z]|$)/.test(c)) return "Hz";
  return null;
}

export function readTextSpectrum(text: string, options: { freqUnit?: FreqUnit; kind?: "auto" | "A" | "T" } = {}): TextSpectrum {
  const raw = text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
  const lines = raw
    .map((l, i) => ({ l: l.trim(), n: i + 1 }))
    .filter(({ l }) => l !== "" && !/^(#|%|\/\/|!)/.test(l));
  if (lines.length === 0) throw new Error("文本谱为空");
  const delim = detectDelimiter(lines[0].l);
  let header: string[] | null = null;
  let start = 0;
  if (!isNumericRow(splitRow(lines[0].l, delim))) {
    header = splitRow(lines[0].l, delim);
    start = 1;
  }
  const headerUnit = header ? unitFromHeader(header[0]) : null;
  const freq: number[] = [];
  const y: number[] = [];
  for (let i = start; i < lines.length; i++) {
    const cells = splitRow(lines[i].l, delim);
    if (cells.length < 2) throw new Error(`第 ${lines[i].n} 行少于两列`);
    if (!NUM.test(cells[0]) || !NUM.test(cells[1])) {
      throw new Error(`第 ${lines[i].n} 行不是两个有限数值: "${lines[i].l}"`);
    }
    freq.push(Number(cells[0]));
    y.push(Number(cells[1]));
  }
  if (freq.length < 2) throw new Error("文本谱的数据行少于两行");

  let unit: FreqUnit | null = headerUnit ?? options.freqUnit ?? null;
  const maxAbs = Math.max(...freq.map(Math.abs));
  if (!unit) {
    if (maxAbs > 100) {
      throw new Error("频率数值大于 100，但表头没有单位。请在表头写明 THz/GHz/Hz，或用 --freq-unit 指定单位。");
    }
    unit = "THz";
  }
  const factor = unit === "Hz" ? 1e-12 : unit === "GHz" ? 1e-3 : 1;
  let kind: "A" | "T" | null = null;
  const h2 = header && header[1] ? header[1].trim().toLowerCase() : "";
  if (/^(t|trans|transmission)\b/.test(h2)) kind = "T";
  else if (/^(r|refl|reflection)\b/.test(h2)) kind = "T";
  else if (/^(a|abs|absorption)\b/.test(h2)) kind = "A";
  if (options.kind === "A" || options.kind === "T") kind = options.kind;

  const order = freq.map((_, i) => i).sort((a, b) => freq[a] - freq[b]);
  return {
    freq: order.map((i) => freq[i] * factor),
    y: order.map((i) => y[i]),
    kind,
    unit,
    delimiter: delim === "ws" ? "whitespace" : delim === "\t" ? "tab" : delim,
    header,
  };
}
