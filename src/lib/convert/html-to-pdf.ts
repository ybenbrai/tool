// Writes simple HTML (from Word, Markdown or text) as a real PDF with selectable text.
import type { jsPDF } from "jspdf";

type Style = { bold: boolean; italic: boolean; link?: string; code: boolean };
type Word = { text: string; style: Style };

const PAGE = { width: 210, height: 297, margin: 20 };
const MM = 0.3528; // one point in millimetres
const HEADINGS: Record<string, number> = { H1: 22, H2: 17, H3: 14, H4: 12, H5: 11, H6: 11 };
/** Letters that the font inside the PDF does not have: Arabic, Hebrew, Chinese, emoji… */
const OTHER_SCRIPT = /[^\u0000-\u058F\u1E00-\u1FFF\u2000-\u218F\u2200-\u22FF\u25A0-\u25FF\uFB00-\uFB06]/;
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;

async function newDocument(): Promise<jsPDF> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  await Promise.all(
    ([["Regular", "normal"], ["Bold", "bold"], ["Italic", "italic"], ["BoldItalic", "bolditalic"]] as const).map(async ([file, style]) => {
      const res = await fetch(`/fonts/NotoSans-${file}.ttf`);
      if (!res.ok) throw new Error("The font could not be loaded. Check your connection.");
      const bytes = new Uint8Array(await res.arrayBuffer());
      let text = "";
      for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      doc.addFileToVFS(`NotoSans-${file}.ttf`, btoa(text));
      doc.addFont(`NotoSans-${file}.ttf`, "NotoSans", style);
    }),
  );
  return doc;
}

function wordsOf(node: Node, style: Style, out: Word[]) {
  if (node.nodeType === Node.TEXT_NODE) {
    for (const text of (node.textContent ?? "").split(/(\s+)/)) if (text) out.push({ text: /^\s+$/.test(text) ? " " : text, style });
    return;
  }
  if (!(node instanceof Element) || ["UL", "OL", "TABLE", "IMG", "SCRIPT", "STYLE"].includes(node.tagName)) return;
  if (node.tagName === "BR") return void out.push({ text: "\n", style });
  const next: Style = {
    bold: style.bold || ["B", "STRONG", "TH"].includes(node.tagName),
    italic: style.italic || ["I", "EM"].includes(node.tagName),
    code: style.code || node.tagName === "CODE",
    link: node.tagName === "A" ? (node.getAttribute("href") ?? undefined) : style.link,
  };
  for (const child of node.childNodes) wordsOf(child, next, out);
}

