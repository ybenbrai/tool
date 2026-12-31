import assert from "node:assert/strict";
import { test } from "node:test";
import QRCode from "qrcode";
import jsQR from "jsqr";
import { compare, fromLink, toLink, type Options } from "../src/lib/compare";
import { blocksOf, linesOf } from "../src/lib/convert/pdf";
import { markdownToHtml, textToHtml } from "../src/lib/convert/text";
import { applyMatte, boundsOf, frameFor, prepareMatte } from "../src/lib/cutout/matte";
import { passphrase, password, passwordBits, strength } from "../src/lib/password";
import { canBeScanned, linkText, wifiText } from "../src/lib/qr";

const plain: Options = { ignoreCase: false, ignoreSpaces: false, ignorePunctuation: false, by: "word" };
const marked = (r: ReturnType<typeof compare>, side: "left" | "right") => r.rows.flatMap((x) => x[side] ?? []).filter((p) => p.changed).map((p) => p.text);

test("compare: only the changed word is marked", () => {
  const r = compare("The cat sat.\nSame line", "The dog sat.\nSame line", plain);
  assert.deepEqual(marked(r, "left"), ["cat"]);
  assert.deepEqual(marked(r, "right"), ["dog"]);
  assert.deepEqual(r.rows.map((x) => x.kind), ["changed", "same"]);
});
test("compare: a new line in the middle does not disturb the others", () => {
  const r = compare("one\ntwo\nthree", "one\nnew\ntwo\nthree", plain);
  assert.deepEqual(r.rows.map((x) => x.kind), ["same", "added", "same", "same"]);
  assert.equal(r.rows[3].leftNo, 3);
  assert.equal(r.rows[3].rightNo, 4);
});
test("compare: options hide differences but never change the text", () => {
  const a = "Hello,  World!", b = "hello world";
  assert.notEqual(compare(a, b, plain).similarity, 100);
  const r = compare(a, b, { ...plain, ignoreCase: true, ignoreSpaces: true, ignorePunctuation: true });
  assert.equal(r.similarity, 100);
  assert.equal(r.rows[0].left![0].text, a);
  assert.equal(r.rows[0].right![0].text, b);
});
test("compare: nothing is lost, whatever the texts", () => {
  const words = ["a", "bb", "ccc", "\n", " ", "é", "سلام", ".", "\n\n", "Z"];
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647);
  for (let n = 0; n < 400; n++) {
    const make = () => Array.from({ length: next() % 14 }, () => words[next() % words.length]).join("");
    const a = make(), b = make();
    for (const by of ["word", "letter"] as const) {
      const r = compare(a, b, { ...plain, by });
      const back = (side: "left" | "right") => r.rows.filter((x) => x[side]).map((x) => x[side]!.map((p) => p.text).join("")).join("\n");
      assert.equal(back("left"), a);
      assert.equal(back("right"), b);
      assert.equal(r.similarity === 100, a === b, JSON.stringify([a, b]));
    }
  }
});
test("compare: long texts stay fast", () => {
  const a = Array.from({ length: 5000 }, (_, i) => `line ${i} of a long text`);
  const b = a.map((l, i) => (i % 50 ? l : `${l} changed`));
  const t = Date.now();
  assert.equal(compare(a.join("\n"), b.join("\n"), plain).added, 100);
  assert.ok(Date.now() - t < 3000);
});
test("compare: the link brings both texts back, a broken one is refused", async () => {
  const texts: [string, string] = ["héllo\n🙂", "سلام"];
  assert.deepEqual(await fromLink(await toLink(...texts)), texts);
  assert.equal(await fromLink("abc$$"), null);
});

test("markdown: what people write", () => {
  const html = markdownToHtml("# Title\n\nHello **bold** and *soft* [site](https://khimya.me)\n\n- one\n- two\n\n1. first\n2. second\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```\n<x>\n```\n> quote");
  for (const part of ["<h1>Title</h1>", "<strong>bold</strong>", "<em>soft</em>", '<a href="https://khimya.me">site</a>', "<ul><li>one</li><li>two</li></ul>", "<ol><li>first</li><li>second</li></ol>", "<th>a</th>", "<td>2</td>", "<pre>&lt;x&gt;</pre>", "<blockquote><p>quote</p></blockquote>"]) assert.ok(html.includes(part), `${part} in ${html}`);
});
test("markdown and text: no code can slip in, no line can hang it", () => {
  assert.ok(!markdownToHtml("<img src=x onerror=alert(1)> [x](javascript:alert(1))").includes("<img"));
  assert.ok(!markdownToHtml("[x](javascript:alert(1))").includes("href"));
  assert.ok(!textToHtml("<script>").includes("<script>"));
  for (const odd of ["```", "|", "-", "- ", "#", "> ", "|a|\n|--|", "***", "1.", "a\n- b\n  c", "#no space"]) assert.equal(typeof markdownToHtml(odd), "string");
});

