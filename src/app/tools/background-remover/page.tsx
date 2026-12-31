import type { Metadata } from "next";
import { ToolPage } from "@/components/tool-page";
import { Remover } from "./remover";

export const metadata: Metadata = { title: "Background Remover", description: "Cut out people, animals and products at full size, free. Change the background, touch up with a brush, save as PNG." };

export default function Page() {
  return (
    <ToolPage title="Background Remover" text="Add a photo and the background is gone. Full size, free, as many as you like.">
      <Remover />
    </ToolPage>
  );
}
