"use client";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, Check, FileUp, Link as LinkIcon, Loader2, Printer, X } from "lucide-react";
import { Alert, Button, Choice, field, Switch } from "@/components/ui";
import { compare, fromLink, toLink, type Options, type Part } from "@/lib/compare";
import { readText } from "@/lib/convert";
import { cn } from "@/lib/utils";

function Side({ label, value, onChange, onProblem }: { label: string; value: string; onChange: (v: string) => void; onProblem: (p: string | null) => void }) {
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  async function open(file?: File) {
    if (!file) return;
    setBusy(true);
    onProblem(null);
    try { onChange(await readText(file)); } catch (e) { onProblem((e as Error).message); }
    setBusy(false);
  }
  return (
    <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); void open(e.dataTransfer.files[0]); } }}>
      <div className="flex h-11 items-center justify-between">
        <span className="text-sm font-semibold">{label}</span>
        <span className="flex">
          <Button look="quiet" onClick={() => input.current?.click()} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <FileUp />}Open a file</Button>
          <Button look="quiet" size="icon" aria-label={`Empty: ${label}`} disabled={!value} onClick={() => onChange("")}><X /></Button>
        </span>
      </div>
      <input ref={input} type="file" className="hidden" accept=".txt,.md,.json,.csv,.html,.xml,.js,.ts,.py,.css,.log,.docx,.pdf,text/*" onChange={(e) => (void open(e.target.files?.[0]), (e.target.value = ""))} />
      <textarea aria-label={label} dir="auto" spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Type, paste, or drop a file: text, Word or PDF" className={cn(field, "min-h-44 resize-y py-3 text-sm leading-relaxed")} />
    </div>
  );
}

function Text({ parts, side }: { parts?: Part[]; side: "left" | "right" }) {
  if (!parts) return null;
  const Tag = side === "left" ? "del" : "ins";
  return <>{parts.map((p, i) => (p.changed ? <Tag key={i} className={cn("rounded-sm no-underline", side === "left" ? "bg-red-300/80 dark:bg-red-700/70" : "bg-green-300/80 dark:bg-green-700/70")}>{p.text}</Tag> : <span key={i}>{p.text}</span>))}</>;
}

export function Comparator() {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [options, setOptions] = useState<Options>({ ignoreCase: false, ignoreSpaces: false, ignorePunctuation: false, by: "word" });
  const [onlyChanges, setOnlyChanges] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const late = { a: useDeferredValue(a), b: useDeferredValue(b) };
  const result = useMemo(() => compare(late.a, late.b, options), [late.a, late.b, options]);
  const rows = onlyChanges ? result.rows.filter((r) => r.kind !== "same") : result.rows;

  useEffect(() => {
    const code = location.hash.slice(1);
    if (code) void fromLink(code).then((texts) => (texts ? (setA(texts[0]), setB(texts[1])) : setProblem("This link is not complete. Ask for it again.")));
  }, []);

  async function share() {
    const url = `${location.origin}${location.pathname}#${await toLink(a, b)}`;
    if (url.length > 12000) return setProblem("These texts are too long for a link. Print or save as PDF instead.");
    await navigator.clipboard?.writeText(url).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1800)), () => setProblem("The link could not be copied."));
  }

  const ready = a !== "" || b !== "";
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 md:grid-cols-2 print:hidden">
        <Side label="First text" value={a} onChange={setA} onProblem={setProblem} />
        <Side label="Second text" value={b} onChange={setB} onProblem={setProblem} />
      </div>
      {problem ? <Alert>{problem}</Alert> : null}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-2xl border bg-card px-4 py-2 print:hidden">
        <Choice label="Compare by" value={options.by} onChange={(by) => setOptions({ ...options, by })} options={[{ value: "word", label: "Words" }, { value: "letter", label: "Letters" }]} />
        <Switch checked={options.ignoreCase} onChange={(ignoreCase) => setOptions({ ...options, ignoreCase })}>Ignore capitals</Switch>
        <Switch checked={options.ignoreSpaces} onChange={(ignoreSpaces) => setOptions({ ...options, ignoreSpaces })}>Ignore spaces</Switch>
        <Switch checked={options.ignorePunctuation} onChange={(ignorePunctuation) => setOptions({ ...options, ignorePunctuation })}>Ignore punctuation</Switch>
        <Switch checked={onlyChanges} onChange={setOnlyChanges}>Only changes</Switch>
      </div>
      {ready ? (
        <section aria-label="Differences">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <p role="status" className="me-auto flex flex-wrap items-baseline gap-x-4 text-sm"><b className="text-2xl">{result.similarity}% the same</b><span className="font-medium text-green-800 dark:text-green-400">+{result.added} added</span><span className="font-medium text-red-700 dark:text-red-400">−{result.removed} removed</span></p>
            <span className="flex flex-wrap gap-1 print:hidden">
              <Button look="quiet" onClick={() => (setA(b), setB(a))}><ArrowLeftRight />Swap</Button>
              <Button look="quiet" onClick={share}>{copied ? <Check /> : <LinkIcon />}{copied ? "Copied" : "Copy link"}</Button>
              <Button look="quiet" onClick={() => window.print()}><Printer />Print or PDF</Button>
            </span>
          </div>
          {rows.length ? (
            <div className="overflow-hidden rounded-2xl border bg-card font-mono text-[13px] leading-6">
              {rows.map((r, i) => (
                <div key={i} className="grid grid-cols-1 border-b last:border-b-0 md:grid-cols-2">
                  {(["left", "right"] as const).map((side) => {
                    const parts = r[side];
                    const mark = r.kind !== "same" && !!parts;
                    return (
                      <div key={side} className={cn("flex min-w-0 md:first:border-e", mark && (side === "left" ? "bg-red-50 dark:bg-red-950/50" : "bg-green-50 dark:bg-green-950/50"), !parts && "hidden bg-muted/60 md:flex", r.kind === "same" && side === "right" && "hidden md:flex")}>
                        <span className="w-10 shrink-0 pe-2 text-end text-muted-foreground select-none">{side === "left" ? r.leftNo : r.rightNo}</span>
                        <span className="w-4 shrink-0 select-none" aria-hidden="true">{mark ? (side === "left" ? "−" : "+") : ""}</span>
                        <span dir="auto" className="min-w-0 flex-1 pe-3 break-words whitespace-pre-wrap"><Text parts={parts} side={side} /></span>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          ) : <p className="rounded-2xl border bg-card p-6 text-center">No differences.</p>}
        </section>
      ) : null}
    </div>
  );
}
