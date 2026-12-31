import type { Metadata } from "next";
import { ToolPage } from "@/components/tool-page";
import { Compressor } from "./compressor";

export const metadata: Metadata = { title: "Image Compressor", description: "Make photos smaller for a website or an email. Your photos stay on your device." };

export default function Page() {
  return (
    <ToolPage title="Image Compressor" text="Make photos smaller for a website or an email. Your photos stay on your device.">
      <Compressor />
    </ToolPage>
  );
}
