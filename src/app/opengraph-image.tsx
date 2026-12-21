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
          backgroundColor: '#F7F8FA',
          padding: '72px',
          color: '#0F172A',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div
            style={{
              width: '28px',
              height: '28px',
              borderRadius: '8px',
              backgroundColor: '#0F766E',
            }}
          />
          <span style={{ fontSize: '30px', fontWeight: 700, letterSpacing: '-0.03em' }}>
            Twiggy Genie
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div
            style={{
              fontSize: '64px',
              fontWeight: 700,
              lineHeight: 1.06,
              letterSpacing: '-0.035em',
              maxWidth: '980px',
            }}
          >
            Order safely from any AI assistant.
          </div>
          <div style={{ fontSize: '26px', color: '#475569', maxWidth: '880px' }}>
            Remote Streamable HTTP MCP server with Postgres-enforced dietary, allergen,
            closed-restaurant, same-city, single-use confirmation_id, and &gt;₹2,000 gates.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            gap: '40px',
            borderTop: '2px solid #E2E6ED',
            paddingTop: '28px',
            fontSize: '22px',
            color: '#0F766E',
            fontWeight: 600,
          }}
        >
          <span>120 Restaurants · 3,000 Dishes</span>
          <span>8/8 Injections Sanitized</span>
          <span>29/29 Red-Team Verified</span>
        </div>
      </div>
    ),
    { ...size },
  );
}
