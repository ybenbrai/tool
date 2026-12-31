import { FileStack, FileType2, GitCompareArrows, ImageDown, KeyRound, Link2, QrCode, Scissors, type LucideIcon } from "lucide-react";

export type Tool = { name: string; text: string; href: string; icon: LucideIcon; words: string };

export const TOOLS: Tool[] = [
  { name: "Background Remover", text: "Cut out a person, animal or product. Put any background behind it.", href: "/tools/background-remover", icon: Scissors, words: "photo image transparent png cut out product portrait" },
  { name: "File Converter", text: "Pictures, PDF, Word and text: from one to the other.", href: "/tools/file-converter", icon: FileType2, words: "pdf docx word png jpg webp txt markdown html convert" },
  { name: "PDF Pages", text: "Join PDFs, and move, turn or remove pages.", href: "/tools/pdf-pages", icon: FileStack, words: "merge split join rotate delete reorder combine extract" },
  { name: "Image Compressor", text: "Make photos smaller for a website or an email.", href: "/tools/image-compressor", icon: ImageDown, words: "resize compress shrink reduce size jpg webp photo" },
  { name: "QR Code", text: "For a link, a text or your WiFi.", href: "/tools/qr-code", icon: QrCode, words: "qr wifi link barcode svg" },
  { name: "Password Generator", text: "Strong passwords, or easy ones made of words.", href: "/tools/password-generator", icon: KeyRound, words: "random secure passphrase secret" },
  { name: "Text Comparator", text: "See exactly what changed between two texts.", href: "/tools/text-comparator", icon: GitCompareArrows, words: "diff compare difference changes" },
  { name: "Useful Websites", text: "A short list of good free websites.", href: "/tools/common-internet-tools", icon: Link2, words: "links internet online list" },
];

export const toolAt = (href: string) => TOOLS.find((t) => t.href === href)!;
