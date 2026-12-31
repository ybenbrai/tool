import type { Metadata } from "next";
import { ToolPage } from "@/components/tool-page";
import { PdfPages } from "./pdf-pages";

export const metadata: Metadata = { title: "PDF Pages", description: "Join PDFs and photos, then move, turn or remove pages. Your files stay on your device." };

export default function Page() {
  return (
    <ToolPage title="PDF Pages" text="Join PDFs and photos, then move, turn or remove pages. Your files stay on your device.">
      <PdfPages />
    </ToolPage>
  );
}
