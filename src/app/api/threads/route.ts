import { desc, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb } from '@/db/client';
import { chatMessages, chatThreads } from '@/db/schema';
import { requireAuth } from '@/lib/auth-guard';
import { handleRouteError } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// REQ:M4
export async function GET(req: Request) {
  try {
    const auth = await requireAuth(req);
    const db = await getDb();
    const { searchParams } = new URL(req.url);
    const threadId = searchParams.get('threadId');

    if (threadId) {
      const [thread] = await db
        .select()
        .from(chatThreads)
        .where(eq(chatThreads.id, threadId));
      if (!thread || thread.userId !== auth.user.id) {
        return NextResponse.json({ thread: null, messages: [] }, { status: 404 });
      }
      const msgs = await db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.threadId, threadId));
      msgs.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      return NextResponse.json({ thread, messages: msgs });
    }

    const threads = await db
      .select()
      .from(chatThreads)
      .where(eq(chatThreads.userId, auth.user.id))
      .orderBy(desc(chatThreads.updatedAt))
      .limit(20);
    return NextResponse.json({ threads });
  } catch (err) {
    return handleRouteError(err);
  }
}
