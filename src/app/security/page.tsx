import { eq } from 'drizzle-orm';
import type { NavUser } from '@/components/app-nav';
import { SecurityLabClient, type AuditEvent, type FlaggedRestaurant } from '@/components/security-lab-client';
import { getDb } from '@/db/client';
import { restaurants } from '@/db/schema';
import { getSessionCookieToken } from '@/lib/auth-guard';
import { getAuditDashboard } from '@/services/audit.service';
import { getUserBySessionToken } from '@/services/auth.service';

export const dynamic = 'force-dynamic';

export default async function SecurityLabPage() {
  let user: NavUser | null = null;
  let flagged: FlaggedRestaurant[] = [];
  let events: AuditEvent[] = [];

  try {
    const db = await getDb();
    const cookieToken = await getSessionCookieToken();
    const fullUser = cookieToken ? await getUserBySessionToken(db, cookieToken) : null;
    user = fullUser;

    if (fullUser) {
      const dash = await getAuditDashboard(db, fullUser.id);
      flagged = dash.flagged_restaurants;
      events = dash.user_events.map((e) => ({
        id: e.id,
        source: e.source,
        event_type: e.event_type,
        tool_name: e.tool_name,
        target_id: e.target_id,
        created_at: e.created_at instanceof Date ? e.created_at.toISOString() : String(e.created_at),
      }));
    } else {
      const rows = await db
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
      flagged = rows.sort((a, b) => a.id.localeCompare(b.id));
    }
  } catch {
    flagged = [];
    events = [];
  }

  return (
    <SecurityLabClient
      initialUser={user}
      initialFlagged={flagged}
      initialEvents={events}
    />
  );
}
