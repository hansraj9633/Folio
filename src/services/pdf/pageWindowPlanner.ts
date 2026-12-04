import type { FitMode, LayoutMode } from '../../types/folio';

export interface PageRenderPlan {
  visiblePages: number[];
  prefetchPages: number[];
  retainPages: number[];
}

/**
 * Computes which 1-based pages should be visible, prefetched, and retained in memory.
 * Guarantees bounded memory even for 1,000–2,000+ page documents.
 */
export function computePageWindow(params: {
  currentPage: number;
  totalPages: number;
  layoutMode: 'single' | 'double';
  showCover?: boolean;
  prefetchBefore?: number;
  prefetchAfter?: number;
}): PageRenderPlan {
  const {
    currentPage,
    totalPages,
    layoutMode,
    showCover = true,
    prefetchBefore = 2,
    prefetchAfter = 3,
  } = params;

  if (totalPages <= 0) {
    return { visiblePages: [], prefetchPages: [], retainPages: [] };
  }

  const clamped = Math.max(1, Math.min(totalPages, Math.floor(currentPage)));
  const visiblePages = computeVisibleSpreadPages(clamped, totalPages, layoutMode, showCover);

  const minVisible = visiblePages[0];
  const maxVisible = visiblePages[visiblePages.length - 1];

  const start = Math.max(1, minVisible - prefetchBefore);
  const end = Math.min(totalPages, maxVisible + prefetchAfter);

  const retainPages: number[] = [];
  const prefetchPages: number[] = [];

  for (let p = start; p <= end; p++) {
    retainPages.push(p);
    if (!visiblePages.includes(p)) {
      prefetchPages.push(p);
    }
  }

  return { visiblePages, prefetchPages, retainPages };
}

/**
 * Computes the 1-based page numbers shown in the current spread.
 * When showCover is true in double-page mode:
 * - Page 1 is displayed solo as the front cover.
 * - Subsequent pages pair as [2, 3], [4, 5], etc.
 */
export function computeVisibleSpreadPages(
  currentPage: number,
  totalPages: number,
  layoutMode: 'single' | 'double',
  showCover = true
): number[] {
  if (totalPages <= 0) return [];
  const p = Math.max(1, Math.min(totalPages, Math.floor(currentPage)));

  if (layoutMode === 'single') {
    return [p];
  }

  if (showCover) {
    if (p === 1) return [1];
    const left = p % 2 === 0 ? p : p - 1;
    const right = left + 1;
    return right <= totalPages ? [left, right] : [left];
  }

  const left = p % 2 === 1 ? p : p - 1;
  const right = left + 1;
  return right <= totalPages ? [left, right] : [left];
}

export function resolveEffectiveLayout(
  layoutMode: LayoutMode,
  viewportWidth: number
): 'single' | 'double' {
  if (layoutMode === 'single') return 'single';
  if (layoutMode === 'double') return viewportWidth >= 640 ? 'double' : 'single';
  return viewportWidth >= 900 ? 'double' : 'single';
}

/**
 * Caps device pixel ratio and computes target render scale to prevent oversized canvases.
 */
export function computeRenderScale(params: {
  pageWidthPts: number;
  pageHeightPts: number;
  targetWidthPx: number;
  targetHeightPx: number;
  zoom: number;
  fitMode: FitMode;
  devicePixelRatio?: number;
  maxDpr?: number;
  maxCanvasDimension?: number;
}): { cssWidth: number; cssHeight: number; renderScale: number; dpr: number } {
  const {
    pageWidthPts,
    pageHeightPts,
    targetWidthPx,
    targetHeightPx,
    zoom,
    fitMode,
    devicePixelRatio = 1,
    maxDpr = 2,
    maxCanvasDimension = 2600,
  } = params;

  const safeW = Math.max(1, pageWidthPts);
  const safeH = Math.max(1, pageHeightPts);
  const safeZoom = Math.max(0.5, Math.min(3, zoom));
  const dpr = Math.max(1, Math.min(maxDpr, devicePixelRatio));

  let baseScale = 1;
  if (fitMode === 'fit-width') {
    baseScale = targetWidthPx / safeW;
  } else if (fitMode === 'fit-height') {
    baseScale = targetHeightPx / safeH;
  } else {
    baseScale = Math.min(targetWidthPx / safeW, targetHeightPx / safeH);
  }

  const effectiveScale = Math.max(0.2, baseScale * safeZoom);
  const cssWidth = Math.round(safeW * effectiveScale);
  const cssHeight = Math.round(safeH * effectiveScale);

  let renderScale = effectiveScale * dpr;
  const maxDim = Math.max(safeW * renderScale, safeH * renderScale);
  if (maxDim > maxCanvasDimension) {
    renderScale = maxCanvasDimension / Math.max(safeW, safeH);
  }

  return { cssWidth, cssHeight, renderScale, dpr };
}

/**
 * Simple bounded LRU cache key eviction helper.
 */
export function selectEvictionKeys<K>(
  accessOrder: K[],
  maxEntries: number,
  protectedKeys: Set<K>
): K[] {
  if (accessOrder.length <= maxEntries) return [];
  const toEvict: K[] = [];
  let remaining = accessOrder.length;
  for (const key of accessOrder) {
    if (remaining <= maxEntries) break;
    if (!protectedKeys.has(key)) {
      toEvict.push(key);
      remaining--;
    }
  }
  return toEvict;
}
