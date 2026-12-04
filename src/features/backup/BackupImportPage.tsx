import React, { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Upload } from 'lucide-react';
import { AppHeader } from '../../components/navigation/AppHeader';
import {
  parseBackupFile,
  restoreFolioBackup,
  type DuplicatePolicy,
} from '../../services/backup/backupService';
import type { FolioBackupArchive } from '../../types/folio';

export const BackupImportPage: React.FC = () => {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);

  const [archive, setArchive] = useState<FolioBackupArchive | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [duplicatePolicy, setDuplicatePolicy] = useState<DuplicatePolicy>('skip');
  const [restoring, setRestoring] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  const handleSelectFile = async (file: File) => {
    setErrorMsg(null);
    setResultMsg(null);
    const parsed = await parseBackupFile(file);
    if (!parsed.valid || !parsed.archive) {
      setArchive(null);
      setErrorMsg(parsed.error || 'Could not validate backup archive.');
      return;
    }
    setArchive(parsed.archive);
  };

  const handleRestore = async () => {
    if (!archive) return;
    setRestoring(true);
    setErrorMsg(null);
    try {
      const res = await restoreFolioBackup(archive, duplicatePolicy);
      setResultMsg(
        `Restored ${res.importedBooks} ${
          res.importedBooks === 1 ? 'book' : 'books'
        } (${res.skippedBooks} skipped).`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Backup restore failed. Library was not altered.'
      );
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--folio-bg)] text-[var(--folio-ink)]">
      <AppHeader primaryLabel="Open Library" primaryTo="/library" />

      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="border-b border-[var(--folio-border)] pb-6">
          <p className="text-xs font-medium uppercase tracking-wider text-[var(--folio-bronze-deep)]">
            Backup Restoration
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-[var(--folio-ink)]">
            Restore a Folio Backup
          </h1>
          <p className="mt-1.5 text-sm text-[var(--folio-stone)]">
            Select a <span className="font-mono text-xs">.folio-backup</span> archive exported from
            Folio. Validation runs locally before any library data is changed.
          </p>
        </div>

        <div className="mt-8 rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-6">
          <input
            ref={inputRef}
            type="file"
            accept=".folio-backup,application/json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleSelectFile(f);
            }}
            className="sr-only"
            aria-label="Choose Folio backup file"
          />

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[var(--folio-ink)]">
                Select backup archive file
              </p>
              <p className="text-xs text-[var(--folio-stone)]">
                Validates schema version, format signature, and checksum locally.
              </p>
            </div>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--folio-ink)] px-4 py-2 text-xs font-medium text-[var(--folio-bg)]"
            >
              <Upload className="h-3.5 w-3.5" />
              Choose .folio-backup
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-[var(--folio-danger)]/40 bg-[var(--folio-danger)]/8 p-4 text-sm text-[var(--folio-danger)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {archive && (
            <div className="mt-6 space-y-5 border-t border-[var(--folio-border)] pt-5">
              <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4 tabular-nums">
                <div className="rounded-lg border border-[var(--folio-border)] bg-[var(--folio-bg)] p-3">
                  <span className="text-[var(--folio-stone)]">Books</span>
                  <p className="mt-1 font-mono text-base font-semibold text-[var(--folio-ink)]">
                    {archive.bookCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--folio-border)] bg-[var(--folio-bg)] p-3">
                  <span className="text-[var(--folio-stone)]">Bookmarks</span>
                  <p className="mt-1 font-mono text-base font-semibold text-[var(--folio-ink)]">
                    {archive.bookmarks.length}
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--folio-border)] bg-[var(--folio-bg)] p-3">
                  <span className="text-[var(--folio-stone)]">Notes</span>
                  <p className="mt-1 font-mono text-base font-semibold text-[var(--folio-ink)]">
                    {archive.notes.length}
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--folio-border)] bg-[var(--folio-bg)] p-3">
                  <span className="text-[var(--folio-stone)]">Original PDFs</span>
                  <p className="mt-1 font-medium text-[var(--folio-ink)]">
                    {archive.includesOriginalPdfs ? 'Included' : 'Metadata only'}
                  </p>
                </div>
              </div>

              <div>
                <label
                  htmlFor="duplicate-policy"
                  className="block text-xs font-medium text-[var(--folio-ink)]"
                >
                  If a book already exists in your library:
                </label>
                <select
                  id="duplicate-policy"
                  value={duplicatePolicy}
                  onChange={(e) => setDuplicatePolicy(e.target.value as DuplicatePolicy)}
                  className="mt-1.5 w-full max-w-sm rounded-lg border border-[var(--folio-border-strong)] bg-[var(--folio-bg)] px-3 py-2 text-sm text-[var(--folio-ink)]"
                >
                  <option value="skip">Skip existing books (keep current)</option>
                  <option value="overwrite">Overwrite existing book metadata &amp; notes</option>
                  <option value="copy">Import as a separate copy</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={restoring}
                  onClick={handleRestore}
                  className="rounded-lg bg-[var(--folio-ink)] px-5 py-2.5 text-sm font-medium text-[var(--folio-bg)] disabled:opacity-45"
                >
                  {restoring ? 'Restoring Archive…' : 'Restore to This Device'}
                </button>
                <Link
                  to="/privacy-storage"
                  className="text-xs font-medium text-[var(--folio-stone)] hover:text-[var(--folio-ink)]"
                >
                  Back to Privacy &amp; Storage
                </Link>
              </div>
            </div>
          )}

          {resultMsg && (
            <div
              role="status"
              className="mt-5 flex items-center justify-between gap-3 rounded-lg border border-[var(--folio-success)]/40 bg-[var(--folio-success)]/10 p-4 text-sm text-[var(--folio-success)]"
            >
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {resultMsg}
              </span>
              <button
                type="button"
                onClick={() => navigate('/library')}
                className="font-semibold underline underline-offset-4"
              >
                View Bookshelf
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
