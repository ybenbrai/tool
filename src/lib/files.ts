export function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function zip(files: { name: string; blob: Blob }[]): Promise<Blob> {
  const { zip: pack } = await import("fflate");
  const used = new Set<string>();
  const entries: Record<string, [Uint8Array, { level: 0 }]> = {};
  for (const { name, blob } of files) {
    let unique = name;
    for (let i = 2; used.has(unique); i++) unique = name.replace(/(\.[^.]*)?$/, ` (${i})$1`);
    used.add(unique);
    entries[unique] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }];
  }
  return new Promise((resolve, reject) => pack(entries, (error, data) => (error ? reject(error) : resolve(new Blob([data as BlobPart], { type: "application/zip" })))));
}

export const baseName = (name: string) => name.replace(/\.[^.]+$/, "") || "file";

export function readableSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${Math.round(bytes / 1000)} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}
