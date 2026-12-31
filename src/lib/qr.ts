export type Wifi = { name: string; password: string; hidden: boolean };

const escape = (s: string) => s.replace(/([\\;,:"])/g, "\\$1");
/** The text that phones understand as "join this network". */
export const wifiText = ({ name, password, hidden }: Wifi) => `WIFI:T:${password ? "WPA" : "nopass"};S:${escape(name)};${password ? `P:${escape(password)};` : ""}${hidden ? "H:true;" : ""};`;

/** "khimya.me" becomes a real link: without https:// some phones only show it as text. */
export const linkText = (s: string) => {
  const t = s.trim();
  return !t || /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`;
};

function brightness(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Cameras need dark squares on a light ground, clearly apart. */
export const canBeScanned = (dark: string, light: string) => (brightness(light) + 0.05) / (brightness(dark) + 0.05) >= 3;
