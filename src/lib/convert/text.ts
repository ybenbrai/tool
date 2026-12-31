export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function inline(text: string): string {
  const kept: string[] = [];
  const keep = (html: string) => `\u0000${kept.push(html) - 1}\u0000`;
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, (_, c) => keep(`<code>${c}</code>`))
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+|mailto:[^)\s]+)\)/g, (_, label, url) => keep(`<a href="${url}">${label}</a>`))
    .replace(/\*\*(.+?)\*\*|__(.+?)__/g, (_, a, b) => `<strong>${a ?? b}</strong>`)
    .replace(/(^|[^\w*])\*(?!\s)(.+?)\*(?![\w*])/g, "$1<em>$2</em>")
    .replace(/(^|[^\w])_(?!\s)(.+?)_(?!\w)/g, "$1<em>$2</em>")
    .replace(/\u0000(\d+)\u0000/g, (_, i) => kept[+i]);
}

/** The Markdown people really write: headings, lists, bold, links, quotes, code and tables. */
export function markdownToHtml(source: string): string {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let i = 0;
  const cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => inline(c.trim()));
  while (i < lines.length) {
    const line = lines[i];
    const heading = line.match(/^(#{1,6})\s+(.*?)\s*#*$/);
    if (!line.trim()) i++;
    else if (/^```/.test(line)) {
      const code: string[] = [];
      for (i++; i < lines.length && !/^```/.test(lines[i]); i++) code.push(lines[i]);
      i++;
      out.push(`<pre>${escapeHtml(code.join("\n"))}</pre>`);
    } else if (heading) {
      out.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`);
      i++;
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.push("<hr>");
      i++;
    } else if (/^\s*>/.test(line)) {
      const quote: string[] = [];
      for (; i < lines.length && /^\s*>/.test(lines[i]); i++) quote.push(lines[i].replace(/^\s*>\s?/, ""));
      out.push(`<blockquote>${markdownToHtml(quote.join("\n"))}</blockquote>`);
    } else if (/\|/.test(line) && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] ?? "")) {
      const rows = [`<tr>${cells(line).map((c) => `<th>${c}</th>`).join("")}</tr>`];
      for (i += 2; i < lines.length && /\|/.test(lines[i]); i++) rows.push(`<tr>${cells(lines[i]).map((c) => `<td>${c}</td>`).join("")}</tr>`);
      out.push(`<table>${rows.join("")}</table>`);
    } else if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
      const tag = /^\s*\d/.test(line) ? "ol" : "ul";
      const items: string[] = [];
      for (; i < lines.length; i++) {
        const item = lines[i].match(/^\s*([-*+]|\d+[.)])\s+(.*)$/);
        if (item && (/\d/.test(item[1]) ? "ol" : "ul") === tag) items.push(inline(item[2]));
        else if (/^\s{2,}\S/.test(lines[i]) && items.length) items[items.length - 1] += ` ${inline(lines[i].trim())}`;
        else break;
      }
      out.push(`<${tag}>${items.map((t) => `<li>${t}</li>`).join("")}</${tag}>`);
    } else {
      const text: string[] = [];
      for (; i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|\s*>|\s*([-*+]|\d+[.)])\s)/.test(lines[i]); i++) text.push(inline(lines[i].trim()));
      if (!text.length) text.push(inline(lines[i++]));
      out.push(`<p>${text.join(" ")}</p>`);
    }
  }
  return out.join("\n");
}

export const textToHtml = (text: string) =>
  text.replace(/\r\n?/g, "\n").split(/\n{2,}/).filter((p) => p.trim()).map((p) => `<p>${p.split("\n").map(escapeHtml).join("<br>")}</p>`).join("\n");

export const htmlPage = (body: string, title: string) =>
  `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${escapeHtml(title)}</title>\n<style>body{font:17px/1.6 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem}img{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #999;padding:.4rem .7rem}</style>\n</head>\n<body>\n${body}\n</body>\n</html>\n`;
