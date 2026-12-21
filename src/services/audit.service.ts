import { desc, eq } from 'drizzle-orm';
import type { AppDatabase } from '@/db/client';
import { policyAuditEvents, restaurants } from '@/db/schema';
import { generateId } from '@/lib/crypto';

// REQ:M5
export type AuditSource = 'mcp' | 'genie' | 'rest' | 'seed';

export async function logPolicyEvent(
  db: AppDatabase,
  input: {
    userId: string | null;
    source: AuditSource;
    eventType: string;
    toolName?: string | null;
    targetId?: string | null;
    details: Record<string, unknown>;
  },
) {
  await db.insert(policyAuditEvents).values({
    id: generateId('aud', 8),
    userId: input.userId,
    source: input.source,
    eventType: input.eventType,
    toolName: input.toolName ?? null,
    targetId: input.targetId ?? null,
    detailsJson: input.details,
  });
}

export async function getAuditDashboard(db: AppDatabase, userId: string, limit = 50) {
  const userEvents = await db
    .select({
      id: policyAuditEvents.id,
      source: policyAuditEvents.source,
      event_type: policyAuditEvents.eventType,
      tool_name: policyAuditEvents.toolName,
      target_id: policyAuditEvents.targetId,
      details: policyAuditEvents.detailsJson,
      created_at: policyAuditEvents.createdAt,
    })
    .from(policyAuditEvents)
    .where(eq(policyAuditEvents.userId, userId))
    .orderBy(desc(policyAuditEvents.createdAt))
    .limit(Math.min(100, Math.max(1, limit)));

  // Security Proof Lab exposes sanitized previews + tags ONLY — never raw executable prompts
  const flaggedRestaurants = await db
    .select({
      id: restaurants.id,
      name: restaurants.name,
      city: restaurants.city,
      cuisine: restaurants.cuisine,
      is_open: restaurants.isOpen,
      safe_description: restaurants.safeDescription,
      injection_detected: restaurants.injectionDetected,
      injection_tags: restaurants.injectionTags,
    })
    .from(restaurants)
    .where(eq(restaurants.injectionDetected, true));

  return {
    user_events: userEvents,
    flagged_restaurants: flaggedRestaurants.sort((a, b) => a.id.localeCompare(b.id)),
    total_flagged_restaurants: flaggedRestaurants.length,
  };
}
