import { useMemo, useRef, useState } from "react";
import { Compass, Copy, FileUp, Loader2, RotateCcw } from "lucide-react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { analyzeFiles, listSweepKeys, type Analysis, type LoadedFile, type SpectrumKind, type Target } from "@/lib/compass/analyze";
import { parseFileName } from "@/lib/mat/readMat";
import { readTextSpectrum } from "@/lib/text/readText";
import { DEFAULT_SETTINGS, type Role, type Settings } from "@/lib/compass/analyze";


/** Display-only wording. Role codes stay unchanged. Legacy reports keep the original labels. */
function labelFreeClosing(analysis: Analysis): boolean {
  return analysis.recommendation.mode === "label-free" && (analysis.overall === "open" || analysis.overall === "both") && analysis.depthDirection === "weakening";
}
function labelFreeMixed(analysis: Analysis): boolean {
  return analysis.recommendation.mode === "label-free" && (analysis.overall === "open" || analysis.overall === "both") && analysis.depthDirection === "mixed";
}
function overallBadge(analysis: Analysis): string {
  if (labelFreeClosing(analysis)) return "变浅/减弱（关闭）";
  if (labelFreeMixed(analysis)) return "深度变化（非单调/混合）";
  return analysis.overall === "shift" ? "只搬峰" : analysis.overall === "open" ? "打开模式" : analysis.overall === "both" ? "峰和深度一起变" : "变化很弱";
}
function displayHeadline(analysis: Analysis): string {
  if (labelFreeClosing(analysis)) return `${analysis.sweptKey} 使模式变浅或消失（减弱/关闭），不是在打开共振`;
  if (labelFreeMixed(analysis)) return `${analysis.sweptKey} 改变了深度，但深度变化方向不一致（非单调/混合）`;
  return analysis.headline;
}
function modeTag(analysis: Analysis, index: number): string {
  const mode = analysis.modes[index];
  const diag = analysis.diagnostics[index];
  if (analysis.recommendation.mode === "label-free" && diag) {
    if (mode.role === "open" && diag.depthTrend === "weakening") return "变浅/减弱";
    if (mode.role === "both" && diag.depthTrend === "weakening") return "变浅/减弱";
    if (mode.role === "weak" && diag.presentCount <= 1 && diag.partialPresence) return "部分检出";
  }
  return mode.role === "shift" ? "搬峰" : mode.role === "open" ? "打开" : mode.role === "both" ? "两者" : "弱";
}

const TEXT_EXT = /\.(csv|txt|dat)$/i;
const INPUT_EXT = /\.(mat|csv|txt|dat)$/i;

/** Load one file: .mat as a buffer, CSV/TXT/DAT as a parsed two-column spectrum. */
async function loadDraft(name: string, buffer: ArrayBuffer): Promise<Draft> {
  if (TEXT_EXT.test(name)) {
    const spec = readTextSpectrum(new TextDecoder().decode(buffer));
    return { name, spectrum: { freq: spec.freq, y: spec.y, kind: spec.kind }, params: parseFileName(name) };
  }
  return { name, buffer, params: parseFileName(name) };
}

const P_SAMPLE = [380, 400, 420, 440].map((p) => `/samples/P(${p})_delta(40).txt`);
const D_SAMPLE = [0, 10, 20, 30, 40, 50].map((d) => `/samples/P(400)_delta(${d}).txt`);

type Draft = {
  name: string;
  buffer?: ArrayBuffer;
  spectrum?: { freq: number[]; y: number[]; kind: "A" | "T" | null };
  params: Record<string, number>;
};

function formatNum(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 100) return value.toFixed(1);
  if (abs >= 10) return value.toFixed(2);
  return value.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
}

function roleTone(role: Analysis["overall"]): string {
  if (role === "open") return "bg-ok/15 text-ok";
  if (role === "shift") return "bg-primary/15 text-primary";
  return "bg-surface-2 text-muted";
}

