import { PageFlip } from 'page-flip';
import type { FlipEngineAdapter, FlipEngineOptions } from './FlipEngineAdapter';

export class StPageFlipAdapter implements FlipEngineAdapter {
  private instance: PageFlip | null = null;
  private hostEl: HTMLElement | null = null;
  private bookRoot: HTMLDivElement | null = null;
  private slotElements: HTMLDivElement[] = [];
  private options: FlipEngineOptions | null = null;
  private currentPage = 1;
  private isFlipping = false;

  private pageChangeListeners = new Set<(pageNumber: number) => void>();
  private flipStartListeners = new Set<(direction: 'next' | 'prev') => void>();
  private flipEndListeners = new Set<(pageNumber: number) => void>();

  public initialize(container: HTMLElement, options: FlipEngineOptions): void {
    this.destroy();
    this.hostEl = container;
    this.options = options;
    this.currentPage = Math.max(1, Math.min(options.totalPages, options.startPage));

    const root = document.createElement('div');
    root.className = 'folio-stf-root mx-auto';
    container.innerHTML = '';
    container.appendChild(root);
    this.bookRoot = root;

    this.slotElements = [];
    for (let p = 1; p <= options.totalPages; p++) {
      const slot = document.createElement('div');
      slot.className = 'folio-page-slot relative bg-white overflow-hidden select-none';
      slot.dataset.pageNumber = String(p);
      if (p === 1 || p === options.totalPages) {
        slot.dataset.density = 'hard';
      } else {
        slot.dataset.density = 'soft';
      }
      slot.style.backgroundColor = options.paperTint || '#ffffff';
      slot.style.borderRadius = `${options.pageRadiusPx ?? 2}px`;

      const placeholder = document.createElement('div');
      placeholder.className =
        'folio-slot-placeholder absolute inset-0 flex flex-col items-center justify-center text-xs text-stone-400 bg-stone-50';
      placeholder.textContent = `Page ${p}`;
      slot.appendChild(placeholder);

      this.slotElements.push(slot);
    }

    const usePortrait = options.mode === 'single';
    const flip = new PageFlip(root, {
      width: Math.max(180, Math.round(options.pageWidth)),
      height: Math.max(240, Math.round(options.pageHeight)),
      size: 'fixed',
      minWidth: 180,
      maxWidth: 1400,
      minHeight: 240,
      maxHeight: 1600,
      showCover: options.showCover ?? true,
      usePortrait,
      autoSize: false,
      drawShadow: options.drawShadow ?? true,
      maxShadowOpacity: 0.42,
      flippingTime: options.flippingTimeMs ?? 560,
      mobileScrollSupport: true,
      showPageCorners: true,
      startPage: this.currentPage - 1,
    });

    flip.on('flip', (evt) => {
      const newPage = typeof evt.data === 'number' ? evt.data + 1 : this.currentPage;
      const prevPage = this.currentPage;
      this.currentPage = newPage;
      if (newPage !== prevPage && !this.isFlipping) {
        this.emitFlipStart(newPage > prevPage ? 'next' : 'prev');
      }
      this.isFlipping = false;
      this.pageChangeListeners.forEach((cb) => cb(newPage));
      this.flipEndListeners.forEach((cb) => cb(newPage));
    });

    flip.on('changeState', (evt) => {
      if (evt.data === 'flipping') {
        if (!this.isFlipping) {
          this.isFlipping = true;
        }
      } else if (evt.data === 'read') {
        this.isFlipping = false;
      }
    });

    flip.loadFromHTML(this.slotElements);
    this.instance = flip;
  }

  private emitFlipStart(dir: 'next' | 'prev') {
    this.flipStartListeners.forEach((cb) => cb(dir));
  }

