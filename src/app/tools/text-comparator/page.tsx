import type { Metadata } from "next";
import { ToolPage } from "@/components/tool-page";
import { Comparator } from "./comparator";

export const metadata: Metadata = { title: "Text Comparator", description: "See exactly what changed between two texts or documents. Everything stays on your device." };

export default function Page() {
  return (
    <ToolPage title="Text Comparator" text="See exactly what changed between two texts or documents. Everything stays on your device.">
      <Comparator />
    </ToolPage>
  );
}
