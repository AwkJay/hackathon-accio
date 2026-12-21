'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  ChefHat,
  LogOut,
  PlugZap,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Users,
} from 'lucide-react';

export interface NavUser {
  id: string;
  name: string;
  email: string | null;
  diet: string;
  allergens: string[];
  city: string;
  delivery_address: string;
  default_budget_inr: number;
}

const NAV_LINKS = [
  { href: '/', label: 'Studio', icon: Sparkles },
  { href: '/restaurants', label: 'Restaurants', icon: ChefHat },
  { href: '/orders', label: 'Orders', icon: ShoppingBag },
  { href: '/security', label: 'Security Lab', icon: ShieldCheck },
  { href: '/group', label: 'Group', icon: Users },
  { href: '/evals', label: 'Evals', icon: Activity },
  { href: '/connect', label: 'MCP Hub', icon: PlugZap },
];

export function AppNav({
  user,
  onOpenProfile,
  onLogout,
}: {
  user: NavUser | null;
  onOpenProfile?: () => void;
  onLogout?: () => void;
}) {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-30 h-14 border-b border-hairline bg-paper/95 backdrop-blur-sm">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-3 px-4">
        <div className="flex items-center gap-5 overflow-x-auto">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 font-display text-lg font-semibold tracking-tight text-ink"
          >
            <span className="h-2.5 w-2.5 rounded-full bg-terracotta" aria-hidden="true" />
            Twiggy Genie
          </Link>
          <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
            {NAV_LINKS.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-subtle text-ink'
                      : 'text-ink-secondary hover:bg-subtle/70 hover:text-ink'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {user ? (
            <>
              <button
                type="button"
                onClick={onOpenProfile}
                className="flex items-center gap-2 rounded-full border border-hairline bg-surface px-3 py-1 text-xs transition-colors hover:border-border-strong"
                title="Edit dietary profile & address"
              >
                <span className="font-medium text-ink">{user.city}</span>
                <span className="text-ink-muted">·</span>
                <span className="font-mono text-[11px] uppercase text-emerald">
                  {user.diet}
                </span>
                {user.allergens.length > 0 && (
                  <>
                    <span className="text-ink-muted">·</span>
                    <span className="hidden font-mono text-[11px] text-crimson sm:inline">
                      no {user.allergens.join('/')}
                    </span>
                  </>
                )}
              </button>
              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  aria-label="Sign out"
                  title="Sign out"
                  className="rounded-lg border border-hairline bg-surface p-1.5 text-ink-secondary transition-colors hover:border-border-strong hover:text-ink"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </>
          ) : (
            <Link
              href="/login"
              className="rounded-lg bg-terracotta px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-terracotta-hover"
            >
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
