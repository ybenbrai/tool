import { baseName } from "@/lib/files";
import { openPhoto, toBlob } from "@/lib/cutout/studio";
import { htmlPage, markdownToHtml, textToHtml } from "./text";
import type { Block } from "./pdf";

export type Kind = "image" | "pdf" | "docx" | "markdown" | "text" | "html";
export type Target = "png" | "jpg" | "webp" | "pdf" | "docx" | "txt" | "html";
export type Output = { name: string; blob: Blob };

export const LABEL: Record<Target, string> = { png: "PNG", jpg: "JPG", webp: "WebP", pdf: "PDF", docx: "Word", txt: "Text", html: "Web page" };
export const TARGETS: Record<Kind, Target[]> = {
  image: ["jpg", "png", "webp", "pdf", "docx"],
  pdf: ["docx", "jpg", "png", "txt", "html"],
  docx: ["pdf", "txt", "html"],
  markdown: ["pdf", "docx", "html"],
  text: ["pdf", "docx", "html"],
  html: ["pdf", "docx", "txt"],
};

export function kindOf(file: File): Kind | null {
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  if (ext === "pdf" || file.type === "application/pdf") return "pdf";
  if (ext === "docx") return "docx";
  if (["md", "markdown"].includes(ext)) return "markdown";
  if (["html", "htm"].includes(ext)) return "html";
  if (["txt", "csv", "log", "json"].includes(ext) || file.type === "text/plain") return "text";
  if (file.type.startsWith("image/") || ["heic", "heif"].includes(ext)) return "image";
  return null;
}

const MIME = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" } as const;

