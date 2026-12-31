"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Upload } from "lucide-react";
import { cn } from "@/lib/utils";

/** Drop, choose or paste files. `compact` is the small version for "add more". */
export function DropZone({ accept, multiple = true, onFiles, title, hint, compact, children }: { accept: string; multiple?: boolean; onFiles: (files: File[]) => void; title: string; hint?: string; compact?: boolean; children?: ReactNode }) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef(onFiles);
  latest.current = onFiles;
  const id = useId();

  const take = (list: FileList | null | undefined) => {
    const files = [...(list ?? [])];
    if (files.length) latest.current(multiple ? files : files.slice(0, 1));
  };
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (!files.length) return;
      e.preventDefault();
      latest.current(files);
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, []);

  return (
    <div
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files);
      }}
      className={cn("relative rounded-3xl border-2 border-dashed transition", over ? "border-primary bg-accent" : "border-border bg-card", compact ? "p-3" : "p-8 sm:p-14")}
    >
      <input ref={input} id={id} type="file" accept={accept} multiple={multiple} className="peer sr-only" onChange={(e) => (take(e.target.files), (e.target.value = ""))} />
      <label htmlFor={id} className={cn("flex cursor-pointer items-center justify-center gap-3 rounded-2xl text-center peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50", !compact && "flex-col")}>
        <span className={cn("flex items-center justify-center rounded-full bg-primary text-primary-foreground", compact ? "size-9" : "size-16")}><Upload className={compact ? "size-4" : "size-7"} aria-hidden="true" /></span>
        <span className={cn("font-semibold", compact ? "text-sm" : "text-xl")}>{title}</span>
        {hint && !compact ? <span className="max-w-md text-sm text-muted-foreground text-pretty">{hint}</span> : null}
      </label>
      {children}
    </div>
  );
}
