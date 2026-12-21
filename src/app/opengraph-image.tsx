import { ImageResponse } from 'next/og';

export const alt = 'Twiggy Genie — Zero-Trust Food Ordering over MCP';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          height: '100%',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#FAF8F5',
          padding: '72px',
          color: '#181614',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div
            style={{
              width: '28px',
              height: '28px',
              borderRadius: '999px',
              backgroundColor: '#C2410C',
            }}
          />
          <span style={{ fontSize: '30px', fontWeight: 700, letterSpacing: '-0.02em' }}>
            Twiggy Genie
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div
            style={{
              fontSize: '64px',
              fontWeight: 700,
              lineHeight: 1.08,
              letterSpacing: '-0.03em',
              maxWidth: '980px',
            }}
          >
            Zero-trust food ordering over remote MCP.
          </div>
          <div style={{ fontSize: '26px', color: '#5A554E', maxWidth: '880px' }}>
            Postgres-enforced dietary, allergen, closed-restaurant, same-city, single-use
            confirmation_id, and &gt;₹2,000 double-confirmation guardrails.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            gap: '40px',
            borderTop: '2px solid #E5DFD5',
            paddingTop: '28px',
            fontSize: '22px',
            color: '#15803D',
            fontWeight: 600,
          }}
        >
          <span>120 Restaurants · 3,000 Dishes</span>
          <span>8/8 Injections Trapped</span>
          <span>Streamable HTTP /mcp</span>
        </div>
      </div>
    ),
    { ...size },
  );
}
