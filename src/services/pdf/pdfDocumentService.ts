import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import type { PdfOutlineItem } from '../../types/folio';
import { selectEvictionKeys } from './pageWindowPlanner';

pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

export class PasswordRequiredError extends Error {
  public readonly incorrectPassword: boolean;
  constructor(incorrectPassword = false) {
    super(incorrectPassword ? 'Incorrect password for this PDF.' : 'This PDF is password-protected.');
    this.name = 'PasswordRequiredError';
    this.incorrectPassword = incorrectPassword;
  }
}

export class InvalidPdfError extends Error {
  constructor(message = 'This PDF appears damaged or uses an unsupported structure.') {
    super(message);
    this.name = 'InvalidPdfError';
  }
}

export interface ParsedPdfMetadata {
  pageCount: number;
  title?: string;
  author?: string;
  description?: string;
}

export interface RenderedPageResult {
  pageNumber: number;
  dataUrl: string;
  width: number;
  height: number;
  scaleKey: string;
  hasTextLayer: boolean;
}

export interface TextSpanBox {
  str: string;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
}

export async function openPdfProxy(
  blob: Blob,
  password?: string
): Promise<PDFDocumentProxy> {
  const data = new Uint8Array(await blob.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({
    data,
    password,
    useSystemFonts: true,
  });

  try {
    return await loadingTask.promise;
  } catch (err: unknown) {
    const errorObj = err as { name?: string; code?: number; message?: string };
    if (errorObj?.name === 'PasswordException') {
      const wrong = errorObj.code === 2;
      throw new PasswordRequiredError(wrong);
    }
    throw new InvalidPdfError(errorObj?.message || 'Unable to parse PDF document.');
  }
}

export async function extractPdfMetadata(proxy: PDFDocumentProxy): Promise<ParsedPdfMetadata> {
  const pageCount = proxy.numPages;
  try {
    const meta = await proxy.getMetadata();
    const info = (meta?.info ?? {}) as Record<string, unknown>;
    const rawTitle = typeof info.Title === 'string' ? info.Title.trim() : '';
    const rawAuthor = typeof info.Author === 'string' ? info.Author.trim() : '';
    const rawSubject = typeof info.Subject === 'string' ? info.Subject.trim() : '';
    return {
      pageCount,
      title: rawTitle || undefined,
      author: rawAuthor || undefined,
      description: rawSubject || undefined,
    };
  } catch {
    return { pageCount };
  }
}

export async function renderCoverBlob(proxy: PDFDocumentProxy): Promise<Blob | undefined> {
  try {
    const page = await proxy.getPage(1);
    const viewport = page.getViewport({ scale: 1 });
    const targetWidth = 420;
    const scale = targetWidth / Math.max(1, viewport.width);
    const scaled = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(scaled.width));
    canvas.height = Math.max(1, Math.round(scaled.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport: scaled, canvas }).promise;
    page.cleanup();

    return await new Promise<Blob | undefined>((resolve) => {
      canvas.toBlob(
        (b) => {
          canvas.width = 0;
          canvas.height = 0;
          resolve(b ?? undefined);
        },
        'image/webp',
        0.86
      );
    });
  } catch {
    return undefined;
  }
}

export async function extractPdfOutline(proxy: PDFDocumentProxy): Promise<PdfOutlineItem[]> {
  try {
    const rawOutline = await proxy.getOutline();
    if (!rawOutline || rawOutline.length === 0) return [];

    const resolveDestPage = async (dest: unknown): Promise<number> => {
      try {
        let resolvedDest = dest;
        if (typeof dest === 'string') {
          resolvedDest = await proxy.getDestination(dest);
        }
        if (Array.isArray(resolvedDest) && resolvedDest[0]) {
          const pageIndex = await proxy.getPageIndex(resolvedDest[0]);
          return pageIndex + 1;
        }
      } catch {
        // Fallback to page 1
      }
      return 1;
    };

    const convert = async (
      items: Array<{ title: string; dest: unknown; items?: unknown[] }>
    ): Promise<PdfOutlineItem[]> => {
      const out: PdfOutlineItem[] = [];
      for (const item of items) {
        const pageNumber = await resolveDestPage(item.dest);
        const children =
          Array.isArray(item.items) && item.items.length > 0
            ? await convert(item.items as Array<{ title: string; dest: unknown; items?: unknown[] }>)
            : undefined;
        out.push({
          title: item.title || `Page ${pageNumber}`,
          pageNumber,
          items: children,
        });
      }
      return out;
    };

    return await convert(rawOutline as Array<{ title: string; dest: unknown; items?: unknown[] }>);
  } catch {
    return [];
  }
}

