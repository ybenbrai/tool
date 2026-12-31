"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Download } from "lucide-react";
import { Alert, Button, Choice, field, Input, Panel, Switch } from "@/components/ui";
import { save } from "@/lib/files";
import { canBeScanned, linkText, wifiText } from "@/lib/qr";
import { cn } from "@/lib/utils";

export function QrMaker() {
  const [kind, setKind] = useState<"link" | "text" | "wifi">("link");
  const [link, setLink] = useState("");
  const [text, setText] = useState("");
  const [wifi, setWifi] = useState({ name: "", password: "", hidden: false });
  const [dark, setDark] = useState("#111827");
  const [light, setLight] = useState("#ffffff");
  const [svg, setSvg] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const content = kind === "link" ? linkText(link) : kind === "text" ? text : wifi.name ? wifiText(wifi) : "";
  const options = { errorCorrectionLevel: "M" as const, margin: 3, color: { dark, light } };

  useEffect(() => {
    let wanted = true;
    if (!content) return void (setSvg(null), setProblem(null));
    QRCode.toString(content, { ...options, type: "svg" }).then(
      (s) => wanted && (setSvg(s), setProblem(null)),
      () => wanted && (setSvg(null), setProblem("This text is too long for a QR code.")),
    );
    return () => {
      wanted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content, dark, light]);

  async function png() {
    const canvas = document.createElement("canvas");
    await QRCode.toCanvas(canvas, content, { ...options, width: 1200 });
    canvas.toBlob((b) => b && save(b, "qr-code.png"));
  }

  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_22rem]">
      <Panel>
        <Choice label="What is it for" value={kind} onChange={setKind} options={[{ value: "link", label: "Link" }, { value: "text", label: "Text" }, { value: "wifi", label: "WiFi" }]} />
        <div className="mt-4 flex flex-col gap-4">
          {kind === "link" ? <label className="text-sm font-medium">Link<Input type="url" inputMode="url" className="mt-1.5" placeholder="khimya.me" value={link} onChange={(e) => setLink(e.target.value)} /></label> : null}
          {kind === "text" ? <label className="text-sm font-medium">Text<textarea className={cn(field, "mt-1.5 min-h-32 py-2.5")} dir="auto" value={text} onChange={(e) => setText(e.target.value)} /></label> : null}
          {kind === "wifi" ? (
            <>
              <label className="text-sm font-medium">Name of the network<Input className="mt-1.5" autoComplete="off" value={wifi.name} onChange={(e) => setWifi({ ...wifi, name: e.target.value })} /></label>
              <label className="text-sm font-medium">Password<Input className="mt-1.5 font-mono" autoComplete="off" value={wifi.password} onChange={(e) => setWifi({ ...wifi, password: e.target.value })} placeholder="Leave empty for an open network" /></label>
              <Switch checked={wifi.hidden} onChange={(hidden) => setWifi({ ...wifi, hidden })}>Hidden network</Switch>
            </>
          ) : null}
          <div className="flex flex-wrap gap-5">
            {([["Squares", dark, setDark], ["Ground", light, setLight]] as const).map(([label, value, set]) => (
              <label key={label} className="flex items-center gap-2 text-sm font-medium"><input type="color" value={value} onChange={(e) => set(e.target.value)} className="h-11 w-14 cursor-pointer rounded-lg border bg-card p-1" />{label}</label>
            ))}
          </div>
          {!canBeScanned(dark, light) ? <Alert>Phones may not be able to read these colours. Take dark squares on a light ground.</Alert> : null}
          {problem ? <Alert>{problem}</Alert> : null}
        </div>
      </Panel>
      <Panel className="flex flex-col gap-3">
        {svg ? <div data-testid="qr" role="img" aria-label={`QR code for ${kind === "wifi" ? wifi.name : content}`} className="rise overflow-hidden rounded-xl border [&_svg]:block [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="flex aspect-square items-center justify-center rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Your QR code appears here</div>}
        <Button look="main" size="big" disabled={!svg} onClick={png}><Download />PNG</Button>
        <Button disabled={!svg} onClick={() => svg && save(new Blob([svg], { type: "image/svg+xml" }), "qr-code.svg")}><Download />SVG, for print</Button>
      </Panel>
    </div>
  );
}
