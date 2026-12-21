import type { AuthInfo } from '@modelcontextprotocol/server';
import { createMcpHandler, withMcpAuth } from 'mcp-handler';
import { DomainError } from '@/core/errors';
import { getDb } from '@/db/client';
import { registerTwiggyTools } from '@/mcp/register-tools';
import { getUserByApiToken, type SafeUserProfile } from '@/services/auth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// REQ:M3
// REQ:M5
const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Authorization, Content-Type, Accept, Mcp-Session-Id, Last-Event-ID, MCP-Protocol-Version',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id',
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

const mcpHandler = createMcpHandler(
  (server) => {
    registerTwiggyTools(server, async (extra) => {
      const user = extra?.user as SafeUserProfile | undefined;
      if (!user) {
        throw new DomainError({
          code: 'UNAUTHORIZED',
          httpStatus: 401,
          message: 'Valid Bearer token required.',
        });
      }
      return user;
    });
  },
  {
    serverInfo: {
      name: 'twiggy-genie-mcp',
      version: '0.1.0',
    },
  },
);

const verifyToken = async (
  _req: Request,
  bearerToken?: string,
): Promise<AuthInfo | undefined> => {
  if (!bearerToken) return undefined;
  const db = await getDb();
  const resolved = await getUserByApiToken(db, bearerToken);
  if (!resolved) return undefined;

  return {
    token: bearerToken,
    clientId: resolved.user.id,
    scopes: resolved.scopes,
    extra: {
      userId: resolved.user.id,
      user: resolved.user,
      tokenId: resolved.tokenId,
    },
  };
};

const authenticatedHandler = withMcpAuth(mcpHandler, verifyToken, {
  required: true,
});

async function handle(req: Request): Promise<Response> {
  const res = await authenticatedHandler(req);
  return withCors(res);
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      ...CORS_HEADERS,
      'Access-Control-Max-Age': '86400',
    },
  });
}

export { handle as GET, handle as POST, handle as DELETE };
