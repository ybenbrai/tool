"use client";
import { useEffect, useRef, useState } from "react";
import { Download, Loader2, Trash2 } from "lucide-react";
import { DropZone } from "@/components/drop-zone";
import { Alert, Button, Choice, field, Panel } from "@/components/ui";
import { openPhoto, toBlob } from "@/lib/cutout/studio";
import { baseName, readableSize, save, zip } from "@/lib/files";
import { cn } from "@/lib/utils";

type Row = { id: number; file: File; url: string; out?: Blob; size?: string; kept?: boolean; error?: string; made?: string };
let nextId = 1;

async function shrink(file: File, type: "jpg" | "webp", quality: number, longest: number) {
  const photo = await openPhoto(file);
  const scale = Math.min(1, longest / Math.max(photo.width, photo.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(photo.width * scale));
  canvas.height = Math.max(1, Math.round(photo.height * scale));
  const ctx = canvas.getContext("2d")!;
  if (type === "jpg") {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);
  const mime = type === "jpg" ? "image/jpeg" : "image/webp";
  const blob = await toBlob(canvas, mime, quality / 100);
  if (blob.type !== mime) throw new Error("This browser cannot make WebP pictures. Choose JPG.");
  // Already small? Then the original is the better picture.
  const kept = blob.size >= file.size && scale === 1 && file.type === mime;
  return { out: kept ? file : blob, kept, size: `${canvas.width} × ${canvas.height}` };
}

export function Compressor() {
  const [rows, setRows] = useState<Row[]>([]);
  const [type, setType] = useState<"jpg" | "webp">("jpg");
  const [quality, setQuality] = useState(75);
  const [longest, setLongest] = useState(1920);
  const busy = useRef(false);
  const wish = `${type}-${quality}-${longest}`;

  // Changing a setting makes every picture again, one after the other
  useEffect(() => {
    if (busy.current) return;
    const row = rows.find((r) => r.made !== wish);
    if (!row) return;
    busy.current = true;
    const timer = setTimeout(async () => {
      const result: Partial<Row> = await shrink(row.file, type, quality, longest).then((r) => ({ ...r, error: undefined }), (e: Error) => ({ error: e.message, out: undefined }));
      busy.current = false;
      setRows((list) => list.map((r) => (r.id === row.id ? { ...r, ...result, made: wish } : r)));
    }, 120);
    return () => {
      // cancelled before it began; once it runs it finishes by itself
      clearTimeout(timer);
      busy.current = false;
    };
  }, [rows, wish, type, quality, longest]);

  const add = (files: File[]) => setRows((list) => [...list, ...files.map((file) => ({ id: nextId++, file, url: URL.createObjectURL(file) }))]);
  const done = rows.filter((r) => r.out);
  const before = done.reduce((n, r) => n + r.file.size, 0);
  const after = done.reduce((n, r) => n + r.out!.size, 0);
  const nameOf = (r: Row) => (r.kept ? r.file.name : `${baseName(r.file.name)}-small.${type}`);

  if (!rows.length) return <DropZone accept="image/*" onFiles={add} title="Choose or drop photos" hint="As many as you like" />;
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex flex-col gap-3">
        <ul className="flex flex-col gap-2">
          {rows.map((r) => (
            <li key={r.id} aria-label={r.file.name} className="flex items-center gap-3 rounded-2xl border bg-card p-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={r.url} alt="" className="size-16 shrink-0 rounded-xl bg-muted object-cover" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{r.file.name}</p>
                {r.error ? <p role="alert" className="text-sm text-destructive">{r.error}</p> : r.out ? <p className="text-sm text-muted-foreground">{readableSize(r.file.size)} → <b className="text-foreground">{readableSize(r.out.size)}</b> · {r.size}{r.kept ? " · already small" : ""}</p> : <Loader2 className="size-4 animate-spin" aria-label="Busy" />}
              </div>
              {r.out ? <Button look="quiet" size="icon" aria-label={`Download ${r.file.name}`} onClick={() => save(r.out!, nameOf(r))}><Download /></Button> : null}
              <Button look="quiet" size="icon" aria-label={`Remove ${r.file.name}`} onClick={() => (URL.revokeObjectURL(r.url), setRows((list) => list.filter((x) => x.id !== r.id)))}><Trash2 /></Button>
            </li>
          ))}
        </ul>
        <DropZone compact accept="image/*" onFiles={add} title="Add photos" />
      </div>
      <div className="flex flex-col gap-4">
        <Panel title="Settings">
          <Choice label="File type" value={type} onChange={setType} options={[{ value: "jpg", label: "JPG" }, { value: "webp", label: "WebP" }]} />
          <label className="mt-4 block text-sm font-medium">Quality: {quality}%<input type="range" min={20} max={95} step={5} value={quality} onChange={(e) => setQuality(+e.target.value)} className="mt-2 block h-8 w-full" /></label>
          <label className="mt-2 block text-sm font-medium">Longest side
            <select value={longest} onChange={(e) => setLongest(+e.target.value)} className={cn(field, "mt-2 h-11")}>
              <option value={4096}>Keep the size</option><option value={2560}>2560 pixels: big screen</option><option value={1920}>1920 pixels: website</option><option value={1280}>1280 pixels: email</option><option value={800}>800 pixels: small</option>
            </select>
          </label>
        </Panel>
        <Panel>
          {done.length ? <p role="status" className="mb-3 text-sm"><b className="block text-2xl">{before > after ? `${Math.round((1 - after / before) * 100)}% smaller` : "No smaller"}</b>{readableSize(before)} → {readableSize(after)}</p> : null}
          <Button look="main" size="big" className="w-full" disabled={!done.length || done.some((r) => r.made !== wish)} onClick={async () => (done.length === 1 ? save(done[0].out!, nameOf(done[0])) : save(await zip(done.map((r) => ({ name: nameOf(r), blob: r.out! }))), "small-photos.zip"))}><Download />Download{done.length > 1 ? " all" : ""}</Button>
        </Panel>
        {done.length && after >= before ? <Alert>Choose a lower quality or a smaller size to save more.</Alert> : null}
      </div>
    </div>
  );
}
