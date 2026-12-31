"use client";
import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Download, Loader2, RotateCw, Trash2, Undo2 } from "lucide-react";
import { DropZone } from "@/components/drop-zone";
import { Alert, Button } from "@/components/ui";
import { imagesToPdf, kindOf } from "@/lib/convert";
import { drawPage, openPdf } from "@/lib/convert/pdf";
import { baseName, readableSize, save } from "@/lib/files";
import { cn } from "@/lib/utils";

type Page = { id: number; source: number; index: number; turn: number; picture: string; label: string };
let nextId = 1;

export function PdfPages() {
  const [pages, setPages] = useState<Page[]>([]);
  const [past, setPast] = useState<Page[][]>([]);
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const sources = useRef(new Map<number, { bytes: ArrayBuffer; name: string }>());
  const dragged = useRef<number | null>(null);

  const edit = (next: Page[]) => {
    setPast((p) => [...p.slice(-30), pages]);
    setPages(next);
    setDone(null);
  };

  async function add(files: File[]) {
    setProblem(null);
    const problems: string[] = [];
    for (const file of files) {
      setBusy(`Opening ${file.name}…`);
      try {
        const kind = kindOf(file);
        if (kind !== "pdf" && kind !== "image") throw new Error("only PDFs and pictures can be added here.");
        const blob = kind === "image" ? await imagesToPdf([file]) : file;
        const pdf = await openPdf(blob);
        const source = nextId++;
        sources.current.set(source, { bytes: await blob.arrayBuffer(), name: file.name });
        for (let n = 1; n <= pdf.numPages; n++) {
          const canvas = await drawPage(pdf, n, 260);
          const page: Page = { id: nextId++, source, index: n - 1, turn: 0, picture: canvas.toDataURL("image/jpeg", 0.75), label: `${file.name}, page ${n}` };
          setPages((list) => [...list, page]);
        }
        await pdf.destroy();
      } catch (e) {
        problems.push(`${file.name}: ${(e as Error).message}`);
      }
    }
    setBusy(null);
    setPast([]);
    setProblem(problems.join(" ") || null);
  }

  function move(id: number, to: number) {
    const from = pages.findIndex((p) => p.id === id);
    if (from < 0 || to < 0 || to >= pages.length || from === to) return;
    const next = [...pages];
    next.splice(to, 0, ...next.splice(from, 1));
    edit(next);
  }

  async function finish(list: Page[]) {
    setBusy("Making your PDF…");
    setProblem(null);
    try {
      const { degrees, PDFDocument } = await import("pdf-lib");
      const result = await PDFDocument.create();
      const opened = new Map<number, Awaited<ReturnType<typeof PDFDocument.load>>>();
      for (const p of list) {
        if (!opened.has(p.source)) opened.set(p.source, await PDFDocument.load(sources.current.get(p.source)!.bytes, { ignoreEncryption: false }));
        const [copy] = await result.copyPages(opened.get(p.source)!, [p.index]);
        if (p.turn) copy.setRotation(degrees((copy.getRotation().angle + p.turn) % 360));
        result.addPage(copy);
      }
      const blob = new Blob([(await result.save()) as BlobPart], { type: "application/pdf" });
      const names = new Set(list.map((p) => p.source));
      const name = names.size === 1 ? `${baseName(sources.current.get(list[0].source)!.name)}-edited.pdf` : "joined.pdf";
      save(blob, name);
      setDone(`${name}: ${list.length} ${list.length === 1 ? "page" : "pages"}, ${readableSize(blob.size)}`);
    } catch (e) {
      setProblem(/encrypt/i.test((e as Error).message) ? "One of these PDFs is protected against changes." : `The PDF could not be made: ${(e as Error).message}`);
    }
    setBusy(null);
  }

  const some = pages.filter((p) => chosen.has(p.id));
  const target = some.length ? some : pages;
  const ids = new Set(target.map((p) => p.id));

  return (
    <div className="flex flex-col gap-4">
      <DropZone compact={pages.length > 0} accept=".pdf,image/*" onFiles={add} title={pages.length ? "Add PDFs or photos" : "Choose or drop PDFs"} hint="Several at once is fine. Photos become pages too." />
      {busy ? <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" aria-hidden="true" />{busy}</p> : null}
      {problem ? <Alert>{problem}</Alert> : null}
      {pages.length ? (
        <>
          <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-2xl border bg-card/95 p-2 shadow-sm backdrop-blur">
            <span className="px-2 text-sm font-medium">{some.length ? `${some.length} of ${pages.length} chosen` : `${pages.length} ${pages.length === 1 ? "page" : "pages"}`}</span>
            <Button look="quiet" onClick={() => edit(pages.map((p) => (ids.has(p.id) ? { ...p, turn: (p.turn + 90) % 360 } : p)))}><RotateCw />{some.length ? "Turn" : "Turn all"}</Button>
            <Button look="quiet" disabled={!some.length} onClick={() => (edit(pages.filter((p) => !chosen.has(p.id))), setChosen(new Set()))}><Trash2 />Remove</Button>
            <Button look="quiet" disabled={!past.length} onClick={() => (setPages(past[past.length - 1]), setPast(past.slice(0, -1)))}><Undo2 />Undo</Button>
            <Button look="main" className="ms-auto" disabled={!!busy} onClick={() => finish(target)}><Download />{some.length ? "Save chosen pages" : "Save PDF"}</Button>
          </div>
          {done ? <p role="status" className="text-sm font-medium text-green-700 dark:text-green-400">Saved {done}</p> : null}
          <p className="text-sm text-muted-foreground">Tap pages to choose them. Drag, or use the arrows, to move them.</p>
          <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {pages.map((p, i) => (
              <li key={p.id} draggable onDragStart={(e) => ((dragged.current = p.id), (e.dataTransfer.effectAllowed = "move"))} onDragOver={(e) => dragged.current !== null && e.preventDefault()}
                onDrop={(e) => {
                  if (dragged.current === null) return;
                  e.preventDefault();
                  e.stopPropagation();
                  move(dragged.current, i);
                  dragged.current = null;
                }}
                onDragEnd={() => (dragged.current = null)} className={cn("flex flex-col rounded-2xl border-2 bg-card p-2 transition", chosen.has(p.id) ? "border-primary" : "border-transparent shadow-sm")}>
                <button type="button" aria-pressed={chosen.has(p.id)} aria-label={`Page ${i + 1}: ${p.label}`} className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-xl bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  onClick={() => setChosen((s) => { const next = new Set(s); if (!next.delete(p.id)) next.add(p.id); return next; })}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.picture} alt="" draggable={false} className="max-h-full max-w-full object-contain shadow transition" style={{ transform: `rotate(${p.turn}deg)${p.turn % 180 ? " scale(0.75)" : ""}` }} />
                </button>
                <div className="flex items-center justify-between">
                  <Button look="quiet" size="icon" aria-label={`Move page ${i + 1} back`} disabled={i === 0} onClick={() => move(p.id, i - 1)}><ArrowLeft /></Button>
                  <span className="text-sm font-medium tabular-nums">{i + 1}</span>
                  <Button look="quiet" size="icon" aria-label={`Move page ${i + 1} forward`} disabled={i === pages.length - 1} onClick={() => move(p.id, i + 1)}><ArrowRight /></Button>
                </div>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </div>
  );
}
