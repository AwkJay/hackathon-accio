import { getDb } from '@/db/client';
import { requireAuth } from '@/lib/auth-guard';
import { handleRouteError } from '@/lib/http';
import { getOrderById } from '@/services/order.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// REQ:G3
// Serverless-safe SSE stream driven by deterministic timestamp simulator
export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  let auth;
  try {
    auth = await requireAuth(req);
  } catch (err) {
    return handleRouteError(err);
  }

  const { id } = await context.params;
  const db = await getDb();

  // Verify ownership before opening SSE stream (returns 404 on cross-user ID)
  let initial;
  try {
    initial = await getOrderById(db, auth.user.id, id);
  } catch (err) {
    return handleRouteError(err);
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      let lastSignature = `${initial.status}:${initial.events.length}`;

      const push = (payload: unknown) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };

      push(initial);

      if (initial.status === 'DELIVERED' || initial.status === 'CANCELLED') {
        closed = true;
        controller.close();
        return;
      }

      const maxDurationMs = 55_000;
      const startedAt = Date.now();
      const interval = setInterval(async () => {
        if (closed || req.signal.aborted) {
          closed = true;
          clearInterval(interval);
          try {
            controller.close();
          } catch {
            // Stream already closed by client disconnect
          }
          return;
        }
        if (Date.now() - startedAt > maxDurationMs) {
          try {
            controller.enqueue(encoder.encode(`event: reconnect\ndata: {"reason":"window_rollover"}\n\n`));
          } catch {
            // ignore
          }
          closed = true;
          clearInterval(interval);
          try {
            controller.close();
          } catch {
            // ignore
          }
          return;
        }
        try {
          const latest = await getOrderById(db, auth.user.id, id);
          const sig = `${latest.status}:${latest.events.length}`;
          if (sig !== lastSignature || latest.next_status_in_seconds !== null) {
            lastSignature = sig;
            push(latest);
          } else {
            controller.enqueue(encoder.encode(`: keepalive\n\n`));
          }
          if (latest.status === 'DELIVERED' || latest.status === 'CANCELLED') {
            closed = true;
            clearInterval(interval);
            controller.close();
          }
        } catch {
          closed = true;
          clearInterval(interval);
          try {
            controller.close();
          } catch {
            // ignore
          }
        }
      }, 2000);

      req.signal.addEventListener('abort', () => {
        closed = true;
        clearInterval(interval);
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
      Connection: 'keep-alive',
    },
  });
}