  public setPageBitmap(pageNumber: number, dataUrl: string | null): void {
    const slot = this.slotElements[pageNumber - 1];
    if (!slot) return;

    const existingImg = slot.querySelector('img.folio-page-bitmap') as HTMLImageElement | null;
    const placeholder = slot.querySelector('.folio-slot-placeholder') as HTMLElement | null;

    if (!dataUrl) {
      if (existingImg) existingImg.remove();
      if (placeholder) placeholder.style.display = 'flex';
      return;
    }

    if (existingImg) {
      if (existingImg.src !== dataUrl) {
        existingImg.src = dataUrl;
      }
    } else {
      const img = document.createElement('img');
      img.className = 'folio-page-bitmap w-full h-full object-contain block pointer-events-none select-none';
      img.alt = `Page ${pageNumber}`;
      img.draggable = false;
      img.src = dataUrl;
      slot.appendChild(img);
    }
    if (placeholder) placeholder.style.display = 'none';
  }

  public goToPage(pageNumber: number, animate = false): void {
    if (!this.instance || !this.options) return;
    const clamped = Math.max(1, Math.min(this.options.totalPages, pageNumber));
    if (clamped === this.currentPage) return;

    const dir = clamped > this.currentPage ? 'next' : 'prev';
    if (animate && Math.abs(clamped - this.currentPage) <= 2) {
      this.isFlipping = true;
      this.emitFlipStart(dir);
      this.instance.flip(clamped - 1, 'top');
    } else {
      this.instance.turnToPage(clamped - 1);
      this.currentPage = clamped;
      this.pageChangeListeners.forEach((cb) => cb(clamped));
    }
  }

  public next(): void {
    if (!this.instance || !this.options) return;
    if (this.currentPage >= this.options.totalPages) return;
    this.isFlipping = true;
    this.emitFlipStart('next');
    this.instance.flipNext('top');
  }

  public previous(): void {
    if (!this.instance || !this.options) return;
    if (this.currentPage <= 1) return;
    this.isFlipping = true;
    this.emitFlipStart('prev');
    this.instance.flipPrev('top');
  }

  public setSize(width: number, height: number): void {
    if (!this.hostEl || !this.options) return;
    const roundedW = Math.round(width);
    const roundedH = Math.round(height);
    if (
      Math.abs(roundedW - this.options.pageWidth) < 8 &&
      Math.abs(roundedH - this.options.pageHeight) < 8
    ) {
      return;
    }
    const nextOptions: FlipEngineOptions = {
      ...this.options,
      pageWidth: roundedW,
      pageHeight: roundedH,
      startPage: this.currentPage,
    };
    const existingBitmaps = new Map<number, string>();
    this.slotElements.forEach((slot, idx) => {
      const img = slot.querySelector('img.folio-page-bitmap') as HTMLImageElement | null;
      if (img?.src) existingBitmaps.set(idx + 1, img.src);
    });
    this.initialize(this.hostEl, nextOptions);
    existingBitmaps.forEach((url, pageNum) => this.setPageBitmap(pageNum, url));
  }

  public setMode(mode: 'single' | 'double'): void {
    if (!this.hostEl || !this.options || this.options.mode === mode) return;
    const nextOptions: FlipEngineOptions = {
      ...this.options,
      mode,
      startPage: this.currentPage,
    };
    const existingBitmaps = new Map<number, string>();
    this.slotElements.forEach((slot, idx) => {
      const img = slot.querySelector('img.folio-page-bitmap') as HTMLImageElement | null;
      if (img?.src) existingBitmaps.set(idx + 1, img.src);
    });
    this.initialize(this.hostEl, nextOptions);
    existingBitmaps.forEach((url, pageNum) => this.setPageBitmap(pageNum, url));
  }

  public destroy(): void {
    if (this.instance) {
      try {
        this.instance.destroy();
      } catch {
        // Ignore teardown issues if host was already detached
      }
      this.instance = null;
    }
    if (this.bookRoot && this.bookRoot.parentElement) {
      this.bookRoot.remove();
    }
    this.bookRoot = null;
    this.slotElements = [];
  }

  public onPageChange(callback: (pageNumber: number) => void): () => void {
    this.pageChangeListeners.add(callback);
    return () => this.pageChangeListeners.delete(callback);
  }

  public onFlipStart(callback: (direction: 'next' | 'prev') => void): () => void {
    this.flipStartListeners.add(callback);
    return () => this.flipStartListeners.delete(callback);
  }

  public onFlipEnd(callback: (pageNumber: number) => void): () => void {
    this.flipEndListeners.add(callback);
    return () => this.flipEndListeners.delete(callback);
  }
}
