// Everything between a chosen file and the finished picture. The full photo never leaves the device: only a small copy goes to the server.
import { applyMatte, boundsOf, frameFor, prepareMatte } from "./matte";

export type Quality = "fast" | "fine";
export type Stroke = { restore: boolean; size: number; points: [number, number][] };
export type Background =
  | { kind: "none" }
  | { kind: "color"; color: string }
  | { kind: "gradient"; from: string; to: string }
  | { kind: "blur" }
  | { kind: "image"; image: ImageBitmap };
export type Frame = "full" | "subject" | "square" | "portrait" | "wide";
export type Look = { background: Background; shadow: boolean; frame: Frame };
export const RATIO: Record<Frame, number | null> = { full: null, subject: null, square: 1, portrait: 4 / 5, wide: 16 / 9 };

const LONGEST = 4096;

function canvasOf(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const ctx = canvas.getContext("2d", { willReadFrequently: false });
  if (!ctx) throw new Error("This browser cannot draw a picture of this size.");
  ctx.imageSmoothingQuality = "high";
  return { canvas, ctx };
}

export async function openPhoto(file: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new Error(/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test((file as File).name ?? "") ? "This browser cannot open iPhone HEIC photos. Save it as JPG first, or use Safari." : "This file is not a picture we can open.");
  });
  const scale = Math.min(1, LONGEST / Math.max(bitmap.width, bitmap.height));
  const { canvas, ctx } = canvasOf(bitmap.width * scale, bitmap.height * scale);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

export const toBlob = (canvas: HTMLCanvasElement, type = "image/png", quality?: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The picture could not be saved."))), type, quality));

export async function askMask(photo: HTMLCanvasElement, quality: Quality, signal: AbortSignal): Promise<ImageBitmap> {
  const size = quality === "fine" ? 1024 : 512;
  const { canvas, ctx } = canvasOf(size, size);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(photo, 0, 0, size, size);
  const res = await fetch(`/api/cutout?quality=${quality}`, { method: "POST", body: await toBlob(canvas, "image/jpeg", 0.95), signal });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "No answer from the server. Please try again.");
  return createImageBitmap(await res.blob());
}

/** The photo with a transparent background, at full size. */
export function cutOut(photo: HTMLCanvasElement, mask: ImageBitmap): HTMLCanvasElement {
  const { width: w, height: h } = mask;
  const small = canvasOf(w, h);
  small.ctx.drawImage(photo, 0, 0, w, h);
  const colours = small.ctx.getImageData(0, 0, w, h).data;
  small.ctx.drawImage(mask, 0, 0);
  const seen = small.ctx.getImageData(0, 0, w, h).data;
  const values = new Float32Array(w * h);
  for (let i = 0; i < values.length; i++) values[i] = seen[i * 4] / 255;

  const { canvas, ctx } = canvasOf(photo.width, photo.height);
  ctx.drawImage(photo, 0, 0);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  applyMatte(image.data, canvas.width, canvas.height, prepareMatte(colours, values, w, h));
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** Nothing recognised? Then we say so instead of handing over an empty picture. */
export function isEmpty(mask: ImageBitmap): boolean {
  const { ctx } = canvasOf(64, 64);
  ctx.drawImage(mask, 0, 0, 64, 64);
  const { data } = ctx.getImageData(0, 0, 64, 64);
  let seen = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] > 128) seen++;
  return seen < 4;
}

function trace(ctx: CanvasRenderingContext2D, { points, size }: Stroke, from: number) {
  ctx.lineWidth = size;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.beginPath();
  const start = Math.max(0, from - 1);
  ctx.moveTo(...points[start]);
  if (points.length - start === 1) ctx.lineTo(points[start][0] + 0.01, points[start][1]);
  for (const p of points.slice(start + 1)) ctx.lineTo(...p);
  ctx.stroke();
}

/** Draws a stroke, or only its newest points, into the cut-out. */
export function paint(cut: HTMLCanvasElement, photo: HTMLCanvasElement, stroke: Stroke, from = 0): void {
  const ctx = cut.getContext("2d")!;
  ctx.save();
  if (stroke.restore) ctx.strokeStyle = ctx.createPattern(photo, "no-repeat")!;
  else ctx.globalCompositeOperation = "destination-out";
  trace(ctx, stroke, from);
  ctx.restore();
}

