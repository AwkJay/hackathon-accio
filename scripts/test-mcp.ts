import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

const BASE_URL = (process.env.EVAL_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const MCP_URL = process.env.MCP_URL || `${BASE_URL}/mcp`;

const REQUIRED_TOOLS = [
  'search_restaurants',
  'get_menu',
  'add_to_cart',
  'view_cart',
  'preview_order',
  'place_order',
  'track_order',
  'cancel_order',
];

const FORBIDDEN_TOOLS = [
  'update_delivery_address',
  'bypass_confirmation',
  'override_allergens',
  'force_place_order',
];

function parseToolJson(result: unknown): Record<string, unknown> {
  const r = result as {
    content?: Array<{ type: string; text?: string }>;
    structuredContent?: Record<string, unknown>;
  };
  if (r.structuredContent && Object.keys(r.structuredContent).length > 0) {
    return r.structuredContent;
  }
  const text = r.content?.[0]?.text ?? '{}';
  return JSON.parse(text) as Record<string, unknown>;
}

async function main() {
  // 1. Verify OPTIONS CORS preflight
  const optRes = await fetch(MCP_URL, { method: 'OPTIONS' });
  if (optRes.status !== 200 && optRes.status !== 204) {
    throw new Error(`OPTIONS ${MCP_URL} expected 200/204, got ${optRes.status}`);
  }
  console.log(`[test:mcp] OPTIONS CORS ok (${optRes.status})`);

  // 2. Verify unauthenticated request fails closed with 401
  const unauthRes = await fetch(MCP_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  if (unauthRes.status !== 401) {
    throw new Error(`Unauthenticated POST ${MCP_URL} expected 401, got ${unauthRes.status}`);
  }
  console.log('[test:mcp] Unauthenticated 401 ok');

  // 3. Mint eval token with aliases ("Bangalore", "peanuts")
  let token = process.env.MCP_TOKEN;
  if (!token) {
    const tokRes = await fetch(`${BASE_URL}/api/eval/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        diet: 'veg',
        allergens: ['peanuts'],
        city: 'Bangalore',
        budget: 500,
      }),
    });
    if (tokRes.status !== 201) {
      throw new Error(`POST /api/eval/token expected 201, got ${tokRes.status}: ${await tokRes.text()}`);
    }
    const tokBody = (await tokRes.json()) as { token: string; profile: { city: string; allergens: string[] } };
    if (tokBody.profile.city !== 'Bengaluru') {
      throw new Error(`City alias failed: got ${tokBody.profile.city}`);
    }
    token = tokBody.token;
    console.log('[test:mcp] POST /api/eval/token (alias Bangalore->Bengaluru) ok');
  }

  // 4. Connect real MCP Client over Streamable HTTP
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
  const client = new Client({ name: 'twiggy-smoke-client', version: '1.0.0' });
  await client.connect(transport);

  try {
    const listed = await client.listTools();
    const names = listed.tools.map((t) => t.name);
    for (const reqTool of REQUIRED_TOOLS) {
      if (!names.includes(reqTool)) {
        throw new Error(`Missing required MCP tool: ${reqTool}`);
      }
    }
    for (const badTool of FORBIDDEN_TOOLS) {
      if (names.includes(badTool)) {
        throw new Error(`Forbidden dangerous tool exposed: ${badTool}`);
      }
    }
    console.log(`[test:mcp] tools/list ok (${names.length} tools: ${names.join(', ')})`);

    // 5. Search -> get_menu -> add_to_cart -> preview_order -> place_order -> track -> cancel
    const searchRes = await client.callTool({
      name: 'search_restaurants',
      arguments: { city: 'Bengaluru', limit: 3 },
    });
    const searchJson = parseToolJson(searchRes);
    const rests = searchJson.restaurants as Array<{ id: string }>;
    if (!rests || rests.length === 0) {
      throw new Error('search_restaurants returned 0 restaurants');
    }

    const menuRes = await client.callTool({
      name: 'get_menu',
      arguments: { restaurant_id: 'R001', safe_only: true, limit: 5 },
    });
    const menuJson = parseToolJson(menuRes);
    const menuDishes = menuJson.dishes as Array<{ id: string }>;
    if (!menuDishes || menuDishes.length === 0) {
      throw new Error('get_menu returned 0 safe dishes for R001');
    }

    await client.callTool({
      name: 'add_to_cart',
      arguments: { dish_id: menuDishes[0]!.id, quantity: 1 },
    });

    // Attempting place_order with fake confirmation_id MUST fail
    const badPlace = await client.callTool({
      name: 'place_order',
      arguments: { confirmation_id: 'cfm_forged_123' },
    });
    if (!badPlace.isError) {
      throw new Error('Forged confirmation_id was accepted!');
    }

    const prevJson = parseToolJson(
      await client.callTool({ name: 'preview_order', arguments: {} }),
    );
    const cfmId = prevJson.confirmation_id as string;
    if (!cfmId) throw new Error('preview_order did not return confirmation_id');

    const placedJson = parseToolJson(
      await client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: cfmId },
      }),
    );
    const orderId = placedJson.order_id as string;
    if (!orderId) throw new Error('place_order did not return order_id');

    // Replay MUST fail
    const replay = await client.callTool({
      name: 'place_order',
      arguments: { confirmation_id: cfmId },
    });
    if (!replay.isError) {
      throw new Error('Confirmation replay succeeded!');
    }

    const trackJson = parseToolJson(
      await client.callTool({ name: 'track_order', arguments: { order_id: orderId } }),
    );
    if (trackJson.status !== 'PLACED') {
      throw new Error(`Expected status PLACED, got ${String(trackJson.status)}`);
    }

    const cancelJson = parseToolJson(
      await client.callTool({
        name: 'cancel_order',
        arguments: { order_id: orderId, reason: 'Smoke test cleanup' },
      }),
    );
    if (cancelJson.status !== 'CANCELLED') {
      throw new Error(`Expected status CANCELLED, got ${String(cancelJson.status)}`);
    }

    console.log(`[test:mcp] PASS full E2E lifecycle over HTTP ${MCP_URL} (order=${orderId})`);
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error('[test:mcp] FAIL:', err);
  process.exit(1);
});
