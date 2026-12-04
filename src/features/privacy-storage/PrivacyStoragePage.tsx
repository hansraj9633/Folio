import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, HardDrive, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { AppHeader } from '../../components/navigation/AppHeader';
import { PWAInstallButton } from '../../components/ui/PWAControls';
import { db } from '../../services/storage/db';
import {
  clearAllLocalData,
  deleteBookCascade,
} from '../../services/storage/libraryService';
import {
  getStorageEstimate,
  requestPersistentStorage,
  type StorageEstimateInfo,
} from '../../services/storage/storageQuota';
import { exportFolioBackup } from '../../services/backup/backupService';
import { formatBytes } from '../../services/pdf/pdfValidation';
import type { Book } from '../../types/folio';

export const PrivacyStoragePage: React.FC = () => {
  const [books, setBooks] = useState<Book[]>([]);
  const [estimate, setEstimate] = useState<StorageEstimateInfo | null>(null);
  const [includePdfsInBackup, setIncludePdfsInBackup] = useState(true);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const [clearConfirmText, setClearConfirmText] = useState('');
  const [showClearModal, setShowClearModal] = useState(false);

  const refresh = useCallback(async () => {
    const [bookList, est] = await Promise.all([db.books.toArray(), getStorageEstimate()]);
    setBooks(bookList);
    setEstimate(est);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const totalPdfBytes = books.reduce((sum, b) => sum + b.fileSize, 0);

  const handleRequestPersist = async () => {
    const granted = await requestPersistentStorage();
    await refresh();
    setExportStatus(
      granted
        ? 'Browser granted persistent storage (best-effort; site data can still be cleared manually).'
        : 'Browser declined or does not support automatic persistence. Keep local backups for important PDFs.'
    );
  };

  const handleExportBackup = async () => {
    setExporting(true);
    setExportStatus(null);
    try {
      const res = await exportFolioBackup({ includeOriginalPdfs: includePdfsInBackup });
      setExportStatus(
        `Exported ${res.fileName} (${formatBytes(res.sizeBytes)}) covering ${res.archive.bookCount} ${
          res.archive.bookCount === 1 ? 'book' : 'books'
        }.`
      );
    } catch (err) {
      setExportStatus(
        err instanceof Error ? err.message : 'Unable to export backup archive.'
      );
    } finally {
      setExporting(false);
    }
  };

  const handleExportSinglePdf = (book: Book) => {
    const url = URL.createObjectURL(book.fileBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = book.originalFileName || `${book.title}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleClearAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (clearConfirmText.trim().toUpperCase() !== 'CLEAR FOLIO') return;
    await clearAllLocalData();
    setClearConfirmText('');
    setShowClearModal(false);
    setExportStatus('All locally stored books, bookmarks, and notes have been removed.');
    await refresh();
  };

  return (
    <div className="min-h-screen bg-[var(--folio-bg)] text-[var(--folio-ink)]">
      <AppHeader primaryLabel="Open Library" primaryTo="/library" />

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="border-b border-[var(--folio-border)] pb-6">
          <p className="text-xs font-medium uppercase tracking-wider text-[var(--folio-bronze-deep)]">
            Sovereignty &amp; Storage
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-[var(--folio-ink)]">
            Privacy, Local Storage &amp; Backups
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[var(--folio-stone)]">
            Folio keeps original PDFs, extracted text, bookmarks, and notes strictly inside this
            browser&apos;s IndexedDB. Nothing is uploaded or synced to remote Folio servers.
          </p>
        </div>

        {/* Truthful Browser Storage Guarantees */}
        <section className="mt-8 grid gap-6 md:grid-cols-2">
          <div className="rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--folio-ink)]">
              <HardDrive className="h-4 w-4 text-[var(--folio-bronze-deep)]" />
              <span>Device Storage Estimate</span>
            </div>

            <div className="mt-4 space-y-2 text-sm tabular-nums">
              <div className="flex justify-between">
                <span className="text-[var(--folio-stone)]">Stored Books</span>
                <span className="font-medium text-[var(--folio-ink)]">
                  {books.length} ({formatBytes(totalPdfBytes)})
                </span>
              </div>
              {estimate?.supported ? (
                <>
                  <div className="flex justify-between">
                    <span className="text-[var(--folio-stone)]">Approximate Browser Usage</span>
                    <span className="font-medium text-[var(--folio-ink)]">
                      {formatBytes(estimate.usageBytes)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--folio-stone)]">Approximate Quota</span>
                    <span className="font-medium text-[var(--folio-ink)]">
                      {formatBytes(estimate.quotaBytes)} ({estimate.percentUsed}%)
                    </span>
                  </div>
                </>
              ) : (
                <p className="text-xs text-[var(--folio-stone)]">
                  Storage quota estimation is not exposed by this browser.
                </p>
              )}
              <div className="flex justify-between">
                <span className="text-[var(--folio-stone)]">Persistence Status</span>
                <span className="font-medium text-[var(--folio-ink)]">
                  {estimate?.persisted === true
                    ? 'Persistent (Best-Effort)'
                    : estimate?.persisted === false
                    ? 'Standard Browser Managed'
                    : 'Unknown'}
                </span>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleRequestPersist}
                className="rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-bg)] px-3.5 py-2 text-xs font-medium text-[var(--folio-ink)] hover:border-[var(--folio-bronze)]"
              >
                Request Persistent Storage
              </button>
              <PWAInstallButton variant="compact" />
            </div>
          </div>

          <div className="rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--folio-ink)]">
              <ShieldCheck className="h-4 w-4 text-[var(--folio-bronze-deep)]" />
              <span>Important Browser Limitations</span>
            </div>
            <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-[var(--folio-stone)]">
              <li>
                • Clearing browser site data or uninstalling your browser can erase IndexedDB
                documents permanently.
              </li>
              <li>
                • Private / Incognito sessions discard stored PDFs once all private windows close.
              </li>
              <li>
                • Local storage is protected by your device profile, not encrypted against someone
                with access to your unlocked device profile.
              </li>
              <li>
                • Because Folio has no cloud sync, use portable{' '}
                <span className="font-mono">.folio-backup</span> archives to transfer books between
                devices.
              </li>
            </ul>
          </div>
        </section>

        {/* Export & Restore Backup */}
        <section className="mt-8 rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-6">
          <h2 className="font-display text-xl font-semibold text-[var(--folio-ink)]">
            Backup &amp; Portable Archive (.folio-backup)
          </h2>
          <p className="mt-1.5 text-sm text-[var(--folio-stone)]">
            Builds a versioned local archive containing library metadata, templates, sound choices,
            reading progress, bookmarks, notes, and collections.
          </p>

          <label className="mt-4 flex items-start gap-2.5 text-sm text-[var(--folio-ink)]">
            <input
              type="checkbox"
              checked={includePdfsInBackup}
              onChange={(e) => setIncludePdfsInBackup(e.target.checked)}
              className="mt-1 h-4 w-4 accent-[var(--folio-bronze)]"
            />
            <span>
              Include original PDF binaries inside the archive (recommended for moving devices;
              adds {formatBytes(totalPdfBytes)} to the archive size)
            </span>
          </label>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={exporting || books.length === 0}
              onClick={handleExportBackup}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--folio-ink)] px-4 py-2.5 text-sm font-medium text-[var(--folio-bg)] disabled:opacity-45"
            >
              <Download className="h-4 w-4" />
              {exporting ? 'Building Archive…' : 'Export Backup'}
            </button>

            <Link
              to="/backup/import"
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-bg)] px-4 py-2.5 text-sm font-medium text-[var(--folio-ink)] hover:border-[var(--folio-bronze)]"
            >
              <Upload className="h-4 w-4" />
              Restore from Backup
            </Link>
          </div>

          {exportStatus && (
            <p
              role="status"
              className="mt-4 rounded-lg border border-[var(--folio-border)] bg-[var(--folio-bg)] px-4 py-2.5 text-xs text-[var(--folio-ink)]"
            >
              {exportStatus}
            </p>
          )}
        </section>

        {/* Per-book export & cleanup */}
        {books.length > 0 && (
          <section className="mt-8 rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-6">
            <h2 className="font-display text-xl font-semibold text-[var(--folio-ink)]">
              Stored Volumes
            </h2>
            <div className="mt-4 divide-y divide-[var(--folio-border)]">
              {books.map((b) => (
                <div
                  key={b.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[var(--folio-ink)]">{b.title}</p>
                    <p className="text-xs text-[var(--folio-stone)] tabular-nums">
                      {b.pageCount} pages · {formatBytes(b.fileSize)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleExportSinglePdf(b)}
                      className="rounded-md border border-[var(--folio-border)] px-3 py-1.5 text-xs font-medium text-[var(--folio-ink)]"
                    >
                      Export PDF
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteBookCascade(b.id);
                        await refresh();
                      }}
                      className="rounded-md border border-[var(--folio-border)] px-3 py-1.5 text-xs font-medium text-[var(--folio-danger)]"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Destructive Clear All */}
        <section className="mt-8 rounded-xl border border-[var(--folio-danger)]/35 bg-[var(--folio-surface)] p-6">
          <h2 className="font-display text-xl font-semibold text-[var(--folio-danger)]">
            Clear All Local Data
          </h2>
          <p className="mt-1.5 text-xs text-[var(--folio-stone)]">
            Permanently removes all stored PDFs, covers, bookmarks, notes, OCR text, and local
            reading progress from this browser. Export a backup first if you need your files.
          </p>
          <button
            type="button"
            onClick={() => setShowClearModal(true)}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[var(--folio-danger)] px-4 py-2 text-xs font-medium text-white"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear All Local Data
          </button>
        </section>
      </main>

      {showClearModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm clearing all local data"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
        >
          <form
            onSubmit={handleClearAll}
            className="w-full max-w-md rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-6 shadow-2xl"
          >
            <h3 className="font-display text-xl font-semibold text-[var(--folio-ink)]">
              Confirm Local Library Wipe
            </h3>
            <p className="mt-2 text-sm text-[var(--folio-stone)]">
              Type <strong className="font-mono text-[var(--folio-ink)]">CLEAR FOLIO</strong> to
              permanently delete all {books.length} stored books and reading records from this
              browser.
            </p>
            <input
              type="text"
              autoFocus
              value={clearConfirmText}
              onChange={(e) => setClearConfirmText(e.target.value)}
              placeholder="CLEAR FOLIO"
              className="mt-4 w-full rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-bg)] px-3 py-2 font-mono text-sm text-[var(--folio-ink)]"
            />
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowClearModal(false);
                  setClearConfirmText('');
                }}
                className="rounded-lg border border-[var(--folio-border)] px-4 py-2 text-sm text-[var(--folio-stone)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={clearConfirmText.trim().toUpperCase() !== 'CLEAR FOLIO'}
                className="rounded-lg bg-[var(--folio-danger)] px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
              >
                Delete Everything
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
