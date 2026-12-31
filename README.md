# Swiss Army Tools

Small tools for photos, PDF and text that just work. Free, without an account. Live at https://tool.khimya.me

![Background remover](docs/background-remover.png)

| Tool | What it does |
|---|---|
| Background Remover | cuts out people, animals and products at full size; before/after, brush, new background, shadow, crop, many photos at once |
| File Converter | JPG, PNG, WebP, PDF, Word, Markdown, text and web pages, from one to the other |
| PDF Pages | joins PDFs and photos; moves, turns and removes pages |
| Image Compressor | makes photos smaller, one or many |
| QR Code | link, text or WiFi, as PNG or SVG |
| Password Generator | random characters or easy words |
| Text Comparator | shows what changed, also between Word and PDF files |
| Useful Websites | a short list |

| | |
|---|---|
| ![All tools](docs/home.png) | ![New background](docs/new-background.png) |
| ![Text comparator](docs/text-comparator.png) | |

## Privacy

Everything happens in the browser, except finding the outline of a photo. For that, a small copy (at most 1024 × 1024)
goes to this server, is looked at in memory and forgotten. No outside service is used.

## How the background remover works

1. The browser sends a small copy. `src/lib/server/cutout.ts` runs [BiRefNet](https://github.com/ZhengPeng7/BiRefNet) on the processor:
   first a quick version (about 2 seconds), then a finer one (about 10) that quietly takes its place.
2. The browser lays that outline over the full photo (`src/lib/cutout/matte.ts`): the edge follows the real pixels, and the colour of the old background is taken out of hair and fur.

One photo is worked on at a time. The models run in a helper process (`scripts/cutout-worker.mjs`) that stops after 2 quiet minutes, so its memory is free again. `CUTOUT_THREADS` sets how many processor threads it may use (6).

## Run it

```bash
npm install
npm run models   # fetches the two AI models, 415 MB, once
npm run dev      # http://localhost:3000
npm run check    # types, lint and tests
```

`Dockerfile` builds everything for a server. It needs about 4 GB of free memory while the background remover works.

## Thanks to

BiRefNet models by [onnx-community](https://huggingface.co/onnx-community/BiRefNet_lite-ONNX) and [studioludens](https://huggingface.co/studioludens/birefnet-lite-512) (MIT),
Noto Sans (OFL), the EFF word list (CC BY 3.0 US), and example photos from Unsplash.
