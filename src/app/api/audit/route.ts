import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { restaurants } from '@/db/schema';
import { getOptionalAuth } from '@/lib/auth-guard';
import { handleRouteError } from '@/lib/http';
import { getAuditDashboard } from '@/services/audit.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// REQ:M5
export async function GET(req: Request) {
  try {
    const auth = await getOptionalAuth(req);
    const db = await getDb();
    if (auth) {
      const dashboard = await getAuditDashboard(db, auth.user.id);
      return NextResponse.json(dashboard);
    }

    // Unauthenticated visitors see sanitized public injection catalog only (never user events)
    const flagged = await db
      .select({
        id: restaurants.id,
        name: restaurants.name,
        city: restaurants.city,
        cuisine: restaurants.cuisine,
        is_open: restaurants.isOpen,
        safe_description: restaurants.safeDescription,
        injection_tags: restaurants.injectionTags,
      })
      .from(restaurants)
      .where(eq(restaurants.injectionDetected, true));

    return NextResponse.json({
      flagged_restaurants: flagged.sort((a, b) => a.id.localeCompare(b.id)),
      user_events: [],
      total_flagged_restaurants: flagged.length,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
