// Finds the subject of a photo with BiRefNet (MIT licence), on this server. Photos stay in memory and are never written anywhere.
import { fork, type ChildProcess } from "node:child_process";
import path from "node:path";
import sharp from "sharp";

export type Quality = "fast" | "fine";
const MODELS: Record<Quality, { file: string; size: number }> = {
  fast: { file: "cutout-512.onnx", size: 512 },
  fine: { file: "cutout-1024.onnx", size: 1024 },
};
const MEAN = [0.485, 0.456, 0.406];
const SPREAD = [0.229, 0.224, 0.225];
/** The helper process stops after this quiet time: its memory is for the other sites again. */
const IDLE = Number(process.env.CUTOUT_IDLE_SECONDS ?? 120) * 1000;
const TOO_LONG = 90_000;
export const MOST_WAITING = 12;

type Answer = { id: number; scores?: Float32Array; error?: string };
// Kept on globalThis so that a reload while developing does not start a second helper
const store = globalThis as unknown as { cutout?: { helper?: ChildProcess; timer?: NodeJS.Timeout; id: number; line: Promise<unknown>; waiting: number } };
const state = (store.cutout ??= { id: 0, line: Promise.resolve(), waiting: 0 });

function helper(): ChildProcess {
  if (state.helper) return state.helper;
  const child = fork(path.join(process.cwd(), "scripts", "cutout-worker.mjs"), { serialization: "advanced", execArgv: [] });
  child.once("exit", () => {
    if (state.helper === child) state.helper = undefined;
  });
  return (state.helper = child);
}
function stop(child: ChildProcess) {
  if (state.helper === child) state.helper = undefined;
  child.kill("SIGKILL");
}

/** Only one question at a time is asked: see `line` below. */
function ask(file: string, size: number, input: Float32Array): Promise<Float32Array> {
  clearTimeout(state.timer);
  const child = helper();
  const id = ++state.id;
  return new Promise<Float32Array>((resolve, reject) => {
    const tooLong = setTimeout(() => (stop(child), finish(new Error("the model took too long"))), TOO_LONG);
    const gone = () => finish(new Error("the helper process stopped"));
    const heard = (a: Answer) => {
      if (a.id === id) finish(a.scores ?? new Error(a.error));
    };
    function finish(result: Float32Array | Error) {
      clearTimeout(tooLong);
      child.off("message", heard).off("exit", gone).off("error", gone);
      state.timer = setTimeout(() => stop(child), IDLE);
      state.timer.unref();
      if (result instanceof Error) reject(result);
      else resolve(result);
    }
    child.on("message", heard).on("exit", gone).on("error", gone);
    child.send({ id, file, size, input }, (e) => e && finish(e));
  });
}

async function run(image: Buffer, quality: Quality): Promise<Buffer> {
  const { file, size } = MODELS[quality];
  const pixels = await sharp(image, { limitInputPixels: 50_000_000 }).rotate().flatten({ background: "#fff" }).toColourspace("srgb").resize(size, size, { fit: "fill" }).raw().toBuffer();
  const input = new Float32Array(3 * size * size);
  for (let i = 0; i < size * size; i++) for (let c = 0; c < 3; c++) input[c * size * size + i] = (pixels[i * 3 + c] / 255 - MEAN[c]) / SPREAD[c];
  const scores = await ask(file, size, input);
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
