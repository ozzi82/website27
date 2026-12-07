import { describe, expect, it } from "vitest";
import { cmykToHex, hexToCmyk, hexToRgb, rgbToHex } from "../colourCodes";

describe("paint colour codes", () => {
  it("reads and writes RGB", () => {
    expect(rgbToHex({ r: 255, g: 128, b: 0 })).toBe("#ff8000");
    expect(rgbToHex({ r: 300, g: -5, b: 12.4 })).toBe("#ff000c");
    expect(hexToRgb("#1f3a68")).toEqual({ r: 31, g: 58, b: 104 });
    expect(hexToRgb("nonsense")).toEqual({ r: 0, g: 0, b: 0 });
  });

  it("turns CMYK (or CMY with no black) into a screen colour and back", () => {
    expect(cmykToHex({ c: 0, m: 0, y: 0, k: 0 })).toBe("#ffffff");
    expect(cmykToHex({ c: 0, m: 100, y: 100, k: 0 })).toBe("#ff0000");
    expect(cmykToHex({ c: 100, m: 50, y: 0, k: 20 })).toBe("#0066cc");
    expect(cmykToHex({ c: 250, m: -10, y: 0, k: 0 })).toBe("#00ffff");
    expect(hexToCmyk("#0066cc")).toEqual({ c: 100, m: 50, y: 0, k: 20 });
    expect(hexToCmyk("#000000")).toEqual({ c: 0, m: 0, y: 0, k: 100 });
  });
});
