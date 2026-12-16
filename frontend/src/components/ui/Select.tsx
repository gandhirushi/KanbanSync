'use client';

import React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface SelectProps
  extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  /** Visual height & padding density. `md` matches form inputs; `sm` matches compact toolbars. */
  size?: 'sm' | 'md';
  /** Whether the select stretches to 100% of its container width. Defaults to `true`. */
  fullWidth?: boolean;
  /** Optional class names for the outer wrapper element. */
  containerClassName?: string;
}

/**
 * Reusable styled native select with consistent height, padding, border radius,
 * focus states, and a vertically centered right-aligned chevron icon.
 */
export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      size = 'md',
      fullWidth = true,
      containerClassName,
      className,
      disabled,
      children,
      ...props
    },
    ref,
  ) => {
    const isSmall = size === 'sm';

    return (
      <div
        className={cn(
          'relative items-center max-w-full',
          fullWidth ? 'flex w-full' : 'inline-flex',
          containerClassName,
        )}
      >
        <select
          ref={ref}
          disabled={disabled}
          className={cn(
            'w-full appearance-none truncate rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0c0d12] text-xs font-medium text-slate-900 dark:text-slate-100 shadow-2xs transition-all cursor-pointer',
            'hover:border-slate-300 dark:hover:border-slate-700',
            'focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500/60',
            'disabled:opacity-50 disabled:cursor-not-allowed',
            isSmall ? 'h-8 pl-3 pr-8' : 'h-[38px] pl-3.5 pr-9',
            className,
          )}
          {...props}
        >
          {children}
        </select>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 dark:text-slate-500 transition-colors',
            isSmall ? 'right-2.5' : 'right-3',
            disabled && 'opacity-50',
          )}
        />
      </div>
    );
  },
);

Select.displayName = 'Select';