test("pdf: pieces become lines, paragraphs and headings", () => {
  const piece = (str: string, x: number, y: number, size = 10) => ({ str, transform: [size, 0, 0, size, x, y], width: str.length * size * 0.5, height: size, fontName: "f", hasEOL: false });
  const blocks = blocksOf(linesOf([piece("Report", 50, 700, 20), piece("This is a long para-", 50, 660), piece("graph that goes", 50, 648), piece("on.", 128, 648), piece("Second one.", 50, 620), piece("• point", 50, 600)]));
  assert.deepEqual(blocks.map((b) => b.text), ["Report", "This is a long paragraph that goes on.", "Second one.", "point"]);
  assert.equal(blocks[0].level, 1);
  assert.ok(blocks[3].bullet);
});

test("password: right length, every kind present, all different", () => {
  const seen = new Set<string>();
  for (let i = 0; i < 500; i++) {
    const p = password(12, { small: true, capital: true, digits: true, signs: true });
    assert.equal(p.length, 12);
    assert.match(p, /[a-z]/);
    assert.match(p, /[A-Z]/);
    assert.match(p, /\d/);
    assert.match(p, /[^a-zA-Z\d]/);
    seen.add(p);
  }
  assert.equal(seen.size, 500);
  assert.match(password(20, { small: false, capital: false, digits: true, signs: false }), /^\d{20}$/);
  assert.match(passphrase(5), /^([a-z-]+-){5}\d\d$/);
  assert.equal(strength(passwordBits(8, { small: true, capital: false, digits: false, signs: false })).label, "Weak");
});

test("qr: a reader sees exactly what was asked", () => {
  assert.equal(linkText(" khimya.me "), "https://khimya.me");
  assert.equal(linkText("mailto:a@b.c"), "mailto:a@b.c");
  const wifi = wifiText({ name: 'Ca;fé "1"', password: "a:b,c\\d", hidden: true });
  assert.equal(wifi, 'WIFI:T:WPA;S:Ca\\;fé \\"1\\";P:a\\:b\\,c\\\\d;H:true;;');
  for (const text of [wifi, "https://khimya.me", "سلام"]) {
    const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
    const scale = 6, size = (modules.size + 8) * scale;
    const px = new Uint8ClampedArray(size * size * 4).fill(255);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const r = Math.floor(y / scale) - 4, c = Math.floor(x / scale) - 4;
      if (r >= 0 && c >= 0 && r < modules.size && c < modules.size && modules.get(r, c)) px.fill(0, (y * size + x) * 4, (y * size + x) * 4 + 3);
    }
    assert.equal(jsQR(px, size, size)?.data, text);
  }
  assert.ok(canBeScanned("#111827", "#ffffff"));
  assert.ok(!canBeScanned("#ffffff", "#111827"));
  assert.ok(!canBeScanned("#eeeeee", "#ffffff"));
});

test("cut-out: inside stays, outside goes, the edge loses the old background", () => {
  const w = 64, h = 64;
  const photo = new Uint8ClampedArray(w * h * 4);
  const mask = new Float32Array(w * h);
  // red subject on the right half, blue behind, mixed in one column
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = x < 32 ? 0 : x === 32 ? 0.5 : 1;
    photo.set([255 * a, 0, 255 * (1 - a), 255], (y * w + x) * 4);
    mask[y * w + x] = a;
  }
  applyMatte(photo, w, h, prepareMatte(photo.slice(), mask, w, h));
  const at = (x: number) => [...photo.slice((32 * w + x) * 4, (32 * w + x) * 4 + 4)];
  assert.equal(at(5)[3], 0);
  assert.deepEqual(at(60), [255, 0, 0, 255]);
  const edge = at(32);
  assert.ok(edge[3] > 40 && edge[3] < 215, `alpha ${edge[3]}`);
  assert.ok(edge[0] > 200 && edge[2] < 60, `still blue: ${edge}`);
});
test("frame: the subject is centred, or stands on the bottom when the photo cut it off", () => {
  assert.deepEqual(boundsOf([0, 0, 0, 0, 9, 0, 0, 0, 0], 3, 3, 5), { x: 1, y: 1, w: 1, h: 1 });
  assert.equal(boundsOf([0, 0, 0, 0], 2, 2, 5), null);
  const f = frameFor({ x: 100, y: 50, w: 200, h: 400 }, 1);
  assert.equal(f.w, f.h);
  assert.equal(f.dx + 100, (f.w - 200) / 2);
  const g = frameFor({ x: 100, y: 50, w: 200, h: 400 }, 1, true);
  assert.equal(g.dy + 50 + 400, g.h);
});
