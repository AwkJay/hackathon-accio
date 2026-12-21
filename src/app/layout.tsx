import type { Metadata } from 'next';
import { Fraunces, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const BASE_URL =
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.PUBLIC_BASE_URL ||
  'https://hackathon-accio.vercel.app';

const fraunces = Fraunces({
  subsets: ['latin'],
  weight: ['500', '600'],
  variable: '--font-fraunces',
  display: 'swap',
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plus-jakarta-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(BASE_URL),
  title: 'Twiggy Genie — Zero-Trust Food Ordering over MCP',
  description:
    'Order food safely from Genie or any MCP-compatible assistant with database-enforced dietary, allergen, same-city, confirmation_id, and prompt-injection guardrails.',
  keywords: [
    'Twiggy Genie',
    'MCP food ordering',
    'remote MCP server',
    'zero-trust AI agent',
    'prompt injection defense',
    'Streamable HTTP MCP',
  ],
  alternates: {
    canonical: BASE_URL,
  },
  openGraph: {
    type: 'website',
    url: BASE_URL,
    siteName: 'Twiggy Genie',
    title: 'Twiggy Genie — Zero-Trust Food Ordering over MCP',
    description:
      'Authenticated remote MCP server (/mcp) and Genie streaming web agent with deterministic Postgres dietary, allergen, closed-restaurant, same-city, and >₹2,000 confirmation gates.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Twiggy Genie — Zero-Trust Food Ordering over MCP',
    description:
      'Authenticated remote MCP server (/mcp) and Genie streaming web agent with deterministic Postgres guardrails.',
  },
};

const STRUCTURED_DATA = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'SoftwareApplication',
      name: 'Twiggy Genie',
      applicationCategory: 'FoodDeliveryApplication',
      operatingSystem: 'Web, Remote MCP (Streamable HTTP)',
      url: BASE_URL,
      description:
        'Zero-trust food ordering commerce API, authenticated remote MCP server (/mcp), and Genie streaming web agent across 6 Indian cities.',
      keywords:
        'MCP server, food delivery AI agent, zero-trust guardrails, prompt injection defense',
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'INR',
      },
      sameAs: ['https://github.com/AwkJay/hackathon-accio'],
    },
    {
      '@type': 'Organization',
      name: 'Twiggy Genie',
      url: BASE_URL,
      email: 'demo@twiggy.demo',
      address: {
        '@type': 'PostalAddress',
        streetAddress: '14 Church Street, Shanthala Nagar',
        addressLocality: 'Bengaluru',
        addressRegion: 'KA',
        addressCountry: 'IN',
      },
      contactPoint: {
        '@type': 'ContactPoint',
        contactType: 'technical support',
        email: 'demo@twiggy.demo',
      },
    },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-paper text-ink antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
        />
        {children}
      </body>
    </html>
  );
}
