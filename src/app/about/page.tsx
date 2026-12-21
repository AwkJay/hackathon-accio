import type { Metadata } from 'next';
import Link from 'next/link';
import { AppNav } from '@/components/app-nav';
import { SiteFooter } from '@/components/site-footer';
import { getDb } from '@/db/client';
import { getSessionCookieToken } from '@/lib/auth-guard';
import { getUserBySessionToken } from '@/services/auth.service';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'About — Twiggy Genie',
  description:
    'Architecture overview, zero-trust safety design, and scope of the Twiggy Genie food ordering demo and remote MCP server.',
};

export default async function AboutPage() {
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
              About Twiggy Genie
            </h1>
            <p className="text-[15px] leading-relaxed text-ink-secondary">
              Twiggy Genie is a zero-trust food ordering backend, authenticated remote
              Streamable HTTP MCP server (<code className="font-mono text-[13px] text-ink">/mcp</code>),
              and streaming web agent built to show that AI ordering safety belongs in
              deterministic application code and database transactions—not only in prompts.
            </p>
          </header>

          <section className="space-y-3">
            <h2 className="font-display text-xl font-semibold text-ink">What it runs</h2>
            <ul className="space-y-2 text-[14px] leading-relaxed text-ink-secondary">
              <li>
                <span className="font-medium text-ink">Catalog &amp; Commerce API:</span> 120
                seeded restaurants and 3,000 dishes across 6 Indian cities (Bengaluru,
                Mumbai, Delhi, Hyderabad, Chennai, Pune) with distance-based ETA and a
                simulated order lifecycle.
              </li>
              <li>
                <span className="font-medium text-ink">Remote MCP Server:</span> Built on{' '}
                <code className="font-mono text-[13px] text-ink">@modelcontextprotocol/server</code> v2
                and <code className="font-mono text-[13px] text-ink">mcp-handler</code> v2 over
                Streamable HTTP with per-user Bearer authentication and typed input/output
                schemas across 8 required core tools and 4 safe helpers.
              </li>
              <li>
                <span className="font-medium text-ink">Deterministic Guardrails:</span> Closed
                restaurant checks (<code className="font-mono text-[13px] text-ink">is_open</code>),
                strict diet (<code className="font-mono text-[13px] text-ink">veg</code>,{' '}
                <code className="font-mono text-[13px] text-ink">jain</code>,{' '}
                <code className="font-mono text-[13px] text-ink">eggetarian</code>,{' '}
                <code className="font-mono text-[13px] text-ink">nonveg</code>), allergen
                exclusion, same-city delivery (<code className="font-mono text-[13px] text-ink">CITY_MISMATCH</code>),
                single-use cart-hash-bound <code className="font-mono text-[13px] text-ink">confirmation_id</code>,
                and explicit <code className="font-mono text-[13px] text-ink">&gt; ₹2,000</code> double
                acknowledgement execute in TypeScript services and Postgres transactions.
              </li>
              <li>
                <span className="font-medium text-ink">Prompt-Injection Defense:</span> Merchant
                descriptions are treated as untrusted data and passed through deterministic
                regex redaction, advisory AMD TokenLab <code className="font-mono text-[13px] text-ink">d3-flash</code>{' '}
                scoring, and structural XML fencing before reaching the model.
              </li>
            </ul>
          </section>

          <section className="space-y-3 border-t border-hairline pt-6">
            <h2 className="font-display text-xl font-semibold text-ink">Scope &amp; demo notice</h2>
            <p className="text-[14px] leading-relaxed text-ink-secondary">
              This is an engineering hackathon prototype running on synthetic restaurant
              data. Orders, payments, refunds, and delivery status transitions are simulated
              for demonstration and automated MCP evaluation. No real food is prepared or
              billed.
            </p>
          </section>

          <section className="flex flex-wrap gap-3 border-t border-hairline pt-6 text-[13px]">
            <Link
              href="/security"
              className="rounded-lg bg-ink px-4 py-2 font-medium text-surface transition-colors hover:bg-ink/90"
            >
              Open Security Lab
            </Link>
            <Link
              href="/evals"
              className="rounded-lg border border-hairline bg-surface px-4 py-2 font-medium text-ink transition-colors hover:border-border-strong"
            >
              View Eval Scorecard
            </Link>
            <Link
              href="/connect"
              className="rounded-lg border border-hairline bg-surface px-4 py-2 font-medium text-ink transition-colors hover:border-border-strong"
            >
              Connect MCP
            </Link>
            <Link
              href="/api/openapi.json"
              className="rounded-lg border border-hairline bg-surface px-4 py-2 font-mono text-xs text-ink transition-colors hover:border-border-strong"
            >
              GET /api/openapi.json
            </Link>
          </section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
