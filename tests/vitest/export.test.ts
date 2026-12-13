import { describe, expect, it } from "vitest";
import {
  computeAdaptivePixelRatio,
  filterLatinFontFaceCss,
  isLatinFontFaceRule,
  MAX_EXPORT_DIMENSION,
} from "#lib/services/exportDiagram";

describe("exportDiagram helpers", () => {
  it("keeps 2x Retina ratio for normal and medium schemas within 8192px", () => {
    expect(computeAdaptivePixelRatio(1920, 1080)).toBe(2);
    expect(computeAdaptivePixelRatio(4096, 3000)).toBe(2);
  });

  it("caps pixelRatio so longest axis does not exceed MAX_EXPORT_DIMENSION", () => {
    const ratio = computeAdaptivePixelRatio(2400, 6000);
    expect(ratio).toBeLessThan(2);
    expect(ratio).toBeCloseTo(MAX_EXPORT_DIMENSION / 6000, 2);
    expect(Math.round(6000 * ratio)).toBeLessThanOrEqual(MAX_EXPORT_DIMENSION);

    const megaRatio = computeAdaptivePixelRatio(12000, 3000);
    expect(megaRatio).toBeCloseTo(MAX_EXPORT_DIMENSION / 12000, 2);
    expect(megaRatio).toBeGreaterThanOrEqual(0.5);
  });

  it("clamps oversized axes at the 0.5x safety floor", () => {
    expect(computeAdaptivePixelRatio(25000, 4000)).toBe(0.5);
  });

  it("keeps Basic Latin and un-subsetted @font-face rules while filtering non-Latin subsets", () => {
    const basicLatinUpper =
      '@font-face { font-family: "Inter Variable"; src: url(/inter-latin.woff2); unicode-range: U+0000-00FF, U+0131; }';
    const basicLatinNormalized =
      '@font-face { font-family: "Inter Variable"; src: url(/inter-latin.woff2); unicode-range: u+0-ff, u+131; }';
    const ascii7F =
      '@font-face { font-family: "JetBrains Mono"; src: url(/jb.woff2); unicode-range: U+0000-007F; }';
    const unsubsetted =
      '@font-face { font-family: "Custom"; src: url(/custom.woff2); }';
    const cyrillic =
      '@font-face { font-family: "Inter Variable"; src: url(/inter-cyr.woff2); unicode-range: U+0301, U+0400-045F; }';
    const vietnamese =
      '@font-face { font-family: "Inter Variable"; src: url(/inter-vi.woff2); unicode-range: U+0102-0103, U+1EA0-1EF9; }';

    expect(isLatinFontFaceRule(basicLatinUpper)).toBe(true);
    expect(isLatinFontFaceRule(basicLatinNormalized)).toBe(true);
    expect(isLatinFontFaceRule(ascii7F)).toBe(true);
    expect(isLatinFontFaceRule(unsubsetted)).toBe(true);
    expect(isLatinFontFaceRule(cyrillic)).toBe(false);
    expect(isLatinFontFaceRule(vietnamese)).toBe(false);

    const combined = [cyrillic, basicLatinNormalized, vietnamese, ascii7F].join("\n");
    const filtered = filterLatinFontFaceCss(combined);
    expect(filtered).toContain("inter-latin.woff2");
    expect(filtered).toContain("jb.woff2");
    expect(filtered).not.toContain("inter-cyr.woff2");
    expect(filtered).not.toContain("inter-vi.woff2");
  });
});
