import type { Metadata } from "next";
import { ToolPage } from "@/components/tool-page";
import { Converter } from "./converter";

export const metadata: Metadata = { title: "File Converter", description: "Pictures, PDF, Word, Markdown and text, from one to the other. Your files stay on your device." };

export default function Page() {
  return (
    <ToolPage title="File Converter" text="Pictures, PDF, Word, Markdown and text, from one to the other. Your files stay on your device." narrow>
      <Converter />
    </ToolPage>
  );
}
