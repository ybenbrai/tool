import type { Metadata } from "next";
import { ToolPage } from "@/components/tool-page";
import { PasswordMaker } from "./password-maker";

export const metadata: Metadata = { title: "Password Generator", description: "Made on your device and never sent anywhere." };

export default function Page() {
  return (
    <ToolPage title="Password Generator" text="Made on your device and never sent anywhere." narrow>
      <PasswordMaker />
    </ToolPage>
  );
}
