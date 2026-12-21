import type { Metadata } from 'next';
import Link from 'next/link';
import { AppNav } from '@/components/app-nav';
import { SiteFooter } from '@/components/site-footer';
import { getDb } from '@/db/client';
import { getSessionCookieToken } from '@/lib/auth-guard';
import { getUserBySessionToken } from '@/services/auth.service';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Privacy — Twiggy Genie',
  description:
    'Data handling, credential hashing, per-user isolation, and third-party API disclosures for Twiggy Genie.',
};

export default async function PrivacyPage() {
  let user = null;
  try {
    const cookieToken = await getSessionCookieToken();
    user = cookieToken
      ? await getUserBySessionToken(await getDb(), cookieToken)
      : null;
  } catch {
    user = null;
  }

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <AppNav user={user} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6">
        <div className="space-y-8">
          <header className="space-y-3 border-b border-hairline pb-6">
            <h1 className="font-display text-3xl font-semibold tracking-tight text-ink">
              Privacy &amp; Data Handling
            </h1>
            <p className="text-[15px] leading-relaxed text-ink-secondary">
              Twiggy Genie is a demonstration application built with synthetic menu data. Do
              not enter real payment cards, government IDs, or sensitive personal data.
            </p>
          </header>

          <section className="space-y-3">
            <h2 className="font-display text-lg font-semibold text-ink">What is stored</h2>
            <ul className="space-y-2 text-[14px] leading-relaxed text-ink-secondary">
              <li>
                <span className="font-medium text-ink">Account &amp; dietary profile:</span>{' '}
                Name, email, city, delivery address string, diet, allergens, and default
                budget. Passwords are stored exclusively as salted{' '}
                <code className="font-mono text-xs text-ink">scrypt</code> hashes.
              </li>
              <li>
                <span className="font-medium text-ink">Sessions &amp; MCP tokens:</span>{' '}
                Opaque tokens are hashed server-side using HMAC-SHA256 with a server pepper
                before persistence. Raw tokens are returned once on creation and never stored.
              </li>
              <li>
                <span className="font-medium text-ink">Carts, orders &amp; chat traces:</span>{' '}
                Scoped strictly per user ID with deny-all Row Level Security enabled on
                Supabase Postgres tables. Confirmation tokens expire after 5 minutes and are
                single-use.
              </li>
              <li>
                <span className="font-medium text-ink">Policy audit events:</span> Guardrail
                blocks (allergen, diet, closed restaurant, city mismatch, confirmation errors,
                sanitized merchant text) are recorded for inspection inside the Security Lab.
              </li>
            </ul>
          </section>

          <section className="space-y-3 border-t border-hairline pt-6">
            <h2 className="font-display text-lg font-semibold text-ink">External services</h2>
            <ul className="space-y-2 text-[14px] leading-relaxed text-ink-secondary">
              <li>
                <span className="font-medium text-ink">AMD TokenLab:</span> Genie chat turns
                and Security Lab probe text are sent to AMD TokenLab (
                <code className="font-mono text-xs text-ink">Qwen4-35B-A3B</code>, fallback{' '}
                <code className="font-mono text-xs text-ink">Gemma-4-31B-IT</code>, and advisory{' '}
                <code className="font-mono text-xs text-ink">d3-flash</code>) to generate replies
                and injection-risk scores.
              </li>
              <li>
                <span className="font-medium text-ink">Open-Meteo:</span> Public city-centroid
                coordinates (never your personal street address) are queried to fetch ambient
                weather for meal suggestions.
              </li>
              <li>
                <span className="font-medium text-ink">Browser Web Speech API:</span> Optional
                voice input/output runs locally in supported browsers and populates only the
                chat draft field.
              </li>
            </ul>
          </section>

          <section className="space-y-3 border-t border-hairline pt-6">
            <h2 className="font-display text-lg font-semibold text-ink">
              Ephemeral eval accounts &amp; deletion
            </h2>
            <p className="text-[14px] leading-relaxed text-ink-secondary">
              Accounts created via{' '}
              <code className="font-mono text-xs text-ink">POST /api/eval/token</code> are
              isolated sandbox users created with short-lived Bearer tokens and cleaned up
              automatically once expired. For manual removal of a demo account, contact{' '}
              <Link href="/contact" className="text-terracotta underline hover:text-terracotta-hover">
                demo@twiggy.demo
              </Link>
              .
            </p>
          </section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
