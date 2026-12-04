import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePageWindow,
  computeVisibleSpreadPages,
  computeRenderScale,
  selectEvictionKeys,
  resolveEffectiveLayout,
} from './pageWindowPlanner';
import { validatePdfHeaderBytes, deriveTitleFromFilename, formatBytes } from './pdfValidation';
import { buildPdfBytes } from '../../utils/samplePdfGenerator';

test('computeVisibleSpreadPages handles cover page and two-page spreads cleanly', () => {
  assert.deepEqual(computeVisibleSpreadPages(1, 10, 'double', true), [1]);
  assert.deepEqual(computeVisibleSpreadPages(2, 10, 'double', true), [2, 3]);
  assert.deepEqual(computeVisibleSpreadPages(3, 10, 'double', true), [2, 3]);
  assert.deepEqual(computeVisibleSpreadPages(10, 10, 'double', true), [10]);
  assert.deepEqual(computeVisibleSpreadPages(3, 10, 'single', true), [3]);
});

test('computePageWindow keeps memory bounded for 300-, 1,000-, and 2,000-page documents', () => {
  for (const totalPages of [300, 1000, 2000]) {
    const planStart = computePageWindow({
      currentPage: 1,
      totalPages,
      layoutMode: 'double',
    });
    assert.deepEqual(planStart.visiblePages, [1]);
    assert.ok(planStart.retainPages.length <= 7);

    const mid = Math.floor(totalPages / 2);
    const planMid = computePageWindow({
      currentPage: mid,
      totalPages,
      layoutMode: 'double',
    });
    assert.equal(planMid.visiblePages.length, 2);
    assert.ok(planMid.retainPages.length <= 7);
    assert.ok(!planMid.retainPages.includes(1));
    assert.ok(!planMid.retainPages.includes(totalPages));
  }
});

test('buildPdfBytes generates valid %PDF-1.4 binaries for 300, 1000, and 2000 pages', () => {
  for (const count of [300, 1000, 2000]) {
    const pages = Array.from({ length: count }, (_, idx) => ({
      heading: `Page ${idx + 1}`,
      paragraphs: [`Synthetic verification page ${idx + 1} of ${count}.`],
    }));
    const bytes = buildPdfBytes({ title: `Test ${count}`, pages });
    const result = validatePdfHeaderBytes(bytes, bytes.byteLength);
    assert.equal(result.valid, true);
    const tail = new TextDecoder().decode(bytes.slice(-16));
    assert.ok(tail.includes('%%EOF'));
  }
});

test('computeRenderScale caps DPR and maximum canvas dimensions', () => {
  const scaled = computeRenderScale({
    pageWidthPts: 595,
    pageHeightPts: 842,
    targetWidthPx: 700,
    targetHeightPx: 980,
    zoom: 2.5,
    fitMode: 'fit-page',
    devicePixelRatio: 4,
    maxDpr: 2,
    maxCanvasDimension: 2600,
  });
  assert.equal(scaled.dpr, 2);
  assert.ok(842 * scaled.renderScale <= 2600.01);
});

test('selectEvictionKeys evicts oldest non-protected pages only', () => {
  const order = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const protectedPages = new Set([1, 2, 8, 9]);
  const evicted = selectEvictionKeys(order, 6, protectedPages);
  assert.deepEqual(evicted, [3, 4, 5, 6]);
});

test('validatePdfHeaderBytes rejects non-PDF bytes even with .pdf filename', () => {
  const fake = new TextEncoder().encode('<html><body>Not a PDF</body></html>');
  const res = validatePdfHeaderBytes(fake, fake.byteLength);
  assert.equal(res.valid, false);
  assert.ok(res.reason?.includes('%PDF-'));
});

test('deriveTitleFromFilename and formatBytes format cleanly', () => {
  assert.equal(deriveTitleFromFilename('modern_architecture-vol_2.pdf'), 'modern architecture vol 2');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(resolveEffectiveLayout('auto', 390), 'single');
  assert.equal(resolveEffectiveLayout('auto', 1440), 'double');
});
