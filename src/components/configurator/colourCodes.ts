/**
 * A paint colour typed as a code (owner, 2026-12-07: "the option of CMY or RGB code for the color"). For the screen
 * only: a CMYK value becomes the nearest screen colour by the usual simple formula, so the 3D view shows the idea
 * of the colour; it is not a colour proof.
 */
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
const two = (n: number) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, "0");

export type Rgb = { r: number; g: number; b: number };
export type Cmyk = { c: number; m: number; y: number; k: number };

export const rgbToHex = ({ r, g, b }: Rgb): string => `#${two(r)}${two(g)}${two(b)}`;

/** "#aabbcc" as RGB; black when it is not a colour. */
export function hexToRgb(hex: string): Rgb {
  const h = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-f]{6}$/i.test(h)) return { r: 0, g: 0, b: 0 };
  return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
}

/** CMYK in percent (K may stay 0 for a plain CMY value) as a screen colour. */
export function cmykToHex({ c, m, y, k }: Cmyk): string {
  const f = (v: number) => 255 * (1 - clamp(v, 0, 100) / 100) * (1 - clamp(k, 0, 100) / 100);
  return rgbToHex({ r: f(c), g: f(m), b: f(y) });
}

/** A screen colour as CMYK in whole percent (with as much black as it can carry). */
export function hexToCmyk(hex: string): Cmyk {
  const rgb = hexToRgb(hex);
  const [r, g, b] = [rgb.r / 255, rgb.g / 255, rgb.b / 255];
  const k = 1 - Math.max(r, g, b);
  if (k >= 1) return { c: 0, m: 0, y: 0, k: 100 };
  const p = (v: number) => Math.round(((1 - v - k) / (1 - k)) * 100);
  return { c: p(r), m: p(g), y: p(b), k: Math.round(k * 100) };
}
