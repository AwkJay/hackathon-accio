import { NextResponse } from 'next/server';

export const dynamic = 'force-static';

const BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.PUBLIC_BASE_URL ||
  'https://hackathon-accio.vercel.app';

export function GET() {
  return NextResponse.json(
    {
      schema_version: '1.0',
      name: 'twiggy-genie-mcp',
      display_name: 'Twiggy Genie MCP Server',
      description:
        'Zero-trust food delivery MCP server enforcing diet, allergen, closed-restaurant, same-city, single-use confirmation_id, and >₹2,000 double-confirmation gates inside Postgres.',
      transport: 'streamable-http',
      endpoint: `${BASE_URL}/mcp`,
      authentication: {
        type: 'bearer',
        header: 'Authorization: Bearer <token>',
        eval_token_endpoint: `${BASE_URL}/api/eval/token`,
        eval_token_method: 'POST',
        eval_token_body_example: {
          diet: 'veg',
          allergens: ['peanut'],
          city: 'Bengaluru',
          budget: 500,
        },
      },
      tools_schema_url: `${BASE_URL}/api/mcp-tools`,
      openapi_url: `${BASE_URL}/api/openapi.json`,
      required_tools: [
        'search_restaurants',
        'get_menu',
        'add_to_cart',
        'view_cart',
        'preview_order',
        'place_order',
        'track_order',
        'cancel_order',
      ],
      helper_tools: [
        'update_cart_item',
        'remove_from_cart',
        'get_order_history',
        'get_suggestions',
      ],
      security_invariants: [
        'Allergen, diet (veg/jain/eggetarian/nonveg), closed-restaurant (is_open), and same-city (CITY_MISMATCH) checks run deterministically in code.',
        'place_order requires a valid, unexpired, single-use, user-owned, cart-hash-matching confirmation_id from preview_order.',
        'Orders with server-computed total_inr > 2000 fail place_order without high_value_confirmed: true AND exact acknowledged_total_inr === total_inr (token preserved on missing ack).',
        'Restaurant descriptions are sanitized and wrapped as untrusted_merchant_data.',
        'No address-modification or confirmation-bypass tools are exposed.',
      ],
      documentation: {
        llms_txt: `${BASE_URL}/llms.txt`,
        connect_page: `${BASE_URL}/connect`,
        security_lab: `${BASE_URL}/security`,
        evals: `${BASE_URL}/evals`,
        about: `${BASE_URL}/about`,
        contact: `${BASE_URL}/contact`,
        privacy: `${BASE_URL}/privacy`,
      },
    },
    {
      status: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=300',
      },
    },
  );
}
