export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6 py-16">
      <div className="rounded-xl border border-hairline bg-surface p-8">
        <p className="font-mono text-xs tracking-wide text-terracotta uppercase">
          Twiggy Genie · Bootstrap
        </p>
        <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight text-ink">
          Zero-trust food ordering over MCP
        </h1>
        <p className="mt-2 text-sm text-ink-secondary">
          Commerce backend, remote Streamable HTTP MCP endpoint at{' '}
          <code className="font-mono text-xs text-ink">/mcp</code>, and Genie web studio.
        </p>
      </div>
    </main>
  );
}
