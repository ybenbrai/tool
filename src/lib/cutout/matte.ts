// Pure number work, no browser needed: turns the small mask of the AI into clean edges on the full photo.

/** Average over a square of (2r+1)², in one pass per direction whatever the radius. */
export function blur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    let n = 0;
    for (let x = 0; x <= Math.min(r, w - 1); x++, n++) sum += src[row + x];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum / n;
      if (x + r + 1 < w) (sum += src[row + x + r + 1]), n++;
      if (x - r >= 0) (sum -= src[row + x - r]), n--;
    }
  }
  const sums = new Float32Array(w);
  let n = 0;
  for (let y = 0; y <= Math.min(r, h - 1); y++, n++) for (let x = 0; x < w; x++) sums[x] += tmp[y * w + x];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) out[y * w + x] = sums[x] / n;
    if (y + r + 1 < h) {
      for (let x = 0; x < w; x++) sums[x] += tmp[(y + r + 1) * w + x];
      n++;
    }
    if (y - r >= 0) {
      for (let x = 0; x < w; x++) sums[x] -= tmp[(y - r) * w + x];
      n--;
    }
  }
  return out;
}

export type Matte = {
  w: number;
  h: number;
  /** alpha ≈ a·grey + b: lets the edge follow the full-size photo (guided filter) */
  a: Float32Array;
  b: Float32Array;
  mask: Float32Array;
  /** colours of the subject and of the background, spread out over the edge */
  subject: Float32Array[];
  behind: Float32Array[];
};

/** `small` is the photo at the size of the mask, `mask` is 0…1. */
export function prepareMatte(small: Uint8ClampedArray, mask: Float32Array, w: number, h: number): Matte {
  const n = w * h;
  const grey = new Float32Array(n);
  for (let i = 0; i < n; i++) grey[i] = (small[i * 4] * 0.299 + small[i * 4 + 1] * 0.587 + small[i * 4 + 2] * 0.114) / 255;

  const r = Math.max(2, Math.round(w / 340));
  const eps = 0.0006;
  const times = (x: Float32Array, y: Float32Array) => x.map((v, i) => v * y[i]);
  const mi = blur(grey, w, h, r);
  const mp = blur(mask, w, h, r);
  const ii = blur(times(grey, grey), w, h, r);
  const ip = blur(times(grey, mask), w, h, r);
  const a = new Float32Array(n);
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    a[i] = (ip[i] - mi[i] * mp[i]) / (ii[i] - mi[i] * mi[i] + eps);
    b[i] = mp[i] - a[i] * mi[i];
  }

  const spread = Math.max(6, Math.round(w / 64));
  const weight = blur(mask, w, h, spread);
  const subject: Float32Array[] = [];
  const behind: Float32Array[] = [];
  for (let c = 0; c < 3; c++) {
    const front = new Float32Array(n);
    const back = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = small[i * 4 + c];
      front[i] = v * mask[i];
      back[i] = v * (1 - mask[i]);
    }
    const f = blur(front, w, h, spread);
    const k = blur(back, w, h, spread);
    for (let i = 0; i < n; i++) {
      f[i] /= weight[i] + 1e-4;
      k[i] /= 1 - weight[i] + 1e-4;
    }
    subject.push(f);
    behind.push(k);
  }
  return { w, h, a: blur(a, w, h, r), b: blur(b, w, h, r), mask, subject, behind };
}

/**
 * Fills `data` (the full-size photo, RGBA) with the cut-out: real transparency, and edge colours without a halo of the old background.
 */
export function applyMatte(data: Uint8ClampedArray, width: number, height: number, m: Matte): void {
  const { w, h } = m;
  for (let y = 0; y < height; y++) {
    const fy = Math.max(0, Math.min(h - 1, ((y + 0.5) * h) / height - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(h - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = Math.max(0, Math.min(w - 1, ((x + 0.5) * w) / width - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(w - 1, x0 + 1);
      const tx = fx - x0;
      const i00 = y0 * w + x0, i10 = y0 * w + x1, i01 = y1 * w + x0, i11 = y1 * w + x1;
      const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
      const at = (p: Float32Array) => p[i00] * w00 + p[i10] * w10 + p[i01] * w01 + p[i11] * w11;

      const o = (y * width + x) * 4;
      const plain = at(m.mask);
      const around = Math.max(m.mask[i00], m.mask[i10], m.mask[i01], m.mask[i11]);
      const least = Math.min(m.mask[i00], m.mask[i10], m.mask[i01], m.mask[i11]);
      if (around < 0.02) {
        data[o + 3] = 0;
        continue;
      }
      if (least > 0.98) continue;
      const grey = (data[o] * 0.299 + data[o + 1] * 0.587 + data[o + 2] * 0.114) / 255;
      // The photo decides where the edge runs, but may not stray far from what the AI saw
      const guided = Math.max(plain - 0.35, Math.min(plain + 0.35, at(m.a) * grey + at(m.b)));
      let alpha = guided * 0.6 + plain * 0.4;
      alpha = Math.max(0, Math.min(1, (alpha - 0.04) / 0.92));
      if (alpha > 0 && alpha < 1) {
        for (let c = 0; c < 3; c++) {
          const f = at(m.subject[c]);
          const k = at(m.behind[c]);
          data[o + c] = f + alpha * (data[o + c] - alpha * f - (1 - alpha) * k);
        }
      }
      data[o + 3] = Math.round(alpha * 255);
    }
  }
}

export type Box = { x: number; y: number; w: number; h: number };

/** The smallest box around everything that can be seen. */
export function boundsOf(mask: ArrayLike<number>, w: number, h: number, least: number, step = 1, offset = 0): Box | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (mask[(y * w + x) * step + offset] > least) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Where the picture goes in the result. `ratio` null: exactly the subject with a small margin. `onBottom`: the photo itself cut the subject off there, so it stands on the edge instead of floating. */
export function frameFor(box: Box, ratio: number | null, onBottom = false): { w: number; h: number; dx: number; dy: number } {
  const margin = Math.round(Math.max(box.w, box.h) * (ratio ? 0.1 : 0.04));
  let w = box.w + margin * 2;
  let h = box.h + margin * (onBottom ? 1 : 2);
  if (ratio) {
    if (w / h < ratio) w = Math.round(h * ratio);
    else h = Math.round(w / ratio);
  }
  return { w, h, dx: Math.round((w - box.w) / 2 - box.x), dy: Math.round((onBottom ? h - box.h : (h - box.h) / 2) - box.y) };
}
