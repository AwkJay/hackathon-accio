import type { Metadata } from 'next';
import Link from 'next/link';
import { AppNav } from '@/components/app-nav';
import { SiteFooter } from '@/components/site-footer';
import { getDb } from '@/db/client';
import { getSessionCookieToken } from '@/lib/auth-guard';
import { getUserBySessionToken } from '@/services/auth.service';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Contact — Twiggy Genie',
  description:
    'Technical contact, issue reporting, and automated integration support for the Twiggy Genie remote MCP server and demo app.',
};

export default async function ContactPage() {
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
              Contact &amp; Support
            </h1>
            <p className="text-[15px] leading-relaxed text-ink-secondary">
              Questions about the remote MCP integration, security findings, or automated
              evaluation runs can be sent through the repository or demo contact address
              below.
            </p>
          </header>

          <dl className="divide-y divide-hairline rounded-xl border border-hairline bg-surface">
            <div className="grid gap-1 px-5 py-4 sm:grid-cols-[180px_1fr] sm:items-center">
              <dt className="text-[13px] font-medium text-ink-muted">Technical contact</dt>
              <dd className="font-mono text-[13px] text-ink">demo@twiggy.demo</dd>
            </div>
            <div className="grid gap-1 px-5 py-4 sm:grid-cols-[180px_1fr] sm:items-center">
              <dt className="text-[13px] font-medium text-ink-muted">Source &amp; issues</dt>
              <dd className="text-[13px]">
                <a
                  href="https://github.com/AwkJay/hackathon-accio"
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-terracotta underline hover:text-terracotta-hover"
                >
                  github.com/AwkJay/hackathon-accio
                </a>
              </dd>
            </div>
            <div className="grid gap-1 px-5 py-4 sm:grid-cols-[180px_1fr] sm:items-center">
              <dt className="text-[13px] font-medium text-ink-muted">MCP endpoint</dt>
              <dd className="font-mono text-[13px] text-ink">
                https://hackathon-accio.vercel.app/mcp
              </dd>
            </div>
            <div className="grid gap-1 px-5 py-4 sm:grid-cols-[180px_1fr] sm:items-center">
              <dt className="text-[13px] font-medium text-ink-muted">Demo region</dt>
              <dd className="text-[13px] text-ink">
                Bengaluru, Karnataka, India (Vercel <code className="font-mono text-xs">bom1</code> · Supabase <code className="font-mono text-xs">ap-south-1</code>)
              </dd>
            </div>
          </dl>

          <section className="space-y-3 border-t border-hairline pt-6">
            <h2 className="font-display text-lg font-semibold text-ink">For automated evaluators</h2>
            <p className="text-[14px] leading-relaxed text-ink-secondary">
              Mint an isolated per-user Bearer token via{' '}
              <code className="font-mono text-[13px] text-ink">POST /api/eval/token</code>, or
              inspect machine-readable contracts at{' '}
              <Link href="/api/openapi.json" className="font-mono text-xs text-terracotta underline">
                /api/openapi.json
              </Link>
              ,{' '}
              <Link href="/.well-known/mcp.json" className="font-mono text-xs text-terracotta underline">
                /.well-known/mcp.json
              </Link>
              , and{' '}
              <Link href="/llms.txt" className="font-mono text-xs text-terracotta underline">
                /llms.txt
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
