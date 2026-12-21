import Link from 'next/link';

export function SiteFooter() {
  return (
    <footer className="border-t border-hairline bg-surface">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-3 px-4 py-6 text-[13px] text-ink-secondary sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="font-medium text-ink">Twiggy Genie</span>
          <span className="text-ink-muted">Demo sandbox · No real payments or deliveries</span>
        </div>
        <nav aria-label="Footer links" className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <Link href="/about" className="transition-colors hover:text-ink">
            About
          </Link>
          <Link href="/contact" className="transition-colors hover:text-ink">
            Contact
          </Link>
          <Link href="/privacy" className="transition-colors hover:text-ink">
            Privacy
          </Link>
          <Link href="/api/openapi.json" className="font-mono text-xs transition-colors hover:text-ink">
            openapi.json
          </Link>
          <Link href="/llms.txt" className="font-mono text-xs transition-colors hover:text-ink">
            llms.txt
          </Link>
          <Link href="/.well-known/mcp.json" className="font-mono text-xs transition-colors hover:text-ink">
            mcp.json
          </Link>
          <a
            href="https://github.com/AwkJay/hackathon-accio"
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-ink"
          >
            GitHub
          </a>
        </nav>
      </div>
    </footer>
  );
}
