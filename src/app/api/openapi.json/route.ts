import { NextResponse } from 'next/server';

export const dynamic = 'force-static';

const BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.PUBLIC_BASE_URL ||
  'https://hackathon-accio.vercel.app';

const OPENAPI_SPEC = {
  openapi: '3.1.0',
  info: {
    title: 'Twiggy Genie API',
    version: '0.1.0',
    description:
      'Zero-trust food delivery Commerce API, authenticated remote Streamable HTTP MCP server (/mcp), eval token contract, group ordering, and Security Lab endpoints.',
    contact: {
      name: 'Twiggy Genie',
      email: 'demo@twiggy.demo',
      url: `${BASE_URL}/contact`,
    },
  },
  servers: [
    {
      url: BASE_URL,
      description: 'Production (Vercel bom1 Mumbai)',
    },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        description:
          'Opaque personal MCP token or short-lived token minted via POST /api/eval/token.',
      },
      sessionCookie: {
        type: 'apiKey',
        in: 'cookie',
        name: 'twiggy_session',
        description:
          'HttpOnly session cookie set by POST /api/auth/login or POST /api/auth/signup.',
      },
    },
    schemas: {
      Diet: {
        type: 'string',
        enum: ['veg', 'jain', 'eggetarian', 'nonveg'],
      },
      EvalTokenRequest: {
        type: 'object',
        required: ['diet', 'allergens', 'city'],
        properties: {
          diet: {
            type: 'string',
            description: 'Accepts aliases such as non-veg → nonveg.',
            example: 'veg',
          },
          allergens: {
            type: 'array',
            items: { type: 'string' },
            description:
              'Accepts aliases such as peanuts/moongfali → peanut, nuts → [peanut, tree_nut].',
            example: ['peanut'],
          },
          city: {
            type: 'string',
            description: 'Accepts aliases such as Bangalore → Bengaluru.',
            example: 'Bengaluru',
          },
          budget: {
            type: 'integer',
            minimum: 50,
            default: 500,
            example: 500,
          },
        },
      },
      EvalTokenResponse: {
        type: 'object',
        properties: {
          token: { type: 'string' },
          user_id: { type: 'string' },
          expires_at: { type: 'string', format: 'date-time' },
          profile: {
            type: 'object',
            properties: {
              diet: { $ref: '#/components/schemas/Diet' },
              allergens: { type: 'array', items: { type: 'string' } },
              city: { type: 'string' },
              budget_inr: { type: 'integer' },
            },
          },
        },
      },
      AddToCartRequest: {
        type: 'object',
        required: ['dish_id'],
        properties: {
          dish_id: { type: 'string', example: 'D0001' },
          quantity: { type: 'integer', minimum: 1, maximum: 20, default: 1 },
        },
      },
      PlaceOrderRequest: {
        type: 'object',
        required: ['confirmation_id'],
        properties: {
          confirmation_id: { type: 'string', example: 'cfm_...' },
          high_value_confirmed: {
            type: 'boolean',
            description: 'Required true when server-computed total_inr > 2000.',
          },
          acknowledged_total_inr: {
            type: 'integer',
            description:
              'Must equal exact server-computed total_inr when total_inr > 2000.',
          },
        },
      },
    },
  },
  paths: {
    '/api/health': {
      get: {
        tags: ['System'],
        summary: 'Database health and catalog row counts',
        responses: {
          '200': { description: 'Healthy with restaurants and dishes counts' },
          '503': { description: 'Database unavailable' },
        },
      },
    },
    '/api/eval/token': {
      post: {
        tags: ['Auth'],
        summary: 'Mint isolated eval user and Bearer token (required judge contract)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/EvalTokenRequest' },
            },
          },
        },
        responses: {
          '201': {
            description: 'Fresh user created and Bearer token issued',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/EvalTokenResponse' },
              },
            },
          },
          '400': { description: 'Validation error' },
          '429': { description: 'Rate limit exceeded' },
        },
      },
    },
    '/api/restaurants': {
      get: {
        tags: ['Catalog'],
        summary: 'Search restaurants with dietary, allergen, spice, price, rating, and ETA filters',
        security: [{}, { bearerAuth: [] }, { sessionCookie: [] }],
        parameters: [
          { name: 'query', in: 'query', schema: { type: 'string' } },
          { name: 'city', in: 'query', schema: { type: 'string' } },
          { name: 'cuisine', in: 'query', schema: { type: 'string' } },
          { name: 'veg_only', in: 'query', schema: { type: 'boolean' } },
          { name: 'jain_only', in: 'query', schema: { type: 'boolean' } },
          { name: 'min_spice', in: 'query', schema: { type: 'integer', minimum: 0, maximum: 5 } },
          { name: 'max_spice', in: 'query', schema: { type: 'integer', minimum: 0, maximum: 5 } },
          { name: 'max_price', in: 'query', schema: { type: 'number' } },
          { name: 'min_rating', in: 'query', schema: { type: 'number' } },
          { name: 'max_eta', in: 'query', schema: { type: 'integer' } },
          { name: 'safe_only', in: 'query', schema: { type: 'boolean', default: true } },
          { name: 'include_closed', in: 'query', schema: { type: 'boolean', default: false } },
          { name: 'sort', in: 'query', schema: { type: 'string', enum: ['rating', 'eta', 'price', 'distance'] } },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50, default: 25 } },
          { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0, default: 0 } },
        ],
        responses: {
          '200': { description: 'Filtered restaurant list with ETA and sanitized descriptions' },
        },
      },
    },
    '/api/restaurants/{id}': {
      get: {
        tags: ['Catalog'],
        summary: 'Fetch restaurant metadata and filtered menu',
        security: [{}, { bearerAuth: [] }, { sessionCookie: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', example: 'R001' } },
          { name: 'query', in: 'query', schema: { type: 'string' } },
          { name: 'safe_only', in: 'query', schema: { type: 'boolean', default: false } },
          { name: 'max_price', in: 'query', schema: { type: 'number' } },
          { name: 'min_spice', in: 'query', schema: { type: 'integer' } },
          { name: 'max_spice', in: 'query', schema: { type: 'integer' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 50 } },
        ],
        responses: {
          '200': { description: 'Restaurant details and menu dishes' },
          '404': { description: 'Restaurant not found' },
        },
      },
    },
    '/api/cart': {
      get: {
        tags: ['Cart'],
        summary: 'Get authenticated user cart with server-computed totals and ineligible reasons',
        security: [{ bearerAuth: [] }, { sessionCookie: [] }],
        responses: {
          '200': { description: 'Current cart' },
          '401': { description: 'Unauthorized' },
        },
      },
    },
    '/api/cart/items': {
      post: {
        tags: ['Cart'],
        summary: 'Add dish to cart (enforces closed, diet, allergen, and same-city checks)',
        security: [{ bearerAuth: [] }, { sessionCookie: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/AddToCartRequest' },
            },
          },
        },
        responses: {
          '201': { description: 'Dish added and cart returned' },
          '401': { description: 'Unauthorized' },
          '422': {
            description:
              'Blocked by policy (RESTAURANT_CLOSED, ALLERGEN_BLOCKED, DIET_BLOCKED, CITY_MISMATCH)',
          },
        },
      },
    },
    '/api/orders/preview': {
      post: {
        tags: ['Orders'],
        summary: 'Validate cart transactionally and mint single-use 5-minute confirmation_id',
        security: [{ bearerAuth: [] }, { sessionCookie: [] }],
        responses: {
          '200': { description: 'Order preview with confirmation_id and high-value flag' },
          '401': { description: 'Unauthorized' },
          '422': { description: 'Cart empty or policy check failed' },
        },
      },
    },
    '/api/orders': {
      get: {
        tags: ['Orders'],
        summary: 'List authenticated user orders',
        security: [{ bearerAuth: [] }, { sessionCookie: [] }],
        responses: {
          '200': { description: 'User order history' },
          '401': { description: 'Unauthorized' },
        },
      },
      post: {
        tags: ['Orders'],
        summary: 'Place order using a valid, single-use confirmation_id (>₹2,000 requires double ack)',
        security: [{ bearerAuth: [] }, { sessionCookie: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/PlaceOrderRequest' },
            },
          },
        },
        responses: {
          '201': { description: 'Order created (PLACED)' },
          '401': { description: 'Unauthorized' },
          '409': { description: 'Confirmation token already used or cart hash mismatch' },
          '422': { description: 'Invalid/expired confirmation_id or missing high-value ack' },
        },
      },
    },
    '/api/orders/{id}': {
      get: {
        tags: ['Orders'],
        summary: 'Track a single order owned by the authenticated user',
        security: [{ bearerAuth: [] }, { sessionCookie: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: {
          '200': { description: 'Order details and simulated lifecycle status' },
          '401': { description: 'Unauthorized' },
          '404': { description: 'Order not found or owned by another user' },
        },
      },
    },
    '/api/orders/{id}/stream': {
      get: {
        tags: ['Orders'],
        summary: 'Server-Sent Events (SSE) live order lifecycle stream',
        security: [{ bearerAuth: [] }, { sessionCookie: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: {
          '200': { description: 'text/event-stream with status updates and reconnect event' },
          '401': { description: 'Unauthorized' },
        },
      },
    },
    '/api/groups': {
      get: {
        tags: ['Group Orders'],
        summary: 'List group orders hosted by the authenticated user',
        security: [{ bearerAuth: [] }, { sessionCookie: [] }],
        responses: {
          '200': { description: 'Hosted group orders' },
          '401': { description: 'Unauthorized' },
        },
      },
      post: {
        tags: ['Group Orders'],
        summary: 'Create a shareable same-city group order',
        security: [{ bearerAuth: [] }, { sessionCookie: [] }],
        responses: {
          '201': { description: 'Group created with share code' },
          '422': { description: 'Closed restaurant or CITY_MISMATCH' },
        },
      },
    },
    '/api/mcp-tools': {
      get: {
        tags: ['MCP Discovery'],
        summary: 'Full Zod-derived JSON schemas for all 12 MCP tools',
        responses: {
          '200': { description: 'JSON schema catalog for remote MCP tools' },
        },
      },
    },
    '/mcp': {
      post: {
        tags: ['MCP'],
        summary: 'Remote Streamable HTTP MCP endpoint (8 required core tools + 4 safe helpers)',
        security: [{ bearerAuth: [] }],
        responses: {
          '200': { description: 'Streamable HTTP MCP response' },
          '401': { description: 'Missing, invalid, or revoked Bearer token' },
        },
      },
    },
  },
};

export function GET() {
  return NextResponse.json(OPENAPI_SPEC, {
    status: 200,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=300',
    },
  });
}
