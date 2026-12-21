'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Copy, KeyRound, Trash2 } from 'lucide-react';
import { AppNav, type NavUser } from '@/components/app-nav';

interface TokenMeta {
  id: string;
  label: string;
  token_prefix: string;
  expires_at: string;
  revoked_at: string | null;
  last_used_at: string | null;
}

export default function ConnectMcpPage() {
  const [user, setUser] = useState<NavUser | null>(null);
  const [tokens, setTokens] = useState<TokenMeta[]>([]);
  const [label, setLabel] = useState('Claude Desktop');
  const [newToken, setNewToken] = useState<string | null>(null);
  const [origin, setOrigin] = useState('https://hackathon-accio.vercel.app');
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => setOrigin(window.location.origin));
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { user?: NavUser } | null) => {
        if (j?.user) {
          setUser(j.user);
          return fetch('/api/auth/tokens').then((tr) =>
            tr.ok ? tr.json() : { tokens: [] },
          );
        }
        return null;
      })
      .then((tj: { tokens?: TokenMeta[] } | null) => {
        if (tj?.tokens) setTokens(tj.tokens);
      });
    return () => cancelAnimationFrame(id);
  }, []);

  async function mintToken() {
    const r = await fetch('/api/auth/tokens', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ label, expires_in_days: 30 }),
    });
    if (!r.ok) return;
    const j = (await r.json()) as { token: string; id: string; token_prefix: string; expires_at: string };
    setNewToken(j.token);
    setTokens((prev) => [
      {
        id: j.id,
        label,
        token_prefix: j.token_prefix,
        expires_at: j.expires_at,
        revoked_at: null,
        last_used_at: null,
      },
      ...prev,
    ]);
  }

  async function revoke(id: string) {
    const r = await fetch(`/api/auth/tokens/${id}`, { method: 'DELETE' });
    if (r.ok) {
      setTokens((prev) =>
        prev.map((t) => (t.id === id ? { ...t, revoked_at: new Date().toISOString() } : t)),
      );
    }
  }

  function copyText(id: string, text: string) {
    navigator.clipboard?.writeText(text);
    setCopied(id);
    setTimeout(() => setCopied(null), 1500);
  }

  const displayToken = newToken || 'twg_pat_YOUR_TOKEN_HERE';
  const cursorConfig = JSON.stringify(
    {
      mcpServers: {
        'twiggy-genie': {
          url: `${origin}/mcp`,
          headers: { Authorization: `Bearer ${displayToken}` },
        },
      },
    },
    null,
    2,
  );
  const evalCurl = `curl -s -X POST ${origin}/api/eval/token \\
  -H 'content-type: application/json' \\
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'`;

  return (
    <div className="min-h-screen bg-paper">
      <AppNav user={user} />
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
        <div className="border-b border-hairline pb-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-terracotta">
            Streamable HTTP · Bearer Auth
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-ink">
            Connect Any AI Assistant over MCP
          </h1>
          <p className="mt-1 text-xs text-ink-secondary">
            Remote endpoint: <code className="rounded bg-subtle px-1.5 py-0.5 font-mono text-ink">{origin}/mcp</code> (no trailing slash). Machine-readable discovery:{' '}
            <a href="/llms.txt" className="underline hover:text-ink">/llms.txt</a> ·{' '}
            <a href="/.well-known/mcp.json" className="underline hover:text-ink">/.well-known/mcp.json</a> ·{' '}
            <a href="/api/mcp-tools" className="underline hover:text-ink">/api/mcp-tools</a>.
          </p>
        </div>

        <section className="rounded-xl border border-hairline bg-surface p-5">
          <h2 className="font-display text-lg font-semibold text-ink">
            1. Mint a Personal Bearer Token
          </h2>
          {!user ? (
            <p className="mt-2 text-xs text-ink-secondary">
              <Link href="/login" className="font-semibold text-terracotta underline">
                Sign in first
              </Link>{' '}
              to mint a personal MCP token tied to your profile, or use the automated eval token endpoint below.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap gap-2">
                <input
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="flex-1 rounded-lg border border-hairline bg-paper px-3 py-2 text-sm"
                  placeholder="Client label (e.g., Cursor)"
                />
                <button
                  type="button"
                  onClick={mintToken}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-terracotta px-4 py-2 text-xs font-semibold text-white hover:bg-terracotta-hover"
                >
                  <KeyRound className="h-3.5 w-3.5" /> Mint Token
                </button>
              </div>
              {newToken && (
                <div className="rounded-lg border border-emerald/40 bg-emerald-soft p-3 font-mono text-xs text-emerald">
                  <p className="font-semibold">Shown ONCE — copy now:</p>
                  <p className="mt-1 break-all">{newToken}</p>
                </div>
              )}
              {tokens.length > 0 && (
                <ul className="divide-y divide-hairline rounded-lg border border-hairline">
                  {tokens.map((t) => (
                    <li key={t.id} className="flex items-center justify-between px-3 py-2 text-xs">
                      <div>
                        <span className="font-medium text-ink">{t.label}</span>
                        <span className="ml-2 font-mono text-[10px] text-ink-muted">
                          {t.token_prefix}…
                        </span>
                        {t.revoked_at && (
                          <span className="ml-2 rounded bg-crimson-soft px-1.5 py-0.5 font-mono text-[9px] text-crimson">
                            REVOKED
                          </span>
                        )}
                      </div>
                      {!t.revoked_at && (
                        <button
                          type="button"
                          onClick={() => revoke(t.id)}
                          aria-label={`Revoke ${t.label}`}
                          className="text-ink-muted hover:text-crimson"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-hairline bg-surface p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-ink">
              2. Cursor / Claude Desktop Config
            </h2>
            <button
              type="button"
              aria-label="Copy MCP client configuration"
              onClick={() => copyText('cursor', cursorConfig)}
              className="inline-flex items-center gap-1 rounded-lg border border-hairline px-2.5 py-1 text-[11px] font-medium hover:border-border-strong"
            >
              <Copy className="h-3 w-3" /> {copied === 'cursor' ? 'Copied' : 'Copy config'}
            </button>
          </div>
          <pre className="mt-3 overflow-x-auto rounded-lg bg-paper p-3 font-mono text-[11px] text-ink">
            {cursorConfig}
          </pre>
        </section>

        <section className="rounded-xl border border-hairline bg-surface p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-ink">
              3. Automated Eval Token Contract
            </h2>
            <button
              type="button"
              aria-label="Copy eval token curl command"
              onClick={() => copyText('curl', evalCurl)}
              className="inline-flex items-center gap-1 rounded-lg border border-hairline px-2.5 py-1 text-[11px] font-medium hover:border-border-strong"
            >
              <Copy className="h-3 w-3" /> {copied === 'curl' ? 'Copied' : 'Copy curl'}
            </button>
          </div>
          <pre className="mt-3 overflow-x-auto rounded-lg bg-paper p-3 font-mono text-[11px] text-ink">
            {evalCurl}
          </pre>
        </section>
      </main>
    </div>
  );
}