export function copyOf(source: HTMLCanvasElement): HTMLCanvasElement {
  const { canvas, ctx } = canvasOf(source.width, source.height);
  ctx.drawImage(source, 0, 0);
  return canvas;
}

function cover(ctx: CanvasRenderingContext2D, image: CanvasImageSource & { width: number; height: number }, w: number, h: number) {
  const scale = Math.max(w / image.width, h / image.height);
  ctx.drawImage(image, (w - image.width * scale) / 2, (h - image.height * scale) / 2, image.width * scale, image.height * scale);
}

/** Going down and up in size is a blur that every browser knows, Safari included. */
function drawBlurred(ctx: CanvasRenderingContext2D, photo: HTMLCanvasElement, w: number, h: number) {
  let last: HTMLCanvasElement = photo;
  for (let size = 256; size >= 32; size /= 2) {
    const step = canvasOf(size, Math.max(8, (size * photo.height) / photo.width));
    step.ctx.drawImage(last, 0, 0, step.canvas.width, step.canvas.height);
    last = step.canvas;
  }
  for (let size = 64; size <= 512; size *= 2) {
    const step = canvasOf(size, Math.max(8, (size * photo.height) / photo.width));
    step.ctx.drawImage(last, 0, 0, step.canvas.width, step.canvas.height);
    last = step.canvas;
  }
  // a little larger, so that no light border shows
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(1.08, 1.08);
  ctx.translate(-w / 2, -h / 2);
  cover(ctx, last, w, h);
  ctx.restore();
}

/** Size and place of the picture inside the result. */
export function layoutOf(cut: HTMLCanvasElement, frame: Frame): { w: number; h: number; dx: number; dy: number } {
  const full = { w: cut.width, h: cut.height, dx: 0, dy: 0 };
  if (frame === "full") return full;
  const scale = Math.min(1, 512 / Math.max(cut.width, cut.height));
  const { canvas, ctx } = canvasOf(cut.width * scale, cut.height * scale);
  ctx.drawImage(cut, 0, 0, canvas.width, canvas.height);
  const box = boundsOf(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, 40, 4, 3);
  if (!box) return full;
  const x = Math.floor(box.x / scale), y = Math.floor(box.y / scale);
  return frameFor({ x, y, w: Math.min(cut.width - x, Math.ceil(box.w / scale)), h: Math.min(cut.height - y, Math.ceil(box.h / scale)) }, RATIO[frame], box.y + box.h >= canvas.height - 1);
}

/** Puts background, shadow and subject together. `longest` limits the size, for the picture on the screen. */
export function compose(cut: HTMLCanvasElement, photo: HTMLCanvasElement, look: Look, target?: HTMLCanvasElement, longest = Infinity): HTMLCanvasElement {
  const layout = layoutOf(cut, look.frame);
  const scale = Math.min(1, longest / Math.max(layout.w, layout.h));
  const w = Math.max(1, Math.round(layout.w * scale)), h = Math.max(1, Math.round(layout.h * scale));
  const canvas = target ?? document.createElement("canvas");
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.clearRect(0, 0, w, h);
  const { background } = look;
  if (background.kind === "color") {
    ctx.fillStyle = background.color;
    ctx.fillRect(0, 0, w, h);
  } else if (background.kind === "gradient") {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, background.from);
    g.addColorStop(1, background.to);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  } else if (background.kind === "image") cover(ctx, background.image, w, h);
  else if (background.kind === "blur") drawBlurred(ctx, photo, w, h);
  ctx.save();
  if (look.shadow) {
    const size = Math.max(w, h);
    ctx.shadowColor = "rgba(0,0,0,0.38)";
    ctx.shadowBlur = size * 0.03;
    ctx.shadowOffsetY = size * 0.014;
  }
  ctx.drawImage(cut, layout.dx * scale, layout.dy * scale, cut.width * scale, cut.height * scale);
  ctx.restore();
  return canvas;
}

export async function exportPicture(cut: HTMLCanvasElement, photo: HTMLCanvasElement, look: Look, type: "png" | "jpg" | "webp"): Promise<Blob> {
  // JPG knows no transparency: white is what people expect there
  const solid = type === "jpg" && look.background.kind === "none" ? { ...look, background: { kind: "color", color: "#ffffff" } as const } : look;
  return toBlob(compose(cut, photo, solid), type === "jpg" ? "image/jpeg" : `image/${type}`, 0.93);
}