export async function extractPageText(proxy: PDFDocumentProxy, pageNumber: number): Promise<string> {
  const page = await proxy.getPage(pageNumber);
  try {
    const content = await page.getTextContent();
    const parts: string[] = [];
    for (const item of content.items) {
      if ('str' in item && typeof item.str === 'string') {
        parts.push(item.str);
      }
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  } finally {
    page.cleanup();
  }
}

export async function extractPageTextBoxes(
  proxy: PDFDocumentProxy,
  pageNumber: number
): Promise<TextSpanBox[]> {
  const page = await proxy.getPage(pageNumber);
  try {
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const boxes: TextSpanBox[] = [];
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
      const fontHeight = Math.hypot(tx[2], tx[3]) || Math.abs(item.height) || 12;
      const x = tx[4];
      const y = tx[5] - fontHeight;
      const w = Math.max(4, item.width * (viewport.scale || 1));
      boxes.push({
        str: item.str,
        xPct: Math.max(0, Math.min(100, (x / viewport.width) * 100)),
        yPct: Math.max(0, Math.min(100, (y / viewport.height) * 100)),
        wPct: Math.max(0.5, Math.min(100, (w / viewport.width) * 100)),
        hPct: Math.max(1, Math.min(100, ((fontHeight * 1.15) / viewport.height) * 100)),
      });
    }
    return boxes;
  } finally {
    page.cleanup();
  }
}

/**
 * Bounded LRU page renderer that renders visible pages first, keeps a small rolling window,
 * cancels stale tasks, and releases off-window resources.
 */
export class PdfPageRenderer {
  private proxy: PDFDocumentProxy;
  private cache = new Map<string, RenderedPageResult>();
  private accessOrder: string[] = [];
  private activeTasks = new Map<string, RenderTask>();
  private maxCacheEntries: number;

  constructor(proxy: PDFDocumentProxy, maxCacheEntries = 14) {
    this.proxy = proxy;
    this.maxCacheEntries = maxCacheEntries;
  }

  public async getPageDimensions(pageNumber: number): Promise<{ width: number; height: number }> {
    const page = await this.proxy.getPage(pageNumber);
    const vp = page.getViewport({ scale: 1 });
    return { width: vp.width, height: vp.height };
  }

  public getCached(pageNumber: number, scaleKey: string): RenderedPageResult | undefined {
    const key = `${pageNumber}:${scaleKey}`;
    const hit = this.cache.get(key);
    if (hit) {
      this.touch(key);
    }
    return hit;
  }

  private touch(key: string) {
    const idx = this.accessOrder.indexOf(key);
    if (idx !== -1) this.accessOrder.splice(idx, 1);
    this.accessOrder.push(key);
  }

  public pruneOutsidePages(retainPages: number[], scaleKey: string) {
    const protectedKeys = new Set(retainPages.map((p) => `${p}:${scaleKey}`));
    const evict = selectEvictionKeys(this.accessOrder, this.maxCacheEntries, protectedKeys);
    for (const key of evict) {
      this.cache.delete(key);
      const idx = this.accessOrder.indexOf(key);
      if (idx !== -1) this.accessOrder.splice(idx, 1);
    }
  }

  public async renderPage(
    pageNumber: number,
    renderScale: number,
    scaleKey: string
  ): Promise<RenderedPageResult> {
    const key = `${pageNumber}:${scaleKey}`;
    const existing = this.cache.get(key);
    if (existing) {
      this.touch(key);
      return existing;
    }

    const page = await this.proxy.getPage(pageNumber);
    const viewport = page.getViewport({ scale: renderScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const task = page.render({ canvasContext: ctx, viewport, canvas });
    this.activeTasks.set(key, task);

    try {
      await task.promise;
    } finally {
      this.activeTasks.delete(key);
    }

    let hasTextLayer = false;
    try {
      const tc = await page.getTextContent();
      hasTextLayer = tc.items.some((it) => 'str' in it && it.str.trim().length > 0);
    } catch {
      hasTextLayer = false;
    }

    const dataUrl = canvas.toDataURL('image/png');
    canvas.width = 0;
    canvas.height = 0;
    page.cleanup();

    const result: RenderedPageResult = {
      pageNumber,
      dataUrl,
      width: Math.round(viewport.width),
      height: Math.round(viewport.height),
      scaleKey,
      hasTextLayer,
    };

    this.cache.set(key, result);
    this.touch(key);

    if (this.accessOrder.length > this.maxCacheEntries) {
      const oldest = this.accessOrder.shift();
      if (oldest && oldest !== key) {
        this.cache.delete(oldest);
      }
    }

    return result;
  }

  public async renderThumbnail(pageNumber: number, widthPx = 150): Promise<string> {
    const cacheKey = `thumb:${pageNumber}:${widthPx}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached.dataUrl;

    const page = await this.proxy.getPage(pageNumber);
    const baseVp = page.getViewport({ scale: 1 });
    const scale = widthPx / Math.max(1, baseVp.width);
    const vp = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(vp.width));
    canvas.height = Math.max(1, Math.round(vp.height));
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return '';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
    const url = canvas.toDataURL('image/jpeg', 0.78);
    canvas.width = 0;
    canvas.height = 0;
    page.cleanup();

    this.cache.set(cacheKey, {
      pageNumber,
      dataUrl: url,
      width: Math.round(vp.width),
      height: Math.round(vp.height),
      scaleKey: `thumb-${widthPx}`,
      hasTextLayer: false,
    });
    this.touch(cacheKey);
    return url;
  }

  public destroy() {
    for (const task of this.activeTasks.values()) {
      try {
        task.cancel();
      } catch {
        // ignore cancel failure
      }
    }
    this.activeTasks.clear();
    this.cache.clear();
    this.accessOrder = [];
  }
}