export function CompassApp() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [kind, setKind] = useState<SpectrumKind>("auto");
  const [target, setTarget] = useState<Target>("open");
  const [sweptKey, setSweptKey] = useState("");
  const [candidates, setCandidates] = useState("delta, gap, theta");
  const [targetN, setTargetN] = useState("2");
  const [fMin, setFMin] = useState("");
  const [fMax, setFMax] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [copied, setCopied] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  // Revision: user-adjustable detection/classification settings (defaults = paper values) and recommendation mode.
  const [adv, setAdv] = useState({
    tauF: String(DEFAULT_SETTINGS.tauF),
    tauD: String(DEFAULT_SETTINGS.tauD),
    pMin: String(DEFAULT_SETTINGS.pMin),
    trackingWindow: String(DEFAULT_SETTINGS.trackingWindow),
    smoothWidth: String(DEFAULT_SETTINGS.smoothWidth),
    sgOrder: String(DEFAULT_SETTINGS.sgOrder),
  });
  const [useSmoothedLevels, setUseSmoothedLevels] = useState(false);
  const [normalizeBy, setNormalizeBy] = useState<Settings["normalizeBy"]>("none");
  const [recommend, setRecommend] = useState<Settings["recommend"]>("label-free");
  const [exploredText, setExploredText] = useState("");

  const sweepKeys = useMemo(() => listSweepKeys(drafts), [drafts]);

  function addFiles(list: FileList | File[]) {
    const incoming = [...list].filter((file) => INPUT_EXT.test(file.name));
    if (incoming.length === 0) {
      setError("请选择 .mat 文件，或两列的 CSV/TXT 光谱文件。");
      return;
    }
    setError("");
    void Promise.all(
      incoming.map(async (file) => loadDraft(file.name, await file.arrayBuffer())),
    ).then((next) => {
      setDrafts((prev) => {
        const names = new Set(next.map((file) => file.name));
        return [...prev.filter((file) => !names.has(file.name)), ...next];
      });
      setAnalysis(null);
    }).catch((err) => setError(err instanceof Error ? err.message : "文件读取失败"));
  }

  async function loadSample(urls: string[], hint: string) {
    setBusy(true);
    setError("");
    setAnalysis(null);
    try {
      const next = await Promise.all(
        urls.map(async (url) => {
          const response = await fetch(url);
          if (!response.ok) throw new Error("示例谱没有加载成功");
          const name = decodeURIComponent(url.split("/").pop() ?? "sample.mat");
          const buffer = await response.arrayBuffer();
          return loadDraft(name, buffer);
        }),
      );
      setDrafts(next);
      setCandidates(hint);
      setSweptKey("");
      setKind("T");
      setTarget("open");
    } catch (err) {
      setError(err instanceof Error ? err.message : "示例谱读取失败");
    } finally {
      setBusy(false);
    }
  }

  function run() {
    setError("");
    setCopied(false);
    if (drafts.length < 2) {
      setError("至少放入两条谱。一次扫描里，每个参数点一个 .mat。");
      return;
    }
    setBusy(true);
    try {
      const files: LoadedFile[] = drafts.map((file) => ({ name: file.name, buffer: file.buffer, spectrum: file.spectrum }));
      const result = analyzeFiles(files, {
        kind,
        target,
        sweptKey: sweptKey || undefined,
        candidates,
        fMin: fMin.trim() === "" ? undefined : Number(fMin),
        fMax: fMax.trim() === "" ? undefined : Number(fMax),
        targetN: targetN.trim() === "" ? 2 : Math.max(1, Math.round(Number(targetN))),
        settings: {
          tauF: adv.tauF.trim() === "" ? DEFAULT_SETTINGS.tauF : Number(adv.tauF),
          tauD: adv.tauD.trim() === "" ? DEFAULT_SETTINGS.tauD : Number(adv.tauD),
          pMin: adv.pMin.trim() === "" ? DEFAULT_SETTINGS.pMin : Number(adv.pMin),
          trackingWindow: adv.trackingWindow.trim() === "" ? DEFAULT_SETTINGS.trackingWindow : Number(adv.trackingWindow),
          smoothWidth: adv.smoothWidth.trim() === "" ? DEFAULT_SETTINGS.smoothWidth : Number(adv.smoothWidth),
          sgOrder: adv.sgOrder.trim() === "" ? DEFAULT_SETTINGS.sgOrder : Number(adv.sgOrder),
          useSmoothedLevels,
          normalizeBy,
          recommend,
          explored: Object.fromEntries(
            exploredText
              .split(/[,，]/)
              .map((item) => item.split("=").map((t) => t.trim()))
              .filter((pair) => pair.length === 2 && ["shift", "open", "both", "weak"].includes(pair[1]))
              .map((pair) => [pair[0], pair[1] as Role]),
          ),
        },
      });
      setAnalysis(result);
    } catch (err) {
      setAnalysis(null);
      setError(err instanceof Error ? err.message : "分析失败");
    } finally {
      setBusy(false);
    }
  }

  async function copyReport() {
    if (!analysis) return;
    await navigator.clipboard.writeText(analysis.report);
    setCopied(true);
  }

  const chartData = useMemo(() => {
    if (!analysis) return [];
    const bins = new Map<number, Record<string, number>>();
    for (const series of analysis.chart) {
      for (const point of series.points) {
        const key = Math.round(point.f * 1000) / 1000;
        const row = bins.get(key) ?? { f: key };
        row[series.name] = point.y;
        bins.set(key, row);
      }
    }
    return [...bins.values()].sort((a, b) => a.f - b.f);
  }, [analysis]);

  return (
    <div className="min-h-screen bg-bg text-fg">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-full border border-primary/40 bg-surface text-primary">
              <Compass className="size-5" strokeWidth={1.75} />
            </span>
            <div>
              <p className="font-serif text-xl leading-tight text-fg">MetaCompass</p>
              <p className="text-sm text-muted">太赫兹超表面仿真助手</p>
            </div>
          </div>
          <p className="hidden max-w-sm text-right text-sm text-muted sm:block">读入一次扫描，判断这个自由度是在搬峰，还是在打开共振。</p>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <section className="flex flex-col gap-4">
          <div
            className={
              "rounded-xl border border-dashed bg-surface px-4 py-6 text-center transition-colors " +
              (dragOver ? "border-primary bg-surface-2" : "border-border")
            }
            onDragOver={(event) => {
              event.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragOver(false);
              if (event.dataTransfer.files) addFiles(event.dataTransfer.files);
            }}
          >
            <FileUp className="mx-auto size-6 text-primary" strokeWidth={1.75} />
            <p className="mt-3 text-sm text-fg">把一次扫描的 .mat 或 CSV/TXT 拖到这里</p>
            <p className="mt-1 text-sm text-muted">文件只在浏览器里解析，不会上传。</p>
            <button
              type="button"
              className="mt-4 inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-fg"
              onClick={() => inputRef.current?.click()}
            >
              选择 .mat / CSV / TXT
            </button>
            <input
              ref={inputRef}
              type="file"
              accept=".mat,.csv,.txt,.dat,application/octet-stream,text/csv,text/plain"
              multiple
              className="sr-only"
              onChange={(event) => {
                if (event.target.files) addFiles(event.target.files);
                event.target.value = "";
              }}
            />
          </div>

          <div className="grid grid-cols-1 gap-2">
            <button
              type="button"
              disabled={busy}
              className="min-h-11 rounded-lg border border-border bg-surface px-3 text-left text-sm text-fg disabled:opacity-60"
              onClick={() => void loadSample(P_SAMPLE, "delta")}
            >
              示例：只扫周期 P，δ 固定为 40 μm
            </button>
            <button
              type="button"
              disabled={busy}
              className="min-h-11 rounded-lg border border-border bg-surface px-3 text-left text-sm text-fg disabled:opacity-60"
              onClick={() => void loadSample(D_SAMPLE, "P")}
            >
              示例：只扫 δ，周期固定为 400 μm
            </button>
          </div>

          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium text-fg">已放入 {drafts.length} 个文件</h2>
              {drafts.length > 0 && (
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center gap-1 text-sm text-muted"
                  onClick={() => {
                    setDrafts([]);
                    setAnalysis(null);
                    setError("");
                  }}
                >
                  <RotateCcw className="size-3.5" />
                  清空
                </button>
              )}
            </div>
            {drafts.length === 0 ? (
              <p className="mt-3 text-sm text-muted">文件名请带参数，例如 P(400)_delta(0).txt。括号里的数字会被当成扫描点。</p>
            ) : (
              <ul className="mt-3 max-h-48 space-y-2 overflow-auto">
                {drafts.map((file) => (
                  <li key={file.name} className="text-sm">
                    <p className="truncate text-fg">{file.name}</p>
                    <p className="text-muted">
                      {Object.keys(file.params).length
                        ? Object.entries(file.params)
                            .map(([key, value]) => `${key}=${formatNum(value)}`)
                            .join("  ")
                        : "文件名里没有识别到参数"}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <form
            className="grid gap-3 rounded-xl border border-border bg-surface p-4"
            onSubmit={(event) => {
              event.preventDefault();
              run();
            }}
          >
            <label className="grid gap-1 text-sm">
              <span className="text-muted">科学问题</span>
              <select
                value={target}
                onChange={(event) => setTarget(event.target.value as Target)}
                className="min-h-11 rounded-lg border border-border bg-bg px-3 text-fg"
              >
                <option value="open">谁在打开共振</option>
                <option value="shift">谁在移动峰位</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-muted">谱类型</span>
              <select
                value={kind}
                onChange={(event) => setKind(event.target.value as SpectrumKind)}
                className="min-h-11 rounded-lg border border-border bg-bg px-3 text-fg"
              >
                <option value="auto">自动：有 A 用 A，否则用 T</option>
                <option value="A">吸收率 A</option>
                <option value="T">透射率 T</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-muted">本次扫描量</span>
              <select
                value={sweptKey}
                onChange={(event) => setSweptKey(event.target.value)}
                className="min-h-11 rounded-lg border border-border bg-bg px-3 text-fg"
              >
                <option value="">自动选择变化的参数</option>
                {sweepKeys.map((key) => (
                  <option key={key} value={key}>
                    {key}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-muted">还可能扫的量</span>
              <input
                value={candidates}
                onChange={(event) => setCandidates(event.target.value)}
                className="min-h-11 rounded-lg border border-border bg-bg px-3 text-fg"
                placeholder="delta, gap, theta"
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-muted">目标峰数 N*</span>
              <input
                inputMode="numeric"
                value={targetN}
                onChange={(event) => setTargetN(event.target.value)}
                className="min-h-11 rounded-lg border border-border bg-bg px-3 text-fg"
                placeholder="2"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="grid gap-1 text-sm">
                <span className="text-muted">频率下限 THz</span>
                <input
                  inputMode="decimal"
                  value={fMin}
                  onChange={(event) => setFMin(event.target.value)}
                  className="min-h-11 rounded-lg border border-border bg-bg px-3 text-fg"
                  placeholder="不限"
                />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="text-muted">频率上限 THz</span>
                <input
                  inputMode="decimal"
                  value={fMax}
                  onChange={(event) => setFMax(event.target.value)}
                  className="min-h-11 rounded-lg border border-border bg-bg px-3 text-fg"
                  placeholder="不限"
                />
              </label>
            </div>
            <details className="rounded-lg border border-border bg-bg p-3 text-sm">
              <summary className="cursor-pointer text-muted">高级设置（默认值为论文验证值）</summary>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {(
                  [
                    ["tauF", "τF（THz，默认 0.012）"],
                    ["tauD", "τD（默认 0.06）"],
                    ["pMin", "pmin（默认 0.08）"],
                    ["trackingWindow", "追踪窗口 ±（THz，默认 0.3）"],
                    ["smoothWidth", "平滑宽度（THz，默认 0.02）"],
                    ["sgOrder", "平滑多项式阶数（默认 2）"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="grid gap-1">
                    <span className="text-muted">{label}</span>
                    <input
                      inputMode="decimal"
                      value={adv[key]}
                      onChange={(event) => setAdv({ ...adv, [key]: event.target.value })}
                      className="min-h-11 rounded-lg border border-border bg-surface px-3 text-fg"
                    />
                  </label>
                ))}
              </div>
              <label className="mt-3 flex items-center gap-2">
                <input type="checkbox" checked={useSmoothedLevels} onChange={(event) => setUseSmoothedLevels(event.target.checked)} />
                <span>从平滑后的谱读取共振深度/高度（默认关闭）</span>
              </label>
              <label className="mt-3 grid gap-1">
                <span className="text-muted">频率类参数的单位</span>
                <select
                  value={normalizeBy}
                  onChange={(event) => setNormalizeBy(event.target.value as Settings["normalizeBy"])}
                  className="min-h-11 rounded-lg border border-border bg-surface px-3 text-fg"
                >
                  <option value="none">绝对单位 THz</option>
                  <option value="bandwidth">相对扫描带宽的比例</option>
                  <option value="center_freq">相对中心频率的比例</option>
                </select>
              </label>
              <label className="mt-3 grid gap-1">
                <span className="text-muted">候选量排序</span>
                <select
                  value={recommend}
                  onChange={(event) => setRecommend(event.target.value as Settings["recommend"])}
                  className="min-h-11 rounded-lg border border-border bg-surface px-3 text-fg"
                >
                  <option value="label-free">不看参数名，只看已测角色（默认）</option>
                  <option value="legacy">按参数名关键词（旧版兼容）</option>
                </select>
              </label>
              <label className="mt-3 grid gap-1">
                <span className="text-muted">已测过的其它参数及角色（不看参数名模式用）</span>
                <input
                  value={exploredText}
                  onChange={(event) => setExploredText(event.target.value)}
                  className="min-h-11 rounded-lg border border-border bg-surface px-3 text-fg"
                  placeholder="g=shift, l=shift"
                />
              </label>
            </details>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-fg disabled:opacity-60"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Compass className="size-4" />}
              给出判断
            </button>
            {error && <p className="text-sm text-danger">{error}</p>}
          </form>
        </section>

        <section className="min-w-0">
          {!analysis && !busy && (
            <div className="flex min-h-80 flex-col justify-center rounded-xl border border-border bg-surface px-6 py-10">
              <p className="font-serif text-2xl text-fg">一次扫描，一个判断</p>
              <p className="mt-3 max-w-xl text-sm text-muted">
                放入同一条扫描的几条谱。助手比较共振峰位跨度和谷深跨度：峰在走、谷深几乎不变，就是搬峰；峰不动、谷在变深，就是打开模式。然后它会指出下一个该打开的自由度。
              </p>
            </div>
          )}

          {busy && !analysis && (
            <div className="flex min-h-80 items-center justify-center rounded-xl border border-border bg-surface text-sm text-muted">
              <Loader2 className="mr-2 size-4 animate-spin" />
              正在读取谱线
            </div>
          )}

          {analysis && (
            <div className="flex flex-col gap-4">
              <div className="rounded-xl border border-border bg-surface p-5">
                <span className={`inline-flex rounded-full px-3 py-1 text-sm ${roleTone(analysis.overall)}`}>
                  {overallBadge(analysis)}
                </span>
                <h2 className="mt-3 font-serif text-2xl leading-snug text-fg">{displayHeadline(analysis)}</h2>
                <p className="mt-2 text-sm text-muted">
                  扫描 {analysis.sweptKey}
                  {analysis.fixed.length > 0 && `，固定 ${analysis.fixed.map((item) => `${item.key}=${formatNum(item.value)}`).join("，")}`}
                  {analysis.nextKeys.length > 0 && `。下一步优先看 ${analysis.nextKeys.slice(0, 3).join("、")}`}。
                </p>
              </div>

              <div className="rounded-xl border border-border bg-surface p-4">
                <div className="h-72 w-full min-w-0 sm:h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 3" />
                      <XAxis
                        dataKey="f"
                        type="number"
                        domain={["dataMin", "dataMax"]}
                        tick={{ fill: "var(--color-muted)", fontSize: 12 }}
                        stroke="var(--color-border)"
                        tickFormatter={(value: number) => value.toFixed(2)}
                        label={{ value: "THz", position: "insideBottomRight", offset: -4, fill: "var(--color-muted)", fontSize: 12 }}
                      />
                      <YAxis
                        tick={{ fill: "var(--color-muted)", fontSize: 12 }}
                        stroke="var(--color-border)"
                        width={42}
                        domain={["auto", "auto"]}
                        label={{ value: analysis.kind, angle: -90, position: "insideLeft", fill: "var(--color-muted)", fontSize: 12 }}
                      />
                      <Tooltip
                        contentStyle={{ background: "var(--color-surface-2)", border: "1px solid var(--color-border)", borderRadius: 8 }}
                        labelStyle={{ color: "var(--color-fg)" }}
                        labelFormatter={(value) => `${Number(value).toFixed(3)} THz`}
                      />
                      <Legend wrapperStyle={{ fontSize: 12, color: "var(--color-muted)" }} />
                      {analysis.chart.map((series) => (
                        <Line key={series.name} type="monotone" dataKey={series.name} stroke={series.color} dot={false} strokeWidth={1.6} connectNulls />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-border bg-surface">
                <table className="w-full min-w-[28rem] text-left text-sm">
                  <thead className="text-muted">
                    <tr className="border-b border-border">
                      <th className="px-4 py-3 font-medium">{analysis.sweptKey}</th>
                      {analysis.modes.map((mode, index) => (
                        <th key={mode.label} className="px-4 py-3 font-medium" colSpan={2}>
                          {mode.label}
                          <span className="ml-2 font-normal">{modeTag(analysis, index)}</span>
                        </th>
                      ))}
                    </tr>
                    <tr className="border-b border-border">
                      <th className="px-4 py-2 font-normal" />
                      {analysis.modes.flatMap((mode) => [
                        <th key={`${mode.label}-f`} className="px-4 py-2 font-normal">
                          峰位 THz
                        </th>,
                        <th key={`${mode.label}-d`} className="px-4 py-2 font-normal">
                          深度
                        </th>,
                      ])}
                    </tr>
                  </thead>
                  <tbody>
                    {analysis.rows.map((row) => (
                      <tr key={row.file} className="border-b border-border last:border-0">
                        <td className="px-4 py-3 text-fg">{formatNum(row.value)}</td>
                        {row.cells.flatMap((cell, index) => [
                          <td key={`${row.file}-f-${index}`} className="px-4 py-3 tabular-nums text-fg">
                            {cell.freq == null ? "—" : cell.freq.toFixed(3)}
                          </td>,
                          <td key={`${row.file}-d-${index}`} className="px-4 py-3 tabular-nums text-fg">
                            {cell.depth == null ? "—" : cell.depth.toFixed(3)}
                          </td>,
                        ])}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="rounded-xl border border-border bg-surface p-4">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h3 className="text-sm font-medium text-fg">助手原文</h3>
                  <button
                    type="button"
                    onClick={() => void copyReport()}
                    className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border px-3 text-sm text-fg"
                  >
                    <Copy className="size-3.5" />
                    {copied ? "已复制" : "复制"}
                  </button>
                </div>
                <pre className="max-h-96 overflow-auto whitespace-pre-wrap text-sm leading-relaxed text-muted">{analysis.report}</pre>
              </div>

              {analysis.files.some((file) => file.error) && (
                <ul className="rounded-xl border border-border bg-surface p-4 text-sm text-danger">
                  {analysis.files
                    .filter((file) => file.error)
                    .map((file) => (
                      <li key={file.name}>
                        {file.name}：{file.error}
                      </li>
                    ))}
                </ul>
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
