import { tick } from "svelte";
import type { Node } from "@xyflow/svelte";
import { getNodesBounds, getViewportForBounds } from "@xyflow/svelte";
import { getFontEmbedCSS, toBlob, toSvg } from "html-to-image";

type CaptureOptions = NonNullable<Parameters<typeof toBlob>[1]>;

export const MAX_EXPORT_DIMENSION = 8192;
export const DEFAULT_EXPORT_PIXEL_RATIO = 2;
export const DEFAULT_EXPORT_PADDING = 100;
export const DEFAULT_EXPORT_BACKGROUND = "#282c34";

export type ExportFormat = "png" | "svg";

export interface ExportResult {
  format: ExportFormat;
  filename: string;
  width: number;
  height: number;
  pixelRatio: number;
  bytes: number;
}

interface CaptureGeometry {
  imageWidth: number;
  imageHeight: number;
  viewport: { x: number; y: number; zoom: number };
}

let cachedFontEmbedCss: string | null = null;
let fontEmbedCssPromise: Promise<string> | null = null;

/**
 * Compute an adaptive export pixelRatio that targets 2x Retina sharpness
 * while capping the rasterized output's longest axis at `maxDimension` pixels
 * so WebKit/Skia never stalls or OOMs on large multi-column schemas.
 */
export function computeAdaptivePixelRatio(
  width: number,
  height: number,
  maxDimension: number = MAX_EXPORT_DIMENSION,
  baseRatio: number = DEFAULT_EXPORT_PIXEL_RATIO,
): number {
  const safeWidth = Number.isFinite(width) ? Math.max(1, width) : 1;
  const safeHeight = Number.isFinite(height) ? Math.max(1, height) : 1;
  const maxAxis = Math.max(safeWidth, safeHeight);

  if (maxAxis * baseRatio <= maxDimension) {
    return baseRatio;
  }

  const clamped = Math.max(0.5, Math.min(baseRatio, maxDimension / maxAxis));
  return Number(clamped.toFixed(3));
}

/**
 * Return true when a `@font-face` CSS rule either targets Basic Latin
 * (`U+0000-00FF` / `U+0-FF` / `U+0000-007F`) or omits `unicode-range`
 * altogether, skipping non-Latin font subsets (Cyrillic, Greek, Vietnamese, etc.).
 */
export function isLatinFontFaceRule(cssText: string): boolean {
  if (!cssText) return false;
  if (!/unicode-range\s*:/i.test(cssText)) {
    return true;
  }
  return /unicode-range\s*:[^;]*\bu\+0{1,4}\s*-\s*0{0,2}(?:ff|7f)\b/i.test(
    cssText,
  );
}

/**
 * Filter a concatenated stylesheet string down to only `@font-face` blocks
 * covering Basic Latin glyphs.
 */
export function filterLatinFontFaceCss(cssText: string): string {
  const blocks = cssText.match(/@font-face\s*\{[\s\S]*?\}/gi) ?? [];
  return blocks.filter(isLatinFontFaceRule).join("\n");
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result ?? ""));
    reader.onerror = () =>
      reject(reader.error ?? new Error("Failed to read font blob"));
    reader.readAsDataURL(blob);
  });
}

async function collectLatinFontsFromStyleSheets(): Promise<string> {
  if (typeof document === "undefined") return "";
  const matchedRules: { cssText: string; baseHref: string }[] = [];

  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      // Cross-origin stylesheet; handled by html-to-image fallback if needed.
      continue;
    }
    if (!rules) continue;

    for (const rule of Array.from(rules)) {
      if (
        rule.type === CSSRule.FONT_FACE_RULE &&
        isLatinFontFaceRule(rule.cssText)
      ) {
        matchedRules.push({
          cssText: rule.cssText,
          baseHref: sheet.href || window.location.href,
        });
      }
    }
  }

  if (matchedRules.length === 0) return "";

  const inlinedRules = await Promise.all(
    matchedRules.map(async ({ cssText, baseHref }) => {
      const urlMatches = Array.from(cssText.matchAll(/url\(["']?([^"')]+)["']?\)/g));
      let nextCss = cssText;

      for (const match of urlMatches) {
        const rawUrl = match[1];
        if (!rawUrl || rawUrl.startsWith("data:")) continue;
        try {
          const resolvedUrl = new URL(rawUrl, baseHref).href;
          const res = await fetch(resolvedUrl);
          if (!res.ok) continue;
          const dataUrl = await blobToDataUrl(await res.blob());
          nextCss = nextCss.replace(match[0], `url("${dataUrl}")`);
        } catch {
          // Skip font asset that cannot be fetched locally.
        }
      }

      return nextCss;
    }),
  );

  return inlinedRules.join("\n");
}

/**
 * Return cached Basic-Latin `@font-face` CSS so repeated diagram exports avoid
 * re-fetching and re-encoding ~40 unicode-range font subsets or walking every
 * DOM node with `getComputedStyle`.
 */
