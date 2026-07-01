'use client';

/**
 * ThemeToggle — Topbar tema düğmesi (FRONTEND.md §4.4).
 * useUiStore.toggleTheme() çağırır; ThemeProvider data-theme attribute'unu günceller.
 */
import * as React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useUiStore } from '@/lib/store';
import { cn } from '@/lib/utils';

export interface ThemeToggleProps {
  className?: string;
}

export function ThemeToggle({ className }: ThemeToggleProps) {
  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);

  return (
    <button
      aria-label={theme === 'dark' ? 'Açık temaya geç' : 'Koyu temaya geç'}
      onClick={toggleTheme}
      className={cn(
        'rounded-sm p-1.5 text-core-muted transition-colors hover:bg-core-surface-2 hover:text-core-fg',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40',
        className,
      )}
    >
      {theme === 'dark' ? (
        <Sun size={18} strokeWidth={1.75} />
      ) : (
        <Moon size={18} strokeWidth={1.75} />
      )}
    </button>
  );
}