async function image(file: Blob, to: "png" | "jpg" | "webp") {
  const canvas = await openPhoto(file);
  if (to === "jpg") {
    const ctx = canvas.getContext("2d")!;
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  const blob = await toBlob(canvas, MIME[to], 0.92);
  if (blob.type !== MIME[to]) throw new Error(`This browser cannot make ${LABEL[to]} pictures.`);
  return blob;
}

/** One PDF of one or more photos: each its own page, turned the way the photo is. */
export async function imagesToPdf(files: Blob[]): Promise<Blob> {
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  for (const file of files) {
    const jpg = await doc.embedJpg(await (await image(file, "jpg")).arrayBuffer());
    const [w, h] = jpg.width > jpg.height ? [842, 595] : [595, 842];
    const page = doc.addPage([w, h]);
    const fit = Math.min((w - 40) / jpg.width, (h - 40) / jpg.height);
    page.drawImage(jpg, { x: (w - jpg.width * fit) / 2, y: (h - jpg.height * fit) / 2, width: jpg.width * fit, height: jpg.height * fit });
  }
  return new Blob([(await doc.save()) as BlobPart], { type: "application/pdf" });
}

async function blocksToDocx(pages: Block[][]): Promise<Blob> {
  const { Document, HeadingLevel, Packer, Paragraph } = await import("docx");
  const levels = [undefined, HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3];
  const children = pages.flatMap((blocks, n) =>
    blocks.map((b, i) => new Paragraph({ text: b.text, heading: levels[b.level], bullet: b.bullet ? { level: 0 } : undefined, pageBreakBefore: n > 0 && i === 0, spacing: b.level ? undefined : { after: 160 } })),
  );
  return Packer.toBlob(new Document({ sections: [{ children }] }));
}

async function htmlToDocx(html: string): Promise<Blob> {
  const { Document, ExternalHyperlink, HeadingLevel, ImageRun, LevelFormat, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } = await import("docx");
  type Run = InstanceType<typeof TextRun> | InstanceType<typeof ExternalHyperlink> | InstanceType<typeof ImageRun>;
  type Piece = InstanceType<typeof Paragraph> | InstanceType<typeof Table>;
  const rtl = (el: Element) => /[\u0590-\u08FF]/.test((el.textContent ?? "").slice(0, 40));

  const runs = async (node: Node, style: { bold?: boolean; italics?: boolean; font?: string }): Promise<Run[]> => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ? [new TextRun({ text: node.textContent.replace(/\s+/g, " "), rightToLeft: /[\u0590-\u08FF]/.test(node.textContent), ...style })] : [];
    if (!(node instanceof Element) || ["UL", "OL", "TABLE", "SCRIPT", "STYLE"].includes(node.tagName)) return [];
    if (node.tagName === "BR") return [new TextRun({ break: 1 })];
    if (node.tagName === "IMG") {
      const src = node.getAttribute("src") ?? "";
      if (!src.startsWith("data:image/")) return [];
      const canvas = await openPhoto(await (await fetch(src)).blob());
      const fit = Math.min(1, 600 / canvas.width);
      return [new ImageRun({ type: "png", data: await (await toBlob(canvas)).arrayBuffer(), transformation: { width: Math.round(canvas.width * fit), height: Math.round(canvas.height * fit) } })];
    }
    const next = { ...style, ...(["B", "STRONG", "TH"].includes(node.tagName) && { bold: true }), ...(["I", "EM"].includes(node.tagName) && { italics: true }), ...(node.tagName === "CODE" && { font: "Courier New" }) };
    const inner = (await Promise.all([...node.childNodes].map((c) => runs(c, next)))).flat();
    const href = node.tagName === "A" ? node.getAttribute("href") : null;
    return href && /^(https?:|mailto:)/.test(href) ? [new ExternalHyperlink({ link: href, children: inner })] : inner;
  };

  const headings: Record<string, (typeof HeadingLevel)[keyof typeof HeadingLevel]> = { H1: HeadingLevel.HEADING_1, H2: HeadingLevel.HEADING_2, H3: HeadingLevel.HEADING_3, H4: HeadingLevel.HEADING_4, H5: HeadingLevel.HEADING_5, H6: HeadingLevel.HEADING_6 };
  let lists = 0;
  const pieces = async (el: Element, level = 0): Promise<Piece[]> => {
    if (el.tagName === "TABLE") {
      const rows = await Promise.all([...el.querySelectorAll("tr")].map(async (tr) => new TableRow({ children: await Promise.all([...tr.children].map(async (td) => new TableCell({ margins: { top: 60, bottom: 60, left: 100, right: 100 }, children: [new Paragraph({ children: await runs(td, {}) })] }))) })));
      return rows.length ? [new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } }), new Paragraph("")] : [];
    }
    if (el.tagName === "UL" || el.tagName === "OL") {
      const instance = level === 0 ? ++lists : lists;
      const out: Piece[] = [];
      for (const li of el.children) {
        out.push(new Paragraph({ children: await runs(li, {}), bidirectional: rtl(li), ...(el.tagName === "OL" ? { numbering: { reference: "numbers", level: Math.min(level, 3), instance } } : { bullet: { level: Math.min(level, 8) } }) }));
        for (const inner of li.children) if (["UL", "OL"].includes(inner.tagName)) out.push(...(await pieces(inner, level + 1)));
      }
      return out;
    }
    if (["DIV", "SECTION", "ARTICLE", "MAIN", "BLOCKQUOTE"].includes(el.tagName) && el.children.length) {
      const out: Piece[] = [];
      for (const child of el.children) out.push(...(await pieces(child, level)));
      return out;
    }
    if (el.tagName === "PRE") return (el.textContent ?? "").split("\n").map((text) => new Paragraph({ children: [new TextRun({ text, font: "Courier New", size: 20 })] }));
    return [new Paragraph({ heading: headings[el.tagName], bidirectional: rtl(el), spacing: headings[el.tagName] ? undefined : { after: 160 }, children: await runs(el, {}) })];
  };
  const children: Piece[] = [];
  for (const el of new DOMParser().parseFromString(html, "text/html").body.children) children.push(...(await pieces(el)));
  return Packer.toBlob(new Document({
    numbering: { config: [{ reference: "numbers", levels: [0, 1, 2, 3].map((level) => ({ level, format: LevelFormat.DECIMAL, text: `%${level + 1}.`, style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } } })) }] },
    sections: [{ children }],
  }));
}

