import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, HardDrive, Download } from 'lucide-react';

interface FirstRunPrivacyDialogProps {
  open: boolean;
  onContinue: () => void;
  onCancel?: () => void;
}

export const FirstRunPrivacyDialog: React.FC<FirstRunPrivacyDialogProps> = ({
  open,
  onContinue,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="first-run-privacy-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg rounded-xl border border-[var(--folio-border)] bg-[var(--folio-surface)] p-6 sm:p-8 shadow-2xl">
        <p className="text-xs font-medium tracking-wide text-[var(--folio-bronze-deep)]">
          Local Storage &amp; Privacy
        </p>
        <h2
          id="first-run-privacy-title"
          className="mt-2 font-display text-2xl font-semibold text-[var(--folio-ink)]"
        >
          Your books stay on this device
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-[var(--folio-stone)]">
          Folio reads and stores your PDFs locally inside this browser. No documents, pages, notes,
          or filenames are ever sent to Folio servers.
        </p>

        <div className="mt-5 space-y-3 border-y border-[var(--folio-border)] py-4 text-sm">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--folio-bronze-deep)]" />
            <p className="text-[var(--folio-ink)]">
              PDFs are saved in your browser&apos;s IndexedDB storage and never uploaded.
            </p>
          </div>
          <div className="flex items-start gap-3">
            <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-[var(--folio-bronze-deep)]" />
            <p className="text-[var(--folio-ink)]">
              Browser storage has device-dependent limits and can be cleared if you clear site data.
            </p>
          </div>
          <div className="flex items-start gap-3">
            <Download className="mt-0.5 h-4 w-4 shrink-0 text-[var(--folio-bronze-deep)]" />
            <p className="text-[var(--folio-ink)]">
              You can export a portable backup archive at any time from Privacy &amp; Storage.
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/privacy-storage"
            className="text-xs font-medium text-[var(--folio-stone)] underline underline-offset-4 hover:text-[var(--folio-ink)]"
          >
            View Privacy &amp; Storage
          </Link>

          <div className="flex items-center gap-2">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="rounded-lg border border-[var(--folio-border)] px-4 py-2 text-sm font-medium text-[var(--folio-stone)] hover:text-[var(--folio-ink)] min-h-[40px]"
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              onClick={onContinue}
              className="rounded-lg bg-[var(--folio-ink)] px-5 py-2 text-sm font-medium text-[var(--folio-bg)] transition hover:opacity-90 min-h-[40px]"
            >
              Continue
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
