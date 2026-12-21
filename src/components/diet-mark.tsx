'use client';

import type { VegType } from '@/core/policy/normalize';

export function DietMark({
  vegType,
  jainFriendly = false,
  showJainPill = true,
}: {
  vegType: VegType | string;
  jainFriendly?: boolean;
  showJainPill?: boolean;
}) {
  const isVeg = vegType === 'veg';
  const isEgg = vegType === 'egg';
  const borderClass = isVeg
    ? 'border-emerald'
    : isEgg
      ? 'border-turmeric'
      : 'border-crimson';
  const dotClass = isVeg
    ? 'bg-emerald'
    : isEgg
      ? 'bg-turmeric'
      : 'bg-crimson';
  const label = isVeg
    ? 'Vegetarian'
    : isEgg
      ? 'Contains egg'
      : 'Non-vegetarian';

  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        role="img"
        aria-label={label}
        title={label}
        className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border-[1.5px] ${borderClass}`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
      </span>
      <span className="sr-only">{label}</span>
      {showJainPill && jainFriendly && (
        <span className="rounded bg-emerald-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wide text-emerald uppercase">
          Jain
        </span>
      )}
    </span>
  );
}

export function SpiceBadge({ level }: { level: number }) {
  const safeLevel = Math.max(0, Math.min(5, level));
  const colorClass =
    safeLevel >= 4
      ? 'text-crimson bg-crimson-soft'
      : safeLevel >= 3
        ? 'text-turmeric bg-turmeric-soft'
        : 'text-ink-secondary bg-subtle';
  const label =
    safeLevel === 0
      ? 'No spice'
      : safeLevel <= 1
        ? 'Mild'
        : safeLevel <= 2
          ? 'Gentle'
          : safeLevel === 3
            ? 'Medium'
            : safeLevel === 4
              ? 'Spicy'
              : 'Fiery';
  return (
    <span
      className={`inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-medium font-tabular ${colorClass}`}
      title={`Spice level ${safeLevel}/5`}
    >
      {label} · {safeLevel}/5
    </span>
  );
}
