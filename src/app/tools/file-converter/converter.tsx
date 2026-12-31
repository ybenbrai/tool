"use client";
import { useState } from "react";
import { Check, Download, FileText, Loader2, Trash2 } from "lucide-react";
import { DropZone } from "@/components/drop-zone";
import { Alert, Button, Choice } from "@/components/ui";
import { convert, imagesToPdf, kindOf, LABEL, TARGETS, type Kind, type Output, type Target } from "@/lib/convert";
import { readableSize, save, zip } from "@/lib/files";

type Row = { id: number; file: File; kind: Kind; to: Target; state: "new" | "busy" | "done" | "failed"; progress: number; out: Output[]; error?: string };
let nextId = 1;

export function Converter() {
  const [rows, setRows] = useState<Row[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [together, setTogether] = useState(false);
  const change = (id: number, part: Partial<Row>) => setRows((list) => list.map((r) => (r.id === id ? { ...r, ...part } : r)));
  const busy = rows.some((r) => r.state === "busy");
  const outputs = rows.flatMap((r) => r.out);
  const photos = rows.filter((r) => r.kind === "image" && r.to === "pdf");
  const todo = rows.filter((r) => r.state === "new" || r.state === "failed");

  function add(files: File[]) {
    const fresh: Row[] = [];
    const refused: string[] = [];
    for (const file of files) {
      const kind = kindOf(file);
      if (kind) fresh.push({ id: nextId++, file, kind, to: TARGETS[kind][0], state: "new", progress: 0, out: [] });
      else refused.push(file.name);
    }
    setRows((list) => [...list, ...fresh]);
    setProblem(refused.length ? `${refused.join(", ")}: we cannot read this kind of file.${refused.some((n) => /\.doc$/i.test(n)) ? " Save it as .docx first." : ""}` : null);
  }

  async function start() {
    const joined = together && photos.length > 1 ? photos.map((p) => p.id) : [];
    if (joined.length) {
      const [first, ...others] = joined;
      change(first, { state: "busy" });
      try {
        const blob = await imagesToPdf(photos.map((p) => p.file));
        change(first, { state: "done", out: [{ name: "photos.pdf", blob }] });
        others.forEach((id) => change(id, { state: "done", out: [] }));
      } catch (e) {
        change(first, { state: "failed", error: (e as Error).message });
      }
    }
    for (const row of todo) {
      if (joined.includes(row.id)) continue;
      change(row.id, { state: "busy", progress: 0, error: undefined });
      try {
        const out = await convert(row.file, row.to, (progress) => change(row.id, { progress }));
        change(row.id, { state: "done", out });
      } catch (e) {
        change(row.id, { state: "failed", error: (e as Error).message });
      }
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <DropZone compact={rows.length > 0} accept="image/*,.heic,.pdf,.docx,.md,.markdown,.txt,.csv,.html,.htm" onFiles={add} title={rows.length ? "Add files" : "Choose or drop files"} hint="JPG, PNG, WebP, PDF, Word (.docx), Markdown, text or web page" />
      {problem ? <Alert>{problem}</Alert> : null}
      <ul className="flex flex-col gap-3">
        {rows.map((r) => (
          <li key={r.id} className="rise rounded-2xl border bg-card p-4" aria-label={r.file.name}>
            <div className="flex items-center gap-3">
              <FileText className="size-6 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0 flex-1"><p className="truncate font-medium">{r.file.name}</p><p className="text-sm text-muted-foreground">{readableSize(r.file.size)}</p></div>
              <Button look="quiet" size="icon" aria-label={`Remove ${r.file.name}`} disabled={r.state === "busy"} onClick={() => setRows((list) => list.filter((x) => x.id !== r.id))}><Trash2 /></Button>
            </div>
            {r.state !== "busy" ? <Choice label="Turn it into" className="mt-3" value={r.to} options={TARGETS[r.kind].map((t) => ({ value: t, label: LABEL[t] }))} onChange={(to) => change(r.id, { to, state: "new", out: [], error: undefined })} /> : null}
            <div role="status">
              {r.state === "busy" ? <p className="mt-3 flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" aria-hidden="true" />Converting… {r.progress ? `${Math.round(r.progress * 100)}%` : ""}</p> : null}
              {r.state === "done" && r.out.length ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Check className="size-5 text-green-700 dark:text-green-400" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-sm">{r.out.length === 1 ? `${r.out[0].name} · ${readableSize(r.out[0].blob.size)}` : `${r.out.length} pages`}</span>
                  <Button look="main" onClick={async () => (r.out.length === 1 ? save(r.out[0].blob, r.out[0].name) : save(await zip(r.out), `${r.file.name}.zip`))}><Download />Download</Button>
                </div>
              ) : null}
              {r.state === "done" && !r.out.length ? <p className="mt-3 text-sm text-muted-foreground">Joined in photos.pdf</p> : null}
            </div>
            {r.error ? <div className="mt-3"><Alert>{r.error}</Alert></div> : null}
          </li>
        ))}
      </ul>
      {photos.length > 1 && todo.length ? <label className="flex min-h-11 items-center gap-3 text-sm font-medium"><input type="checkbox" className="size-5 accent-primary" checked={together} onChange={(e) => setTogether(e.target.checked)} />Put the {photos.length} photos together in one PDF</label> : null}
      {rows.length ? (
        <div className="flex flex-wrap gap-2">
          {todo.length ? <Button look="main" size="big" disabled={busy} onClick={start}>{busy ? <Loader2 className="animate-spin" /> : null}Convert</Button> : null}
          {outputs.length > 1 && rows.length > 1 ? <Button size="big" disabled={busy} onClick={async () => save(await zip(outputs), "converted.zip")}><Download />All files (ZIP)</Button> : null}
        </div>
      ) : null}
    </div>
  );
}