/** Text as people read it: a line per paragraph, bullets for lists. */
function htmlToText(html: string): string {
  const body = new DOMParser().parseFromString(html, "text/html").body;
  body.querySelectorAll("script,style").forEach((e) => e.remove());
  body.querySelectorAll("br").forEach((e) => e.replaceWith("\n"));
  body.querySelectorAll("li").forEach((e) => (e.prepend("• "), e.append("\n")));
  body.querySelectorAll("td,th").forEach((e) => e.append("\t"));
  body.querySelectorAll("tr").forEach((e) => e.append("\n"));
  body.querySelectorAll("p,h1,h2,h3,h4,h5,h6,ul,ol,table,pre").forEach((e) => e.append("\n\n"));
  return (body.textContent ?? "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

async function docxToHtml(file: Blob): Promise<string> {
  const mammoth = (await import("mammoth")).default;
  try {
    return (await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() })).value;
  } catch {
    throw new Error("This Word file is damaged, or is an old .doc file. Save it as .docx first.");
  }
}

const pagesToHtml = (pages: Block[][]) => {
  const { p } = { p: (b: Block) => markdownSafe(b.text) };
  return pages.flat().map((b) => (b.level ? `<h${b.level}>${p(b)}</h${b.level}>` : b.bullet ? `<ul><li>${p(b)}</li></ul>` : `<p>${p(b)}</p>`)).join("\n").replace(/<\/ul>\n<ul>/g, "\n");
};
const markdownSafe = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** The text of any document, for tools that only need words. */
export async function readText(file: File): Promise<string> {
  const kind = kindOf(file);
  if (kind === "docx") return htmlToText(await docxToHtml(file));
  if (kind === "pdf") return (await (await import("./pdf")).readPdf(file)).map((page) => page.map((b) => b.text).join("\n")).join("\n");
  if (kind === "image" || (!kind && /\0/.test(await file.slice(0, 2000).text()))) throw new Error(`There is no text in ${file.name}.`);
  return file.text();
}

export async function convert(file: File, to: Target, onProgress: (share: number) => void = () => {}): Promise<Output[]> {
  const kind = kindOf(file);
  if (!kind || !TARGETS[kind].includes(to)) throw new Error("This file cannot be turned into that.");
  const name = baseName(file.name);
  const one = (blob: Blob): Output[] => [{ name: `${name}.${to}`, blob }];

  if (kind === "image") {
    if (to === "pdf") return one(await imagesToPdf([file]));
    if (to === "docx") {
      const url = await new Promise<string>((ok, no) => {
        const reader = new FileReader();
        reader.onload = () => ok(reader.result as string);
        reader.onerror = no;
        image(file, "jpg").then((b) => reader.readAsDataURL(b), no);
      });
      return one(await htmlToDocx(`<p><img src="${url}"></p>`));
    }
    return one(await image(file, to as "png"));
  }

  if (kind === "pdf") {
    const pdfs = await import("./pdf");
    if (to === "png" || to === "jpg") {
      const pdf = await pdfs.openPdf(file);
      const digits = String(pdf.numPages).length;
      const out: Output[] = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        const canvas = await pdfs.drawPage(pdf, n, 1700);
        out.push({ name: pdf.numPages === 1 ? `${name}.${to}` : `${name}-page-${String(n).padStart(digits, "0")}.${to}`, blob: await toBlob(canvas, MIME[to], 0.92) });
        canvas.width = canvas.height = 0;
        onProgress(n / pdf.numPages);
      }
      await pdf.destroy();
      return out;
    }
    const pages = await pdfs.readPdf(file);
    if (to === "docx") return one(await blocksToDocx(pages));
    if (to === "txt") return one(new Blob([pages.map((p) => p.map((b) => (b.bullet ? `• ${b.text}` : b.text)).join("\n\n")).join("\n\n") + "\n"], { type: "text/plain" }));
    return one(new Blob([htmlPage(pagesToHtml(pages), name)], { type: "text/html" }));
  }

  const html = kind === "docx" ? await docxToHtml(file) : kind === "markdown" ? markdownToHtml(await file.text()) : kind === "html" ? await file.text() : textToHtml(await file.text());
  if (to === "pdf") return one(await (await import("./html-to-pdf")).htmlToPdf(html));
  if (to === "docx") return one(await htmlToDocx(html));
  if (to === "txt") return one(new Blob([htmlToText(html)], { type: "text/plain" }));
  return one(new Blob([htmlPage(html, name)], { type: "text/html" }));
}
