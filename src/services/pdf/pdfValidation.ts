export interface PdfValidationResult {
  valid: boolean;
  reason?: string;
}

export const MAX_RECOMMENDED_PDF_BYTES = 250 * 1024 * 1024; // 250 MB

/**
 * Validates actual PDF binary header (%PDF-) within the first 1024 bytes,
 * rather than trusting filename extension alone.
 */
export function validatePdfHeaderBytes(bytes: Uint8Array, fileSize: number): PdfValidationResult {
  if (fileSize <= 0 || bytes.length < 5) {
    return { valid: false, reason: 'This file is empty or too small to be a valid PDF document.' };
  }

  if (fileSize > MAX_RECOMMENDED_PDF_BYTES) {
    return {
      valid: false,
      reason: 'This PDF exceeds 250 MB and may exceed browser local storage limits.',
    };
  }

  const limit = Math.min(bytes.length - 4, 1024);
  for (let i = 0; i <= limit; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return { valid: true };
    }
  }

  return {
    valid: false,
    reason: 'Missing PDF binary signature (%PDF-). Only authentic PDF documents can be opened.',
  };
}

export function deriveTitleFromFilename(fileName: string): string {
  const withoutExt = fileName.replace(/\.pdf$/i, '');
  const spaced = withoutExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return spaced || 'Untitled Document';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export async function computeFileChecksum(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback FNV-1a 32-bit hex if WebCrypto is unavailable in test environment
  const view = new Uint8Array(buffer);
  let hash = 0x811c9dc5;
  for (let i = 0; i < view.length; i++) {
    hash ^= view[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