export async function getCachedLatinFontEmbedCss(
  element: HTMLElement,
): Promise<string> {
  if (cachedFontEmbedCss !== null) {
    return cachedFontEmbedCss;
  }

  if (!fontEmbedCssPromise) {
    fontEmbedCssPromise = (async () => {
      try {
        const sheetFonts = await collectLatinFontsFromStyleSheets();
        if (sheetFonts.trim().length > 0) {
          cachedFontEmbedCss = sheetFonts;
          return sheetFonts;
        }

        const fallbackCss = await getFontEmbedCSS(element);
        const filtered = filterLatinFontFaceCss(fallbackCss) || fallbackCss;
        cachedFontEmbedCss = filtered;
        return filtered;
      } catch {
        // Never permanently cache a transient failure.
        fontEmbedCssPromise = null;
        return "";
      }
    })();
  }

  return fontEmbedCssPromise;
}

/**
 * Flush pending Svelte reactivity and wait two animation frames so loading
 * indicators and toasts actually paint on screen before synchronous DOM cloning.
 */
export async function yieldToPaint(): Promise<void> {
  await tick();
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve());
    });
  });
}

function buildCaptureGeometry(nodes: Node[]): CaptureGeometry {
  const nodesBounds = getNodesBounds(nodes);
  const imageWidth = Math.max(1, Math.ceil(nodesBounds.width + DEFAULT_EXPORT_PADDING * 2));
  const imageHeight = Math.max(1, Math.ceil(nodesBounds.height + DEFAULT_EXPORT_PADDING * 2));
  const viewport = getViewportForBounds(
    nodesBounds,
    imageWidth,
    imageHeight,
    0.1,
    4.0,
    0.1,
  );

  return { imageWidth, imageHeight, viewport };
}

function buildCaptureOptions(
  geometry: CaptureGeometry,
  fontEmbedCSS: string,
  pixelRatio?: number,
): CaptureOptions {
  const { imageWidth, imageHeight, viewport } = geometry;
  return {
    backgroundColor: DEFAULT_EXPORT_BACKGROUND,
    width: imageWidth,
    height: imageHeight,
    style: {
      width: `${imageWidth}px`,
      height: `${imageHeight}px`,
      transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
    },
    filter: (node: HTMLElement) => {
      const cl = node.classList;
      if (!cl) return true;
      return (
        !cl.contains("svelte-flow__controls") &&
        !cl.contains("svelte-flow__minimap") &&
        !cl.contains("svelte-flow__panel")
      );
    },
    ...(fontEmbedCSS ? { fontEmbedCSS } : { skipFonts: true }),
    ...(pixelRatio !== undefined ? { pixelRatio } : {}),
  };
}

function buildFilename(schemaName: string | undefined, ext: ExportFormat): string {
  const baseName = schemaName?.trim() || "schema";
  return `strata-${baseName}-${Date.now()}.${ext}`;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
}

function svgDataUrlToBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx === -1) {
    throw new Error("Invalid SVG data URL returned by renderer.");
  }

  const header = dataUrl.slice(0, commaIdx);
  const payload = dataUrl.slice(commaIdx + 1);
  const svgMarkup = header.includes(";base64")
    ? atob(payload)
    : decodeURIComponent(payload);

  return new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
}

/**
 * Export the diagram viewport as a binary PNG blob using adaptive Retina scaling
 * capped at 8192px per axis and cached Latin-only fonts.
 */
export async function exportDiagramPng(
  element: HTMLElement,
  nodes: Node[],
  schemaName?: string,
): Promise<ExportResult> {
  const geometry = buildCaptureGeometry(nodes);
  const pixelRatio = computeAdaptivePixelRatio(
    geometry.imageWidth,
    geometry.imageHeight,
  );
  const fontEmbedCSS = await getCachedLatinFontEmbedCss(element);
  const options = buildCaptureOptions(geometry, fontEmbedCSS, pixelRatio);

  const blob = await toBlob(element, options);
  if (!blob) {
    throw new Error("Canvas serialization returned an empty image blob.");
  }

  const filename = buildFilename(schemaName, "png");
  triggerBlobDownload(blob, filename);

  return {
    format: "png",
    filename,
    width: Math.round(geometry.imageWidth * pixelRatio),
    height: Math.round(geometry.imageHeight * pixelRatio),
    pixelRatio,
    bytes: blob.size,
  };
}

/**
 * Export the diagram viewport as a crisp infinite-zoom SVG vector file.
 */
export async function exportDiagramSvg(
  element: HTMLElement,
  nodes: Node[],
  schemaName?: string,
): Promise<ExportResult> {
  const geometry = buildCaptureGeometry(nodes);
  const fontEmbedCSS = await getCachedLatinFontEmbedCss(element);
  const options = buildCaptureOptions(geometry, fontEmbedCSS);

  const svgDataUrl = await toSvg(element, options);
  const blob = svgDataUrlToBlob(svgDataUrl);

  const filename = buildFilename(schemaName, "svg");
  triggerBlobDownload(blob, filename);

  return {
    format: "svg",
    filename,
    width: geometry.imageWidth,
    height: geometry.imageHeight,
    pixelRatio: 1,
    bytes: blob.size,
  };
}
