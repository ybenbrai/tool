// Finds the subject of a photo with BiRefNet (MIT licence), on this server. Photos stay in memory and are never written anywhere.
import path from "node:path";
import sharp from "sharp";
import type { InferenceSession } from "onnxruntime-node";

export type Quality = "fast" | "fine";
const MODELS: Record<Quality, { file: string; size: number }> = {
  fast: { file: "cutout-512.onnx", size: 512 },
  fine: { file: "cutout-1024.onnx", size: 1024 },
};
const MEAN = [0.485, 0.456, 0.406];
const SPREAD = [0.229, 0.224, 0.225];
const IDLE = 15 * 60_000;
export const MOST_WAITING = 12;

type Loaded = { session: Promise<InferenceSession>; timer?: NodeJS.Timeout };
// Kept on globalThis so that a reload while developing does not load a model twice
const store = globalThis as unknown as { cutout?: { models: Partial<Record<Quality, Loaded>>; line: Promise<unknown>; waiting: number } };
const state = (store.cutout ??= { models: {}, line: Promise.resolve(), waiting: 0 });

async function sessionFor(quality: Quality) {
  let loaded = state.models[quality];
  if (!loaded) {
    const session = import("onnxruntime-node").then((ort) =>
      ort.InferenceSession.create(path.join(process.cwd(), "models", MODELS[quality].file), {
        // the server runs other sites too: leave them some room
        intraOpNumThreads: Number(process.env.CUTOUT_THREADS ?? 6),
        graphOptimizationLevel: "all",
      }),
    );
    loaded = state.models[quality] = { session };
    session.catch(() => delete state.models[quality]);
  }
  clearTimeout(loaded.timer);
  const mine = loaded;
  loaded.timer = setTimeout(() => {
    if (state.models[quality] !== mine) return;
    delete state.models[quality];
    // after the photo that may still be busy
    state.line = state.line.then(async () => (await mine.session).release()).catch(() => {});
  }, IDLE);
  loaded.timer.unref();
  return loaded.session;
}

async function run(image: Buffer, quality: Quality): Promise<Buffer> {
  const { size } = MODELS[quality];
  const pixels = await sharp(image, { limitInputPixels: 50_000_000 }).rotate().flatten({ background: "#fff" }).toColourspace("srgb").resize(size, size, { fit: "fill" }).raw().toBuffer();
  const input = new Float32Array(3 * size * size);
  for (let i = 0; i < size * size; i++) for (let c = 0; c < 3; c++) input[c * size * size + i] = (pixels[i * 3 + c] / 255 - MEAN[c]) / SPREAD[c];
  const session = await sessionFor(quality);
  const { Tensor } = await import("onnxruntime-node");
  const result = await session.run({ [session.inputNames[0]]: new Tensor("float32", input, [1, 3, size, size]) });
  const scores = result[session.outputNames[session.outputNames.length - 1]].data as Float32Array;
  const mask = Buffer.alloc(size * size);
  for (let i = 0; i < mask.length; i++) mask[i] = Math.round(255 / (1 + Math.exp(-scores[i])));
  return sharp(mask, { raw: { width: size, height: size, channels: 1 } }).png({ compressionLevel: 6 }).toBuffer();
}

/** One photo at a time; the others wait in line. A grey picture comes back: white is the subject. */
export async function findSubject(image: Buffer, quality: Quality, stillWanted: () => boolean): Promise<Buffer | null> {
  if (state.waiting >= MOST_WAITING) throw new Error("busy");
  state.waiting++;
  const turn = state.line.then(() => (stillWanted() ? run(image, quality) : null));
  state.line = turn.catch(() => {});
  try {
    return await turn;
  } finally {
    state.waiting--;
  }
}
