import type { Metadata } from "next";
import { ToolPage } from "@/components/tool-page";
import { QrMaker } from "./qr-maker";

export const metadata: Metadata = { title: "QR Code", description: "For a link, a text or your WiFi. It never expires and nobody counts the scans." };

export default function Page() {
  return (
    <ToolPage title="QR Code" text="For a link, a text or your WiFi. It never expires and nobody counts the scans.">
      <QrMaker />
    </ToolPage>
  );
}
