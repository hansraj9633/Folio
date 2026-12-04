import React from 'react';
import { X, Volume2 } from 'lucide-react';
import {
  BOOK_TEMPLATES,
  READING_PRESETS,
} from '../../services/templates/templatesCatalog';
import { SOUND_PROFILES } from '../../services/audio/soundProfiles';
import { audioService } from '../../services/audio/audioService';
import { useFolioPreferences } from '../../hooks/useFolioPreferences';
import type { BookSettings, FlipMode } from '../../types/folio';

interface ReaderAppearanceSheetProps {
  open: boolean;
  onClose: () => void;
  bookSettings: BookSettings;
  onUpdateBookSettings: (patch: Partial<BookSettings>) => Promise<void>;
}

export const ReaderAppearanceSheet: React.FC<ReaderAppearanceSheetProps> = ({
  open,
  onClose,
  bookSettings,
  onUpdateBookSettings,
}) => {
  const { setTheme } = useFolioPreferences();

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Book presentation and sound settings"
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs"
    >
      <div className="h-full w-full max-w-md overflow-y-auto border-l border-[var(--folio-border)] bg-[var(--folio-surface)] p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--folio-border)] pb-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-[var(--folio-ink)]">
              Book Presentation
            </h2>
            <p className="text-xs text-[var(--folio-stone)]">
              Saved per volume. Never alters original PDF pages.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close appearance drawer"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--folio-border)] text-[var(--folio-stone)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-7">
          {/* Reading Presets */}
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--folio-stone)]">
              Reading Presets
            </h3>
            <div className="mt-2.5 grid grid-cols-1 gap-2">
              {READING_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={async () => {
                    await setTheme(preset.theme);
                    await onUpdateBookSettings({
                      templateId: preset.templateId,
                      soundProfileId: preset.soundProfileId,
                      layoutMode: preset.layoutMode,
                    });
                  }}
                  className="flex items-center justify-between rounded-lg border border-[var(--folio-border)] bg-[var(--folio-bg)] px-3.5 py-2.5 text-left transition hover:border-[var(--folio-bronze)]"
                >
                  <div>
                    <p className="text-xs font-medium text-[var(--folio-ink)]">{preset.name}</p>
                    <p className="text-[11px] text-[var(--folio-stone)]">{preset.description}</p>
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* 12 Book Templates */}
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--folio-stone)]">
              Book Frame Template (12)
            </h3>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5">
              {BOOK_TEMPLATES.map((tpl) => {
                const selected = bookSettings.templateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => void onUpdateBookSettings({ templateId: tpl.id })}
                    className={`rounded-lg border p-2.5 text-left transition ${
                      selected
                        ? 'border-[var(--folio-bronze)] bg-[var(--folio-surface-muted)]'
                        : 'border-[var(--folio-border)] bg-[var(--folio-bg)] hover:border-[var(--folio-border-strong)]'
                    }`}
                  >
                    <div
                      className="h-8 w-full rounded border"
                      style={{
                        backgroundColor: tpl.studioBg,
                        borderColor: tpl.coverBorderColor,
                        borderWidth: '2px',
                      }}
                    />
                    <p className="mt-2 truncate text-xs font-medium text-[var(--folio-ink)]">
                      {tpl.name}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Page Turn Motion */}
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--folio-stone)]">
              Page Turn Interaction
            </h3>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'realistic', label: 'Realistic 3D Curl' },
                  { id: 'smooth', label: 'Smooth Slide' },
                  { id: 'minimal', label: 'Minimal Fade' },
                  { id: 'instant', label: 'Instant' },
                ] as Array<{ id: FlipMode; label: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => void onUpdateBookSettings({ flipMode: m.id })}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${
                    bookSettings.flipMode === m.id
                      ? 'border-[var(--folio-bronze)] bg-[var(--folio-ink)] text-[var(--folio-bg)]'
                      : 'border-[var(--folio-border)] bg-[var(--folio-bg)] text-[var(--folio-ink)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </section>

          {/* Sound Profile & Volume */}
          <section>
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--folio-stone)]">
                Page Sound
              </h3>
              <span className="font-mono text-xs text-[var(--folio-stone)] tabular-nums">
                {Math.round(bookSettings.volume * 100)}%
              </span>
            </div>

            <input
              type="range"
              aria-label="Book sound volume"
              min={0}
              max={1}
              step={0.05}
              value={bookSettings.volume}
              onChange={(e) =>
                void onUpdateBookSettings({ volume: parseFloat(e.target.value) })
              }
              className="mt-2 w-full accent-[var(--folio-bronze)]"
            />

            <div className="mt-3 space-y-1.5 max-h-60 overflow-y-auto pr-1">
              <button
                type="button"
                onClick={() => void onUpdateBookSettings({ soundProfileId: 'silent' })}
                className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                  bookSettings.soundProfileId === 'silent'
                    ? 'border-[var(--folio-bronze)] bg-[var(--folio-ink)] text-[var(--folio-bg)]'
                    : 'border-[var(--folio-border)] bg-[var(--folio-bg)] text-[var(--folio-ink)]'
                }`}
              >
                <span>Silent Mode</span>
              </button>
              {SOUND_PROFILES.map((s) => {
                const selected = bookSettings.soundProfileId === s.id;
                return (
                  <div
                    key={s.id}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                      selected
                        ? 'border-[var(--folio-bronze)] bg-[var(--folio-surface-muted)]'
                        : 'border-[var(--folio-border)] bg-[var(--folio-bg)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void onUpdateBookSettings({ soundProfileId: s.id })}
                      className="flex-1 text-left font-medium text-[var(--folio-ink)]"
                    >
                      {s.name}{' '}
                      <span className="font-normal text-[var(--folio-stone)]">· {s.family}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Preview ${s.name}`}
                      onClick={() =>
                        void audioService.playTurn({
                          profileId: s.id,
                          volume: Math.max(0.35, bookSettings.volume),
                          direction: 'next',
                        })
                      }
                      className="ml-2 inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--folio-border)] text-[var(--folio-stone)] hover:text-[var(--folio-ink)]"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
