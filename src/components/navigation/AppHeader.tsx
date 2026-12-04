import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';

interface AppHeaderProps {
  primaryLabel?: string;
  onPrimaryAction?: () => void;
  primaryTo?: string;
}

const NAV_ITEMS = [
  { label: 'Library', to: '/library' },
  { label: 'Templates', to: '/templates' },
  { label: 'Sounds', to: '/sounds' },
  { label: 'Privacy', to: '/privacy-storage' },
  { label: 'Settings', to: '/settings' },
];

export const AppHeader: React.FC<AppHeaderProps> = ({
  primaryLabel = 'Import PDF',
  onPrimaryAction,
  primaryTo,
}) => {
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--folio-border)] bg-[var(--folio-bg)]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6 lg:px-8">
        {/* Zone 1: Single text element wordmark */}
        <Link
          to="/"
          className="font-display text-xl font-semibold tracking-tight text-[var(--folio-ink)] whitespace-nowrap shrink-0"
        >
          Folio
        </Link>

        {/* Zone 2: 5 concise single-line text navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const active =
              location.pathname === item.to ||
              (item.to !== '/' && location.pathname.startsWith(item.to));
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`whitespace-nowrap shrink-0 transition-colors pb-0.5 ${
                  active
                    ? 'text-[var(--folio-ink)] border-b border-[var(--folio-bronze)]'
                    : 'text-[var(--folio-stone)] hover:text-[var(--folio-ink)]'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action + mobile menu trigger */}
        <div className="flex items-center gap-2 shrink-0">
          {primaryTo && !onPrimaryAction ? (
            <Link
              to={primaryTo}
              className="inline-flex items-center justify-center rounded-lg bg-[var(--folio-ink)] px-4 py-2 text-xs font-medium text-[var(--folio-bg)] transition hover:opacity-90 whitespace-nowrap shrink-0 min-h-[38px]"
            >
              {primaryLabel}
            </Link>
          ) : (
            <button
              type="button"
              onClick={onPrimaryAction}
              className="inline-flex items-center justify-center rounded-lg bg-[var(--folio-ink)] px-4 py-2 text-xs font-medium text-[var(--folio-bg)] transition hover:opacity-90 whitespace-nowrap shrink-0 min-h-[38px]"
            >
              {primaryLabel}
            </button>
          )}

          <button
            type="button"
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--folio-border)] text-[var(--folio-ink)] md:hidden"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="border-t border-[var(--folio-border)] bg-[var(--folio-surface)] px-4 py-3 md:hidden"
        >
          <div className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`rounded-lg px-3 py-2.5 text-sm font-medium ${
                    active
                      ? 'bg-[var(--folio-surface-muted)] text-[var(--folio-ink)]'
                      : 'text-[var(--folio-stone)] hover:text-[var(--folio-ink)]'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </header>
  );
};
