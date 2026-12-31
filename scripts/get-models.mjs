// Fetches the two background-remover models (BiRefNet, MIT licence) before a build. Files that are already here are kept.
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const MODELS = [
  { file: "cutout-512.onnx", sum: "1cb0fb360dadd15af77c639085d77a9df67db0c64315560c3de005f676345ac2", url: "https://huggingface.co/studioludens/birefnet-lite-512/resolve/962e67969ec6acec9c19fab76acee4f5e22e990c/onnx/model.onnx" },
  { file: "cutout-1024.onnx", sum: "5600024376f572a557870a5eb0afb1e5961636bef4e1e22132025467d0f03333", url: "https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/de15b22ba131738a16dff04aab8bdf8dc32e3ac1/onnx/model.onnx" },
];

const sumOf = async (path) => {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
};

mkdirSync("models", { recursive: true });
await Promise.all(
  MODELS.map(async ({ file, sum, url }) => {
    const path = `models/${file}`;
    if (existsSync(path) && (await sumOf(path)) === sum) return console.log(`${file} is here`);
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`answer ${res.status}`);
        await pipeline(Readable.fromWeb(res.body), createWriteStream(`${path}.part`));
        if ((await sumOf(`${path}.part`)) !== sum) throw new Error("the file is not what we expect");
        renameSync(`${path}.part`, path);
        return console.log(`${file} fetched`);
      } catch (e) {
        rmSync(`${path}.part`, { force: true });
        if (attempt === 4) throw new Error(`${file}: ${e.message}`);
        await new Promise((r) => setTimeout(r, attempt * 5000));
      }
    }
  }),
);
