// PDF in the browser: reading with pdf.js, writing with pdf-lib and jsPDF.
import type { PDFDocumentProxy } from "pdfjs-dist";

export async function openPdf(file: Blob): Promise<PDFDocumentProxy> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  try {
    return await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  } catch (e) {
    throw new Error((e as Error).name === "PasswordException" ? "This PDF is locked with a password." : "This PDF is damaged or is not a PDF.");
  }
}

export async function drawPage(pdf: PDFDocumentProxy, number: number, width: number): Promise<HTMLCanvasElement> {
  const page = await pdf.getPage(number);
  const size = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(width / size.width, 5000 / Math.max(size.width, size.height)) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvasContext: canvas.getContext("2d")!, viewport, background: "#ffffff" }).promise;
  page.cleanup();
  return canvas;
}

export type Line = { text: string; size: number; bold: boolean; gap: boolean };
type Piece = { str: string; transform: number[]; width: number; height: number; fontName: string; hasEOL: boolean };

/** Puts the loose pieces of text of a page back into lines. */
export function linesOf(pieces: Piece[], isBold: (font: string) => boolean = () => false): Line[] {
  const lines: { y: number; right: number; line: Line }[] = [];
  for (const p of pieces) {
    if (!p.str.trim() && !p.str) continue;
    const size = Math.hypot(p.transform[2], p.transform[3]) || p.height || 10;
    const [x, y] = [p.transform[4], p.transform[5]];
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - y) < size * 0.5 && x > last.right - size * 2) {
      const space = x - last.right > size * 0.15 && !/\s$/.test(last.line.text) && !/^\s/.test(p.str);
      last.line.text += (space ? " " : "") + p.str;
      if (p.str.trim()) last.line.size = Math.max(last.line.size, size);
      last.right = x + p.width;
    } else if (p.str.trim()) {
      const gap = !last || last.y - y > size * 1.75 || y > last.y;
      lines.push({ y, right: x + p.width, line: { text: p.str, size, bold: isBold(p.fontName), gap } });
    }
  }
  return lines.map((l) => ({ ...l.line, text: l.line.text.replace(/\s+/g, " ").trim() })).filter((l) => l.text);
}

export type Block = { text: string; level: 0 | 1 | 2 | 3; bullet: boolean };

/** Lines become paragraphs and headings again; a word cut at the end of a line is joined. */
export function blocksOf(lines: Line[]): Block[] {
  const weight = new Map<number, number>();
  for (const l of lines) weight.set(Math.round(l.size), (weight.get(Math.round(l.size)) ?? 0) + l.text.length);
  const body = [...weight].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11;
  const blocks: (Block & { size: number })[] = [];
  for (const l of lines) {
    const ratio = l.size / body;
    const level = l.text.length > 120 ? 0 : ratio > 1.7 ? 1 : ratio > 1.35 ? 2 : ratio > 1.12 ? 3 : 0;
    const bullet = /^[•◦▪‣·–-]\s+/.test(l.text);
    const text = l.text.replace(/^[•◦▪‣·–-]\s+/, "");
    const last = blocks[blocks.length - 1];
    if (last && !l.gap && !bullet && last.level === level && Math.abs(last.size - l.size) < 1) {
      last.text = /\p{L}-$/u.test(last.text) && /^\p{Ll}/u.test(text) ? last.text.slice(0, -1) + text : `${last.text} ${text}`;
    } else blocks.push({ text, level, bullet, size: l.size });
  }
  return blocks.map(({ text, level, bullet }) => ({ text, level, bullet }));
}

export async function readPdf(file: Blob): Promise<Block[][]> {
  const pdf = await openPdf(file);
  const pages: Block[][] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const content = await page.getTextContent();
    pages.push(blocksOf(linesOf(content.items.filter((i) => "str" in i) as unknown as Piece[])));
    page.cleanup();
  }
  await pdf.destroy();
  if (pages.every((p) => p.length === 0)) throw new Error("This PDF has no text in it, only pictures of pages (a scan). Convert it to PNG or JPG instead.");
  return pages;
}
