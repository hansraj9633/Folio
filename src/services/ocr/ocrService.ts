import type { PDFDocumentProxy } from 'pdfjs-dist';
import { saveOcrPage } from '../storage/libraryService';

export interface OcrLanguageOption {
  code: string;
  label: string;
  estimatedPackSize: string;
}

export const OCR_LANGUAGES: OcrLanguageOption[] = [
  { code: 'eng', label: 'English', estimatedPackSize: '~4.1 MB' },
  { code: 'fra', label: 'French', estimatedPackSize: '~4.3 MB' },
  { code: 'deu', label: 'German', estimatedPackSize: '~4.5 MB' },
  { code: 'spa', label: 'Spanish', estimatedPackSize: '~4.2 MB' },
  { code: 'ita', label: 'Italian', estimatedPackSize: '~4.1 MB' },
];

export interface OcrRunProgress {
  currentPage: number;
  completedCount: number;
  totalToProcess: number;
  pageProgress: number;
  statusMessage: string;
}

/**
 * Runs on-device OCR inside a Tesseract.js Web Worker.
 * Page images and recognized text never leave the user's device.
 */
export async function runLocalOcr(params: {
  bookId: string;
  proxy: PDFDocumentProxy;
  pageNumbers: number[];
  language: string;
  signal: AbortSignal;
  onProgress: (progress: OcrRunProgress) => void;
}): Promise<{ processedPages: number }> {
  const { bookId, proxy, pageNumbers, language, signal, onProgress } = params;

  onProgress({
    currentPage: pageNumbers[0] ?? 1,
    completedCount: 0,
    totalToProcess: pageNumbers.length,
    pageProgress: 0,
    statusMessage: 'Initializing local OCR engine…',
  });

  const { createWorker } = await import('tesseract.js');
  if (signal.aborted) {
    throw new DOMException('OCR cancelled', 'AbortError');
  }

  const worker = await createWorker(language, 1, {
    logger: (m: { status?: string; progress?: number }) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress({
          currentPage: currentPageNum,
          completedCount,
          totalToProcess: pageNumbers.length,
          pageProgress: Math.round(m.progress * 100),
          statusMessage: `Recognizing page ${currentPageNum} locally…`,
        });
      }
    },
  });

  let completedCount = 0;
  let currentPageNum = pageNumbers[0] ?? 1;

  try {
    for (const pageNum of pageNumbers) {
      if (signal.aborted) {
        throw new DOMException('OCR cancelled', 'AbortError');
      }
      currentPageNum = pageNum;
      onProgress({
        currentPage: pageNum,
        completedCount,
        totalToProcess: pageNumbers.length,
        pageProgress: 5,
        statusMessage: `Rendering page ${pageNum} for local OCR…`,
      });

      const page = await proxy.getPage(pageNum);
      const vp = page.getViewport({ scale: 1.75 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) continue;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
      page.cleanup();

      const {
        data: { text },
      } = await worker.recognize(canvas);

      canvas.width = 0;
      canvas.height = 0;

      if (signal.aborted) {
        throw new DOMException('OCR cancelled', 'AbortError');
      }

      await saveOcrPage({
        bookId,
        pageNumber: pageNum,
        text: text.trim(),
        language,
        processedAt: Date.now(),
      });

      completedCount++;
      onProgress({
        currentPage: pageNum,
        completedCount,
        totalToProcess: pageNumbers.length,
        pageProgress: 100,
        statusMessage: `Completed page ${pageNum}`,
      });
    }
  } finally {
    await worker.terminate();
  }

  return { processedPages: completedCount };
}
