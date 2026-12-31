// The AI model runs in this helper process. Ending it is the only sure way to give all its memory back to the server.
import path from "node:path";
import { InferenceSession, Tensor } from "onnxruntime-node";

const sessions = {};
function sessionFor(file) {
  sessions[file] ??= InferenceSession.create(path.join(process.cwd(), "models", file), {
    // the server runs other sites too: leave them some room
    intraOpNumThreads: Number(process.env.CUTOUT_THREADS ?? 6),
    graphOptimizationLevel: "all",
    // without these two it keeps many gigabytes between photos
    enableCpuMemArena: false,
    enableMemPattern: false,
  });
  return sessions[file];
}

process.on("message", async ({ id, file, size, input }) => {
  try {
    const session = await sessionFor(file);
    const result = await session.run({ [session.inputNames[0]]: new Tensor("float32", input, [1, 3, size, size]) });
    process.send({ id, scores: result[session.outputNames[session.outputNames.length - 1]].data });
  } catch (e) {
    delete sessions[file];
    process.send({ id, error: String(e) });
  }
});
// never outlive the site
process.on("disconnect", () => process.exit());
