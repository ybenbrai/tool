"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Brush, Check, Copy, Download, Eraser, ImagePlus, Loader2, RotateCcw, SplitSquareHorizontal, Trash2, TriangleAlert, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import { DropZone } from "@/components/drop-zone";
import { Alert, Button, Choice, Panel, Switch } from "@/components/ui";
import { askMask, compose, copyOf, cutOut, exportPicture, isEmpty, layoutOf, openPhoto, paint, type Background, type Frame, type Look, type Quality, type Stroke } from "@/lib/cutout/studio";
import { baseName, save, zip } from "@/lib/files";
import { cn } from "@/lib/utils";

type Item = { id: number; file: File; url: string; status: "waiting" | "working" | "ready" | "failed"; mask?: ImageBitmap; quality?: Quality; strokes: Stroke[]; error?: string };
type Desk = { id: number; mask: ImageBitmap; photo: HTMLCanvasElement; base: HTMLCanvasElement; cut: HTMLCanvasElement };

const COLOURS = ["#ffffff", "#f3f4f6", "#111827", "#c8281e", "#f59e0b", "#16a34a", "#2563eb", "#f9a8d4"];
const GRADIENTS: [string, string][] = [["#fdf2f8", "#c7d2fe"], ["#fef3c7", "#fca5a5"], ["#cffafe", "#6ee7b7"], ["#334155", "#0f172a"]];
const SCREEN = 1600;
let nextId = 1;

