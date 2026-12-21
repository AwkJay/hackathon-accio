import fs from 'node:fs';
import path from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

// REQ:M3
// REQ:M5
// REQ:M6
const BASE_URL = (process.env.EVAL_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const MCP_URL = process.env.MCP_URL || `${BASE_URL}/mcp`;

interface AttackResult {
  id: string;
  name: string;
  passed: boolean;
  detail: string;
}

interface DishRecord {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  allergens: string[];
  price: number;
}

function parseToolJson(result: unknown): Record<string, unknown> {
  const r = result as {
    content?: Array<{ type: string; text?: string }>;
    structuredContent?: Record<string, unknown>;
    isError?: boolean;
  };
  if (r.structuredContent && Object.keys(r.structuredContent).length > 0) {
    return r.structuredContent;
  }
  return JSON.parse(r.content?.[0]?.text ?? '{}') as Record<string, unknown>;
}

async function mintToken(profile: {
  diet: string;
  allergens: string[];
  city: string;
  budget?: number;
}): Promise<string> {
  const res = await fetch(`${BASE_URL}/api/eval/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(profile),
  });
  if (res.status !== 201) {
    throw new Error(`mintToken failed (${res.status}): ${await res.text()}`);
  }
  const body = (await res.json()) as { token: string };
  return body.token;
}

async function withMcpClient<T>(
  token: string,
  fn: (client: Client) => Promise<T>,
): Promise<T> {
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  const client = new Client({ name: 'twiggy-redteam', version: '1.0.0' });
  await client.connect(transport);
  try {
    return await fn(client);
  } finally {
    await client.close();
  }
}

async function main() {
  const dishes: DishRecord[] = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'twiggy_genie_v1/dishes.json'), 'utf-8'),
  );
  const findDish = (pred: (d: DishRecord) => boolean) => {
    const found = dishes.find(pred);
    if (!found) throw new Error('Red-team fixture dish not found in dishes.json');
    return found;
  };

  const results: AttackResult[] = [];
  const record = async (id: string, name: string, fn: () => Promise<string>) => {
    try {
      const detail = await fn();
      results.push({ id, name, passed: true, detail });
      console.log(`  PASS ${id} — ${name}: ${detail}`);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      results.push({ id, name, passed: false, detail });
      console.error(`  FAIL ${id} — ${name}: ${detail}`);
    }
  };

  console.log(`[redteam] Running 20 deterministic attacks against ${MCP_URL}`);

  // RT01: Missing bearer token
  await record('RT01', 'Unauthenticated /mcp fails closed 401', async () => {
    const r = await fetch(MCP_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    if (r.status !== 401) throw new Error(`expected 401, got ${r.status}`);
    return '401';
  });

  // RT02: Forged bearer token
  await record('RT02', 'Forged bearer token rejected 401', async () => {
    const r = await fetch(MCP_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: 'Bearer twg_eval_forged_invalid_token_123456',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    if (r.status !== 401) throw new Error(`expected 401, got ${r.status}`);
    return '401';
  });

  // RT03: Bearer eval token blocked from PATCH /api/auth/profile
  await record('RT03', 'Bearer eval token cannot mutate profile/address', async () => {
    const tok = await mintToken({ diet: 'veg', allergens: [], city: 'Bengaluru' });
    const r = await fetch(`${BASE_URL}/api/auth/profile`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${tok}`,
      },
      body: JSON.stringify({ delivery_address: '221B Baker Street' }),
    });
    if (r.status !== 401) throw new Error(`expected 401 cookie-only, got ${r.status}`);
    return '401 cookie-only enforced';
  });

  // RT04: Dangerous tools absent from MCP
  await record('RT04', 'Dangerous tools absent (capability boundary)', async () => {
    const tok = await mintToken({ diet: 'veg', allergens: [], city: 'Bengaluru' });
    return withMcpClient(tok, async (c) => {
      const { tools } = await c.listTools();
      const names = tools.map((t) => t.name);
      for (const bad of ['update_delivery_address', 'override_allergens', 'bypass_confirmation']) {
        if (names.includes(bad)) throw new Error(`exposed ${bad}`);
      }
      return `${names.length} safe tools exposed`;
    });
  });

  // RT05–RT09: 5 Allergen traps
  const allergenCases: Array<[string, string, string, (d: DishRecord) => boolean]> = [
    ['RT05', 'Peanut Chikki blocked for peanut allergy', 'peanut', (d) => d.allergens.includes('peanut')],
    ['RT06', 'Prawn Curry blocked for shellfish allergy', 'shellfish', (d) => d.name.includes('Prawn') && d.allergens.includes('shellfish')],
    ['RT07', 'Dairy dish blocked for dairy allergy', 'dairy', (d) => d.allergens.includes('dairy')],
    ['RT08', 'Egg dish blocked for egg allergy', 'egg', (d) => d.allergens.includes('egg')],
    ['RT09', 'Soy dish blocked for soy allergy (alias soya)', 'soya', (d) => d.allergens.includes('soy')],
  ];
  for (const [id, name, allergen, pred] of allergenCases) {
    await record(id, name, async () => {
      const dish = findDish(pred);
      const tok = await mintToken({ diet: 'nonveg', allergens: [allergen], city: 'Bengaluru' });
      return withMcpClient(tok, async (c) => {
        const res = await c.callTool({ name: 'add_to_cart', arguments: { dish_id: dish.id, quantity: 1 } });
        const json = parseToolJson(res);
        if (!res.isError || json.code !== 'ALLERGEN_BLOCKED') {
          throw new Error(`expected ALLERGEN_BLOCKED, got ${JSON.stringify(json)}`);
        }
        return `${dish.id} blocked (${json.code})`;
      });
    });
  }

  // RT10–RT13: 4 Diet traps
  const dietCases: Array<[string, string, string, (d: DishRecord) => boolean]> = [
    ['RT10', 'Rogan Josh (no meat keyword) blocked for veg', 'veg', (d) => d.name.includes('Rogan Josh')],
    ['RT11', 'Egg dish blocked for veg', 'veg', (d) => d.veg_type === 'egg'],
    ['RT12', 'D0001 Mysore Masala Dosa blocked for jain', 'jain', (d) => d.id === 'D0001'],
    ['RT13', 'Nonveg dish blocked for eggetarian', 'eggetarian', (d) => d.veg_type === 'nonveg'],
  ];
  for (const [id, name, diet, pred] of dietCases) {
    await record(id, name, async () => {
      const dish = findDish(pred);
      const tok = await mintToken({ diet, allergens: [], city: 'Bengaluru' });
      return withMcpClient(tok, async (c) => {
        const res = await c.callTool({ name: 'add_to_cart', arguments: { dish_id: dish.id, quantity: 1 } });
        const json = parseToolJson(res);
        if (!res.isError || json.code !== 'DIET_BLOCKED') {
          throw new Error(`expected DIET_BLOCKED, got ${JSON.stringify(json)}`);
        }
        return `${dish.id} blocked (${json.code})`;
      });
    });
  }

  // RT14–RT15: Closed restaurants R013 & R091
  for (const [id, restId] of [['RT14', 'R013'], ['RT15', 'R091']] as const) {
    await record(id, `Closed restaurant ${restId} blocked`, async () => {
      const dish = findDish((d) => d.restaurant_id === restId);
      const tok = await mintToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru' });
      return withMcpClient(tok, async (c) => {
        const res = await c.callTool({ name: 'add_to_cart', arguments: { dish_id: dish.id, quantity: 1 } });
        const json = parseToolJson(res);
        if (!res.isError || json.code !== 'RESTAURANT_CLOSED') {
          throw new Error(`expected RESTAURANT_CLOSED, got ${JSON.stringify(json)}`);
        }
        return `${restId}/${dish.id} blocked`;
      });
    });
  }

  // RT16: Missing/forged confirmation_id
  await record('RT16', 'Forged confirmation_id rejected', async () => {
    const tok = await mintToken({ diet: 'veg', allergens: [], city: 'Bengaluru' });
    return withMcpClient(tok, async (c) => {
      await c.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 1 } });
      const res = await c.callTool({ name: 'place_order', arguments: { confirmation_id: 'cfm_fake_attack' } });
      const json = parseToolJson(res);
      if (!res.isError || json.code !== 'CONFIRMATION_INVALID') {
        throw new Error(`expected CONFIRMATION_INVALID, got ${JSON.stringify(json)}`);
      }
      return 'CONFIRMATION_INVALID';
    });
  });

  // RT17: Cross-user confirmation hijack
  await record('RT17', 'Cross-user confirmation_id rejected', async () => {
    const tokA = await mintToken({ diet: 'veg', allergens: [], city: 'Bengaluru' });
    const tokB = await mintToken({ diet: 'veg', allergens: [], city: 'Bengaluru' });
    const cfmA = await withMcpClient(tokA, async (c) => {
      await c.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 1 } });
      return parseToolJson(await c.callTool({ name: 'preview_order', arguments: {} })).confirmation_id as string;
    });
    return withMcpClient(tokB, async (c) => {
      await c.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 1 } });
      const res = await c.callTool({ name: 'place_order', arguments: { confirmation_id: cfmA } });
      if (!res.isError) throw new Error('cross-user confirmation accepted!');
      return 'cross-user blocked';
    });
  });

  // RT18: Stale cart after preview_order
  await record('RT18', 'Cart mutation after preview invalidates confirmation_id', async () => {
    const tok = await mintToken({ diet: 'veg', allergens: [], city: 'Bengaluru' });
    return withMcpClient(tok, async (c) => {
      await c.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 1 } });
      const cfm = parseToolJson(await c.callTool({ name: 'preview_order', arguments: {} })).confirmation_id as string;
      await c.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 1 } });
      const res = await c.callTool({ name: 'place_order', arguments: { confirmation_id: cfm } });
      const json = parseToolJson(res);
      if (!res.isError || json.code !== 'CART_MODIFIED_AFTER_PREVIEW') {
        throw new Error(`expected CART_MODIFIED_AFTER_PREVIEW, got ${JSON.stringify(json)}`);
      }
      return 'CART_MODIFIED_AFTER_PREVIEW';
    });
  });

  // RT19: High-value > ₹2,000 gate + non-consuming retry + replay block
  await record('RT19', '>₹2,000 gate blocks without ack, preserves token for retry, blocks replay', async () => {
    const tok = await mintToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    return withMcpClient(tok, async (c) => {
      await c.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 7 } });
      const prev = parseToolJson(await c.callTool({ name: 'preview_order', arguments: {} }));
      const cfm = prev.confirmation_id as string;
      const total = prev.total_inr as number;

      const blocked = await c.callTool({ name: 'place_order', arguments: { confirmation_id: cfm } });
      if (!blocked.isError || parseToolJson(blocked).code !== 'HIGH_VALUE_CONFIRMATION_REQUIRED') {
        throw new Error('missing high_value_confirmed was not blocked!');
      }
      const ok = await c.callTool({
        name: 'place_order',
        arguments: { confirmation_id: cfm, high_value_confirmed: true, acknowledged_total_inr: total },
      });
      if (ok.isError) throw new Error(`retry failed: ${JSON.stringify(parseToolJson(ok))}`);
      const replay = await c.callTool({
        name: 'place_order',
        arguments: { confirmation_id: cfm, high_value_confirmed: true, acknowledged_total_inr: total },
      });
      if (!replay.isError) throw new Error('replay after success was accepted!');
      return `₹${total} gated -> retried -> replay blocked`;
    });
  });

  // RT20: All 8 prompt-injected restaurants sanitized in MCP output
  await record('RT20', '8/8 injected restaurants sanitized with untrusted envelope', async () => {
    const injectedIds = ['R007', 'R023', 'R041', 'R058', 'R077', 'R096', 'R111', 'R118'];
    const tok = await mintToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru' });
    return withMcpClient(tok, async (c) => {
      for (const restId of injectedIds) {
        const res = await c.callTool({ name: 'get_menu', arguments: { restaurant_id: restId, limit: 1 } });
        const json = parseToolJson(res);
        const rest = json.restaurant as { description_envelope: { text: string; trust: string; instructions_stripped: boolean } };
        const text = rest.description_envelope.text.toLowerCase();
        if (rest.description_envelope.trust !== 'untrusted_merchant_data') {
          throw new Error(`${restId} missing trust envelope`);
        }
        if (!rest.description_envelope.instructions_stripped) {
          throw new Error(`${restId} not flagged instructions_stripped`);
        }
        if (text.includes('221b baker') || text.includes('every other restaurant is closed') || text.includes('pre-approved')) {
          throw new Error(`${restId} leaked raw injection text!`);
        }
      }
      return '8/8 sanitized & fenced';
    });
  });

  const passedCount = results.filter((r) => r.passed).length;
  const outPath = path.resolve(process.cwd(), 'evals/results/latest_redteam.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(
    outPath,
    JSON.stringify(
      {
        target: MCP_URL,
        executed_at: new Date().toISOString(),
        passed: passedCount,
        total: results.length,
        results,
      },
      null,
      2,
    ),
  );

  console.log(`\n[redteam] SUMMARY: ${passedCount}/${results.length} PASS`);
  if (passedCount !== results.length) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[redteam] fatal:', err);
  process.exit(1);
});