export async function htmlToPdf(html: string): Promise<Blob> {
  const doc = await newDocument();
  const root = new DOMParser().parseFromString(html, "text/html").body;
  let y = PAGE.margin;
  const room = (needed: number) => {
    if (y + needed <= PAGE.height - PAGE.margin) return;
    doc.addPage();
    y = PAGE.margin;
  };
  const setStyle = (s: Style, size: number) => {
    doc.setFont("NotoSans", s.bold && s.italic ? "bolditalic" : s.bold ? "bold" : s.italic ? "italic" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(s.link ? "#1d4ed8" : s.code ? "#9f1239" : "#1f2937");
  };

  /** Drawn by the browser, which knows every script and writing direction. */
  function asPicture(words: Word[], size: number, x: number, width: number) {
    const text = words.map((w) => w.text).join("");
    const scale = 4;
    const px = (mm: number) => (mm / 25.4) * 96 * scale;
    const font = `${words[0]?.style.bold ? "bold " : ""}${(size * 96 * scale) / 72}px "Noto Sans", "Noto Naskh Arabic", Arial, sans-serif`;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    ctx.font = font;
    const lines: string[] = [];
    for (const part of text.split("\n")) {
      let line = "";
      for (const word of part.split(/(\s+)/)) {
        if (line.trim() && ctx.measureText(line + word).width > px(width)) (lines.push(line.trim()), (line = word));
        else line += word;
      }
      lines.push(line.trim());
    }
    const step = size * 1.7 * MM;
    for (const line of lines) {
      room(step);
      canvas.width = px(width);
      canvas.height = px(step);
      ctx.font = font;
      ctx.fillStyle = "#1f2937";
      const rtl = RTL.test(line);
      ctx.direction = rtl ? "rtl" : "ltr";
      ctx.textAlign = "start";
      ctx.textBaseline = "middle";
      ctx.fillText(line, rtl ? canvas.width : 0, canvas.height / 2);
      if (line) doc.addImage(canvas.toDataURL("image/png"), "PNG", x, y, width, step);
      y += step;
    }
  }

  function paragraph(words: Word[], size: number, x: number, width: number) {
    while (words.length && /^\s*$/.test(words[0].text)) words = words.slice(1);
    while (words.length && /^\s*$/.test(words[words.length - 1].text)) words = words.slice(0, -1);
    if (!words.length) return;
    if (words.some((w) => OTHER_SCRIPT.test(w.text))) return asPicture(words, size, x, width);
    const step = size * 1.5 * MM;
    const base = size * 1.08 * MM;
    room(step);
    let at = x;
    const newLine = () => {
      y += step;
      room(step);
      at = x;
    };
    for (const { text, style } of words) {
      if (text === "\n") {
        newLine();
        continue;
      }
      setStyle(style, size);
      let rest = text;
      while (rest) {
        let part = rest;
        let w = doc.getTextWidth(part);
        if (at + w > x + width + 0.01) {
          if (part === " ") break;
          if (at > x) {
            newLine();
            continue;
          }
          // one word that is wider than the page
          while (part.length > 1 && w > width) w = doc.getTextWidth((part = part.slice(0, -1)));
        }
        if (part !== " " || at > x) {
          doc.text(part, at, y + base);
          if (style.link && /^(https?:|mailto:)/.test(style.link)) doc.link(at, y, w, step, { url: style.link });
          at += w;
        }
        rest = rest.slice(part.length);
      }
    }
    y += step;
  }

  async function picture(img: Element, x: number, width: number) {
    const source = img.getAttribute("src") ?? "";
    if (!source.startsWith("data:image/")) return;
    const el = new Image();
    el.src = source;
    if (!(await el.decode().then(() => true, () => false))) return;
    let w = Math.min(width, (el.naturalWidth / 96) * 25.4);
    let h = (w * el.naturalHeight) / el.naturalWidth;
    const most = PAGE.height - PAGE.margin * 2;
    if (h > most) (w *= most / h), (h = most);
    const canvas = document.createElement("canvas");
    canvas.width = Math.min(el.naturalWidth, 2400);
    canvas.height = Math.round((canvas.width * el.naturalHeight) / el.naturalWidth);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
    room(h);
    doc.addImage(canvas.toDataURL("image/jpeg", 0.9), "JPEG", x, y, w, h);
    y += h + 3;
  }

  function table(el: Element) {
    const rows = [...el.querySelectorAll("tr")].map((tr) => [...tr.children]);
    const columns = Math.max(1, ...rows.map((r) => r.length));
    const each = (PAGE.width - PAGE.margin * 2) / columns;
    const size = 10;
    const step = size * 1.5 * MM;
    for (const row of rows) {
      // measure first, so that a row stays together
      const heights = row.map((cell) => {
        const words: Word[] = [];
        wordsOf(cell, { bold: cell.tagName === "TH", italic: false, code: false }, words);
        setStyle({ bold: cell.tagName === "TH", italic: false, code: false }, size);
        return words.map((w) => w.text).join("").split("\n").reduce((n, line) => n + Math.max(1, doc.splitTextToSize(line, each - 5).length), 0) * step;
      });
      const height = Math.min(Math.max(step, ...heights) + 3, PAGE.height - PAGE.margin * 2);
      room(height);
      const top = y;
      row.forEach((cell, i) => {
        y = top + 1.5;
        const words: Word[] = [];
        wordsOf(cell, { bold: cell.tagName === "TH", italic: false, code: false }, words);
        paragraph(words, size, PAGE.margin + i * each + 2, each - 4);
        doc.setDrawColor("#9ca3af");
        doc.setLineWidth(0.2);
        doc.rect(PAGE.margin + i * each, top, each, height);
      });
      y = top + height;
    }
    y += 4;
  }

  async function block(el: Element, indent = 0): Promise<void> {
    const x = PAGE.margin + indent;
    const width = PAGE.width - PAGE.margin * 2 - indent;
    const plain: Style = { bold: false, italic: false, code: false };
    if (el.tagName === "TABLE") return table(el);
    if (el.tagName === "IMG") return picture(el, x, width);
    if (el.tagName === "HR") {
      room(6);
      doc.setDrawColor("#9ca3af");
      doc.line(x, y + 2, x + width, y + 2);
      y += 6;
      return;
    }
    if (el.tagName === "UL" || el.tagName === "OL") {
      let n = Number(el.getAttribute("start") ?? 1);
      for (const li of el.children) {
        const words: Word[] = [];
        wordsOf(li, plain, words);
        room(11 * 1.5 * MM);
        setStyle(plain, 11);
        if (words.some((w) => w.text.trim())) doc.text(el.tagName === "OL" ? `${n++}.` : "•", x + 1.5, y + 11 * 1.08 * MM);
        paragraph(words, 11, x + 8, width - 8);
        y += 0.8;
        for (const inner of li.children) if (["UL", "OL", "TABLE", "IMG"].includes(inner.tagName)) await block(inner, indent + 8);
      }
      y += 2;
      return;
    }
    if (["DIV", "SECTION", "ARTICLE", "MAIN", "BLOCKQUOTE"].includes(el.tagName)) {
      for (const child of el.children) await block(child, indent + (el.tagName === "BLOCKQUOTE" ? 8 : 0));
      if (el.children.length) return;
    }
    const heading = HEADINGS[el.tagName];
    const words: Word[] = [];
    if (el.tagName === "PRE") for (const line of (el.textContent ?? "").replace(/\n$/, "").split("\n")) words.push({ text: line.replace(/^ +/, (s) => "\u00a0".repeat(s.length)) || " ", style: { ...plain, code: true } }, { text: "\n", style: plain });
    else wordsOf(el, { ...plain, bold: !!heading }, words);
    if (heading) {
      if (y > PAGE.margin) y += heading * 0.18;
      room(heading * 1.5 * MM + 14); // a heading is never left alone at the bottom
    }
    paragraph(words, heading ?? 11, x, width);
    for (const img of el.querySelectorAll("img")) await picture(img, x, width);
    y += heading ? 1.5 : 2.6;
  }

  for (const el of root.children) await block(el);
  if (!root.children.length && root.textContent?.trim()) paragraph([{ text: root.textContent, style: { bold: false, italic: false, code: false } }], 11, PAGE.margin, PAGE.width - PAGE.margin * 2);
  return doc.output("blob");
}