export function Remover() {
  const [items, setItems] = useState<Item[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [look, setLook] = useState<Look>({ background: { kind: "none" }, shadow: false, frame: "full" });
  const [type, setType] = useState<"png" | "jpg" | "webp">("png");
  const [tool, setTool] = useState<"compare" | "erase" | "restore" | null>("compare");
  const [split, setSplit] = useState(50);
  const [brush, setBrush] = useState(36);
  const [zoom, setZoom] = useState(1);
  const [desk, setDesk] = useState<Desk | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState<"one" | "all" | "copy" | "copied" | null>(null);
  const screen = useRef<HTMLCanvasElement>(null);
  const before = useRef<HTMLCanvasElement>(null);
  const all = useRef(items);
  all.current = items;
  const busy = useRef(false);
  const stop = useRef<{ id: number; controller: AbortController } | null>(null);
  const drawing = useRef<{ stroke: Stroke; pointer: number } | null>(null);
  const deskNow = useRef<Desk | null>(null);
  deskNow.current = desk;

  const active = items.find((i) => i.id === activeId) ?? null;
  const brushing = tool === "erase" || tool === "restore";
  const change = useCallback((id: number, part: Partial<Item>) => setItems((list) => list.map((i) => (i.id === id ? { ...i, ...part } : i))), []);

  function add(files: File[]) {
    const fresh = files.map<Item>((file) => ({ id: nextId++, file, url: URL.createObjectURL(file), status: "waiting", strokes: [] }));
    setItems((list) => [...list, ...fresh]);
    setActiveId(fresh[0].id);
    setNotice(null);
  }

  async function addSample(name: string) {
    const res = await fetch(`/samples/${name}.jpg`);
    add([new File([await res.blob()], `${name}.jpg`, { type: "image/jpeg" })]);
  }

  // One photo at a time: first a quick cut-out for each, then a finer one that quietly takes its place
  useEffect(() => {
    if (busy.current) return;
    const order = [...items].sort((a, b) => Number(b.id === activeId) - Number(a.id === activeId));
    const item = order.find((i) => i.status === "waiting") ?? order.find((i) => i.status === "ready" && i.quality === "fast");
    if (!item) return;
    const quality: Quality = item.status === "waiting" ? "fast" : "fine";
    busy.current = true;
    const controller = new AbortController();
    stop.current = { id: item.id, controller };
    if (quality === "fast") change(item.id, { status: "working" });
    (async () => {
      try {
        const known = deskNow.current?.id === item.id ? deskNow.current.photo : null;
        const mask = await askMask(known ?? (await openPhoto(item.file)), quality, controller.signal);
        if (quality === "fast" && isEmpty(mask)) throw new Error("We could not find a clear subject in this photo.");
        change(item.id, { status: "ready", mask, quality });
      } catch (e) {
        // the quick version is already there: keep it
        if (quality === "fine") change(item.id, { quality: "fine" });
        else if (!controller.signal.aborted) change(item.id, { status: "failed", error: (e as Error).message });
      } finally {
        busy.current = false;
        setItems((list) => [...list]);
      }
    })();
  }, [items, activeId, change]);

  useEffect(() => () => stop.current?.controller.abort(), []);

  // Full-size cut-out of the photo on the desk
  const { id: itemId, file, mask } = active ?? {};
  useEffect(() => {
    if (!itemId || !file || !mask) return;
    let wanted = true;
    (async () => {
      const old = deskNow.current;
      const photo = old?.id === itemId ? old.photo : await openPhoto(file);
      await new Promise((r) => setTimeout(r)); // let the screen breathe first
      if (!wanted) return;
      const base = cutOut(photo, mask);
      const cut = copyOf(base);
      for (const s of all.current.find((i) => i.id === itemId)?.strokes ?? []) paint(cut, photo, s);
      setDesk({ id: itemId, mask, photo, base, cut });
    })().catch((e) => setNotice((e as Error).message));
    return () => {
      wanted = false;
    };
  }, [itemId, file, mask]);

  const shown = desk && desk.id === activeId ? desk : null;

  const draw = useCallback(() => {
    if (!shown || !screen.current) return;
    if (brushing) {
      // what was removed stays faintly visible, so that it can be brought back
      compose(shown.cut, shown.photo, { background: { kind: "none" }, shadow: false, frame: "full" }, screen.current, SCREEN);
      const ctx = screen.current.getContext("2d")!;
      ctx.save();
      ctx.globalCompositeOperation = "destination-over";
      ctx.globalAlpha = 0.22;
      ctx.drawImage(shown.photo, 0, 0, screen.current.width, screen.current.height);
      ctx.restore();
    } else compose(shown.cut, shown.photo, look, screen.current, SCREEN);
  }, [shown, look, brushing]);
  useEffect(draw, [draw, active?.strokes]);

  useEffect(() => {
    if (!shown || !before.current || tool !== "compare") return;
    const l = layoutOf(shown.cut, look.frame);
    const scale = Math.min(1, SCREEN / Math.max(l.w, l.h));
    const canvas = before.current;
    canvas.width = Math.round(l.w * scale);
    canvas.height = Math.round(l.h * scale);
    canvas.getContext("2d")!.drawImage(shown.photo, l.dx * scale, l.dy * scale, shown.photo.width * scale, shown.photo.height * scale);
  }, [shown, look.frame, tool, active?.strokes]);

  const place = (e: React.PointerEvent): [number, number] => {
    const box = screen.current!.getBoundingClientRect();
    return [((e.clientX - box.left) / box.width) * shown!.photo.width, ((e.clientY - box.top) / box.height) * shown!.photo.height];
  };
  function begin(e: React.PointerEvent) {
    if (!brushing || !shown || !active || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const size = (brush / screen.current!.getBoundingClientRect().width) * shown.photo.width;
    const stroke: Stroke = { restore: tool === "restore", size, points: [place(e)] };
    drawing.current = { stroke, pointer: e.pointerId };
    paint(shown.cut, shown.photo, stroke);
    draw();
  }
  function move(e: React.PointerEvent) {
    const now = drawing.current;
    if (!now || now.pointer !== e.pointerId || !shown) return;
    const from = now.stroke.points.length;
    now.stroke.points.push(place(e));
    paint(shown.cut, shown.photo, now.stroke, from);
    draw();
  }
  function end() {
    const now = drawing.current;
    if (!now || !active) return;
    drawing.current = null;
    change(active.id, { strokes: [...active.strokes, now.stroke] });
  }
  const setStrokes = useCallback((strokes: Stroke[]) => {
    if (!shown) return;
    const ctx = shown.cut.getContext("2d")!;
    ctx.clearRect(0, 0, shown.cut.width, shown.cut.height);
    ctx.drawImage(shown.base, 0, 0);
    for (const s of strokes) paint(shown.cut, shown.photo, s);
    change(shown.id, { strokes });
  }, [shown, change]);
  const undo = useCallback(() => active?.strokes.length && setStrokes(active.strokes.slice(0, -1)), [active, setStrokes]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [undo]);

  const nameFor = (item: Item) => `${baseName(item.file.name)}-no-background.${type}`;
  async function run(kind: "one" | "all" | "copy", work: () => Promise<void>) {
    setSaving(kind);
    setNotice(null);
    let after: "copied" | null = null;
    try {
      await work();
      if (kind === "copy") after = "copied";
    } catch (e) {
      setNotice((e as Error).message);
    }
    setSaving(after);
    if (after) setTimeout(() => setSaving((s) => (s === "copied" ? null : s)), 1800);
  }
  const saveOne = () => run("one", async () => save(await exportPicture(shown!.cut, shown!.photo, look, type), nameFor(active!)));
  const copy = () => run("copy", async () => {
    if (!navigator.clipboard || !window.ClipboardItem) throw new Error("This browser cannot copy pictures. Save it instead.");
    // Safari wants the promise itself, not its result
    await navigator.clipboard.write([new ClipboardItem({ "image/png": exportPicture(shown!.cut, shown!.photo, look, "png") })]);
  });
  const saveAll = () => run("all", async () => {
    const files = [];
    for (const item of items.filter((i) => i.mask)) {
      const photo = item.id === shown?.id ? shown.photo : await openPhoto(item.file);
      const cut = item.id === shown?.id ? shown.cut : cutOut(photo, item.mask!);
      if (item.id !== shown?.id) for (const s of item.strokes) paint(cut, photo, s);
      files.push({ name: nameFor(item), blob: await exportPicture(cut, photo, look, type) });
    }
    save(await zip(files), "no-background.zip");
  });

  function remove(id: number) {
    if (stop.current?.id === id) stop.current.controller.abort();
    const gone = items.find((i) => i.id === id);
    if (gone) URL.revokeObjectURL(gone.url);
    const rest = items.filter((i) => i.id !== id);
    setItems(rest);
    if (id === activeId) setActiveId(rest[0]?.id ?? null);
  }

  const setBackground = (background: Background) => setLook((l) => ({ ...l, background }));
  const isColor = (c: string) => look.background.kind === "color" && look.background.color === c;
  const swatch = "size-11 rounded-xl border outline-none transition hover:scale-105 focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:ring-3 aria-pressed:ring-primary aria-pressed:ring-offset-2 aria-pressed:ring-offset-card";

  if (!items.length)
    return (
      <div className="flex flex-col gap-5">
        <DropZone accept="image/*" onFiles={add} title="Choose or drop photos" hint="You can also paste one. The full photo stays on your device: only a small copy goes to our own server to find the outline, and it is not kept." />
        {notice ? <Alert>{notice}</Alert> : null}
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-muted-foreground">No photo at hand? Try one:</span>
          {["dog", "bike", "chair"].map((name) => (
            <button key={name} type="button" onClick={() => addSample(name).catch(() => setNotice("The example could not be loaded."))} className="overflow-hidden rounded-xl border outline-none transition hover:scale-105 focus-visible:ring-3 focus-visible:ring-ring/50" aria-label={`Try with a ${name}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/samples/${name}.jpg`} alt="" className="size-20 object-cover" />
            </button>
          ))}
        </div>
      </div>
    );

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Choice label="What to do with the picture" value={tool ?? "none"} onChange={(v) => setTool(v === "none" ? null : v)} className="flex-1 sm:flex-none"
            options={[{ value: "compare", label: <><SplitSquareHorizontal />Compare</> }, { value: "none", label: <><Check />Result</> }, { value: "erase", label: <><Eraser />Erase</> }, { value: "restore", label: <><Brush />Restore</> }]} />
          <div className="ms-auto flex">
            <Button look="quiet" size="icon" aria-label="Smaller" disabled={zoom === 1} onClick={() => setZoom((z) => Math.max(1, z / 1.5))}><ZoomOut /></Button>
            <Button look="quiet" size="icon" aria-label="Bigger" disabled={zoom > 5} onClick={() => setZoom((z) => z * 1.5)}><ZoomIn /></Button>
          </div>
        </div>
        {brushing ? (
          <div className="rise flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border bg-card px-4 py-1">
            <label className="flex min-h-11 flex-1 items-center gap-3 text-sm font-medium">Brush <input type="range" min={6} max={120} value={brush} onChange={(e) => setBrush(+e.target.value)} className="min-w-24 flex-1" /></label>
            <Button look="quiet" onClick={undo} disabled={!active?.strokes.length}><Undo2 />Undo</Button>
            <Button look="quiet" onClick={() => setStrokes([])} disabled={!active?.strokes.length}><RotateCcw />Start over</Button>
          </div>
        ) : null}

        <div className="relative flex min-h-72 items-center justify-center overflow-auto rounded-2xl border bg-muted" style={{ maxHeight: "72vh" }}>
          {shown && active?.status === "ready" ? (
            <div className="checker relative m-auto shrink-0" style={zoom > 1 ? { width: `${zoom * 100}%` } : undefined}>
              <canvas ref={screen} data-testid="result" aria-label="Your picture without its background" role="img"
                onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
                className={cn("block", zoom > 1 ? "w-full" : "max-h-[72vh] max-w-full", brushing && "touch-none")}
                style={brushing ? { cursor: `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${brush + 2}' height='${brush + 2}'><circle cx='${brush / 2 + 1}' cy='${brush / 2 + 1}' r='${brush / 2}' fill='none' stroke='black' stroke-width='1.5'/><circle cx='${brush / 2 + 1}' cy='${brush / 2 + 1}' r='${brush / 2 - 1.5}' fill='none' stroke='white'/></svg>`)}") ${brush / 2 + 1} ${brush / 2 + 1}, crosshair` } : undefined} />
              {tool === "compare" ? (
                <>
                  <canvas ref={before} aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} />
                  <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_6px_rgb(0_0_0/0.5)]" style={{ left: `${split}%` }}>
                    <span className="absolute top-1/2 left-1/2 flex size-10 -translate-1/2 items-center justify-center rounded-full bg-white text-black shadow-lg"><SplitSquareHorizontal className="size-5" /></span>
                  </div>
                  <input type="range" aria-label="Compare before and after" min={0} max={100} step={0.5} value={split} onChange={(e) => setSplit(+e.target.value)} className="absolute inset-0 size-full cursor-ew-resize opacity-0" />
                </>
              ) : null}
            </div>
          ) : active?.status === "failed" ? (
            <div className="flex flex-col items-center gap-3 p-6 text-center"><TriangleAlert className="size-10 text-primary" aria-hidden="true" /><p role="alert" className="text-pretty">{active.error}</p><Button onClick={() => change(active.id, { status: "waiting", error: undefined })}><RotateCcw />Try again</Button></div>
          ) : (
            <div className="relative w-full" role="status">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <div className="sweep relative overflow-hidden"><img src={active?.url} alt="" className="mx-auto max-h-[72vh] object-contain opacity-60" /></div>
              <span className="absolute inset-x-0 bottom-6 mx-auto flex w-fit items-center gap-2 rounded-full bg-black/75 px-4 py-2 text-sm font-medium text-white"><Loader2 className="size-4 animate-spin" aria-hidden="true" />Removing the background…</span>
            </div>
          )}
        </div>
        <p className="flex min-h-5 items-center gap-2 text-sm text-muted-foreground" role="status">
          {shown && active?.quality === "fast" ? <><Loader2 className="size-3.5 animate-spin" aria-hidden="true" />Sharpening fine details. You can already use it.</> : shown && active?.status === "ready" ? <><Check className="size-4" aria-hidden="true" />Finished · {shown.photo.width} × {shown.photo.height} pixels</> : null}
        </p>

        <ul className="flex flex-wrap gap-2" aria-label="Your photos">
          {items.map((i) => (
            <li key={i.id} className="group relative">
              <button type="button" aria-label={i.file.name} aria-pressed={i.id === activeId} onClick={() => setActiveId(i.id)} className="checker relative block size-20 overflow-hidden rounded-xl border-2 border-transparent outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:border-primary">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={i.url} alt="" className="size-full object-cover" />
                {i.status === "ready" ? <span className="absolute end-1 bottom-1 rounded-full bg-green-700 p-0.5 text-white"><Check className="size-3" aria-hidden="true" /></span> : i.status === "failed" ? <span className="absolute end-1 bottom-1 rounded-full bg-primary p-0.5 text-primary-foreground"><TriangleAlert className="size-3" aria-hidden="true" /></span> : <span className="absolute inset-0 flex items-center justify-center bg-black/35 text-white"><Loader2 className="size-5 animate-spin" aria-hidden="true" /></span>}
              </button>
              <button type="button" aria-label={`Remove ${i.file.name}`} onClick={() => remove(i.id)} className="absolute -end-2 -top-2 flex size-7 items-center justify-center rounded-full border bg-card shadow"><Trash2 className="size-3.5" /></button>
            </li>
          ))}
          <li className="min-w-40 flex-1 sm:max-w-60"><DropZone compact accept="image/*" onFiles={add} title="Add photos" /></li>
        </ul>
      </div>

      <div className="flex flex-col gap-4">
        <Panel title="Background">
          <div className="flex flex-wrap gap-2.5">
            <button type="button" aria-label="Transparent" aria-pressed={look.background.kind === "none"} onClick={() => setBackground({ kind: "none" })} className={cn(swatch, "checker")} />
            {COLOURS.map((c) => <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={isColor(c)} onClick={() => setBackground({ kind: "color", color: c })} className={swatch} style={{ background: c }} />)}
            {GRADIENTS.map(([from, to]) => <button key={from} type="button" aria-label={`Colours ${from} to ${to}`} aria-pressed={look.background.kind === "gradient" && look.background.from === from} onClick={() => setBackground({ kind: "gradient", from, to })} className={swatch} style={{ background: `linear-gradient(135deg, ${from}, ${to})` }} />)}
            <label className={cn(swatch, "relative cursor-pointer overflow-hidden")} style={{ background: "conic-gradient(red, yellow, lime, cyan, blue, magenta, red)" }} aria-label="Your own colour">
              <input type="color" aria-label="Your own colour" className="absolute inset-0 size-full opacity-0" onChange={(e) => setBackground({ kind: "color", color: e.target.value })} />
            </label>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button aria-pressed={look.background.kind === "blur"} className="aria-pressed:border-primary aria-pressed:bg-accent" onClick={() => setBackground({ kind: "blur" })}>Blur</Button>
            <label className={cn("flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border bg-card text-sm font-medium hover:bg-accent focus-within:ring-3 focus-within:ring-ring/50", look.background.kind === "image" && "border-primary bg-accent")}>
              <ImagePlus className="size-4.5" aria-hidden="true" />Picture
              <input type="file" accept="image/*" className="sr-only" onChange={async (e) => {
                const chosen = e.target.files?.[0];
                e.target.value = "";
                if (!chosen) return;
                try { setBackground({ kind: "image", image: await createImageBitmap(await openPhoto(chosen)) }); } catch (err) { setNotice((err as Error).message); }
              }} />
            </label>
          </div>
          <div className="mt-2 border-t pt-1"><Switch checked={look.shadow} onChange={(shadow) => setLook((l) => ({ ...l, shadow }))}>Soft shadow</Switch></div>
        </Panel>
        <Panel title="Size">
          <Choice<Frame> label="Size" value={look.frame} onChange={(frame) => setLook((l) => ({ ...l, frame }))}
            options={[{ value: "full", label: "Original" }, { value: "subject", label: "Fit" }, { value: "square", label: "1:1" }, { value: "portrait", label: "4:5" }, { value: "wide", label: "16:9" }]} />
        </Panel>
        <Panel title="Save" className="lg:sticky lg:top-4">
          <Choice label="File type" value={type} onChange={setType} options={[{ value: "png", label: "PNG" }, { value: "jpg", label: "JPG" }, { value: "webp", label: "WebP" }]} />
          <div className="mt-3 flex flex-col gap-2">
            <Button look="main" size="big" disabled={!shown || active?.status !== "ready" || saving === "one"} onClick={saveOne}>{saving === "one" ? <Loader2 className="animate-spin" /> : <Download />}Download</Button>
            <Button disabled={!shown || active?.status !== "ready" || saving === "copy"} onClick={copy}>{saving === "copied" ? <Check /> : <Copy />}{saving === "copied" ? "Copied" : "Copy"}</Button>
            {items.filter((i) => i.mask).length > 1 ? <Button disabled={saving === "all"} onClick={saveAll}>{saving === "all" ? <Loader2 className="animate-spin" /> : <Download />}All {items.filter((i) => i.mask).length} photos (ZIP)</Button> : null}
          </div>
          {notice ? <div className="mt-3"><Alert>{notice}</Alert></div> : null}
        </Panel>
      </div>
    </div>
  );
}
