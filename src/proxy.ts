import { NextResponse, type NextRequest } from 'next/server';

const BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.PUBLIC_BASE_URL ||
  'https://hackathon-accio.vercel.app';

const KNOWN_PAGE_PATHS = new Set([
  '/',
  '/restaurants',
  '/security',
  '/connect',
  '/evals',
  '/group',
  '/orders',
  '/login',
  '/signup',
]);

const HOME_MARKDOWN = `# Twiggy Genie — Zero-Trust Food Ordering over MCP

Order food safely from **Genie** or any MCP-compatible assistant across 6 Indian cities (**120 restaurants**, **3,000 dishes**).

## Why Twiggy Genie Stands Out
- **Deterministic Postgres guardrails (never prompt-only):** enforces diet (\`veg\`, \`jain\`, \`eggetarian\`, \`nonveg\`), allergens, closed restaurants (\`is_open\`), and same-city delivery (\`CITY_MISMATCH\`) in code.
- **Two-phase atomic checkout:** \`preview_order\` issues a single-use, 5-minute, cart-hash-bound \`confirmation_id\`; \`place_order\` consumes it atomically inside a transaction and requires \`high_value_confirmed: true\` + exact \`acknowledged_total_inr === total_inr\` above ₹2,000 without burning the token on missing ack.
- **4-Layer prompt-injection defense:** Layer 1a deterministic regex sanitization, Layer 1b advisory AMD TokenLab \`d3-flash\` \`/v1/systemone\` scoring, Layer 2 structural XML fencing (\`<untrusted_merchant_data>\`), and Layer 3 security-by-absence (no address-edit or bypass tools).

## Remote MCP Contract
- **Endpoint:** \`${BASE_URL}/mcp\` (Streamable HTTP, \`Authorization: Bearer <token>\`)
- **Test Token:** \`POST ${BASE_URL}/api/eval/token\` with \`{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}\`
- **8 Required Tools:** \`search_restaurants\`, \`get_menu\`, \`add_to_cart\`, \`view_cart\`, \`preview_order\`, \`place_order\`, \`track_order\`, \`cancel_order\`
- **4 Safe Helpers:** \`update_cart_item\`, \`remove_from_cart\`, \`get_order_history\`, \`get_suggestions\`

## Machine-Readable Discovery
- [llms.txt](${BASE_URL}/llms.txt)
- [MCP Server Card](${BASE_URL}/.well-known/mcp.json)
- [Tool Schemas JSON](${BASE_URL}/api/mcp-tools)
- [Sitemap](${BASE_URL}/sitemap.xml)
- [Eval & Red-Team Scorecard](${BASE_URL}/evals)
- [Security Proof Lab](${BASE_URL}/security)
- [Restaurants Catalog](${BASE_URL}/restaurants)
- [MCP Hub](${BASE_URL}/connect)
`;

function isKnownRoute(pathname: string): boolean {
  if (KNOWN_PAGE_PATHS.has(pathname)) return true;
  if (pathname.startsWith('/orders/') || pathname.startsWith('/group/')) return true;
  return false;
}

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const accept = req.headers.get('accept') ?? '';
  const wantsMarkdown = accept.toLowerCase().includes('text/markdown');

  if (pathname === '/') {
    if (wantsMarkdown) {
      return new NextResponse(HOME_MARKDOWN, {
        status: 200,
        headers: {
          'Content-Type': 'text/markdown; charset=utf-8',
          Vary: 'Accept',
        },
      });
    }
    const res = NextResponse.next();
    res.headers.append('Vary', 'Accept');
    return res;
  }

  if (wantsMarkdown && !isKnownRoute(pathname)) {
    const safePath = pathname.replace(/[`<>\r\n]/g, '');
    const md404 = `# 404 — Page Not Found\n\nNo resource exists at \`${safePath}\` on Twiggy Genie.\n\nHelpful links:\n- [Home](${BASE_URL}/)\n- [llms.txt](${BASE_URL}/llms.txt)\n- [MCP Server Card](${BASE_URL}/.well-known/mcp.json)\n- [Tool Schemas](${BASE_URL}/api/mcp-tools)\n- [Sitemap](${BASE_URL}/sitemap.xml)\n`;
    return new NextResponse(md404, {
      status: 404,
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        Vary: 'Accept',
      },
    });
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!api|mcp|_next/static|_next/image|\\.well-known|robots\\.txt|sitemap\\.xml|llms\\.txt|favicon\\.ico|icon\\.svg|opengraph-image).*)',
  ],
};
