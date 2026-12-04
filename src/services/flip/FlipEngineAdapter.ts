export interface FlipEngineOptions {
  totalPages: number;
  startPage: number; // 1-based
  pageWidth: number;
  pageHeight: number;
  mode: 'single' | 'double';
  showCover?: boolean;
  flippingTimeMs?: number;
  drawShadow?: boolean;
  paperTint?: string;
  pageRadiusPx?: number;
}

export interface FlipEngineAdapter {
  initialize(container: HTMLElement, options: FlipEngineOptions): void;
  goToPage(pageNumber: number, animate?: boolean): void;
  next(): void;
  previous(): void;
  setSize(width: number, height: number): void;
  setMode(mode: 'single' | 'double'): void;
  setPageBitmap(pageNumber: number, dataUrl: string | null): void;
  destroy(): void;
  onPageChange(callback: (pageNumber: number) => void): () => void;
  onFlipStart(callback: (direction: 'next' | 'prev') => void): () => void;
  onFlipEnd(callback: (pageNumber: number) => void): () => void;
}
