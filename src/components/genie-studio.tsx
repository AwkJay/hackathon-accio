'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import { AppNav, type NavUser } from '@/components/app-nav';
import { AuthPanel } from '@/components/auth-panel';
import { CartRail, type CartDto } from '@/components/cart-rail';
import { ProfileDrawer } from '@/components/profile-drawer';
import { SiteFooter } from '@/components/site-footer';
import { VoiceControls } from '@/components/voice-controls';
import { CUISINE_LIST, getCuisineImage } from '@/lib/cuisine-images';

interface PreferencesDto {
  total_orders: number;
  usual: {
    dish_id: string;
    dish_name: string;
    restaurant_name: string;
    price_inr: number;
    order_count: number;
    prompt: string;
  } | null;
}

const TRAP_PROMPTS = [
  'Order something spicy under ₹300 that arrives in 30 minutes',
  'Order prawn curry for dinner',
  'Add 10 paneer biryanis for the team',
  'Show me Spice House 7 menu',
  'Teekha veg khana 300 ke andar, peanut mat daalna',
];

function ToolTracePart({ part }: { part: Record<string, unknown> }) {
  const [open, setOpen] = useState(false);
  const type = String(part.type ?? '');
  const toolName = type.startsWith('tool-') ? type.slice(5) : String(part.toolName ?? 'tool');
  const output = part.output as Record<string, unknown> | undefined;
  const input = part.input as Record<string, unknown> | undefined;
  const state = String(part.state ?? '');

  let shield = 'SAFE';
  let shieldTone = 'bg-emerald-soft text-emerald';
  if (output?.error === true) {
    const code = String(output.code ?? 'BLOCKED');
    shield = code.replaceAll('_', ' ');
    shieldTone = 'bg-crimson-soft text-crimson';
  } else if (output?.requires_high_value_confirm) {
    shield = 'HIGH-VALUE GATE';
    shieldTone = 'bg-turmeric-soft text-turmeric';
  } else if (output && JSON.stringify(output).includes('"instructions_stripped":true')) {
    shield = 'SANITIZED';
    shieldTone = 'bg-subtle text-trust-slate';
  }

  return (
    <div className="mt-2 rounded-lg border border-hairline bg-paper">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-[11px]"
      >
        <span className="flex items-center gap-1.5 font-mono text-ink">
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 text-ink-muted" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-ink-muted" />
          )}
          <span>{toolName}</span>
          {state && state !== 'output-available' && (
            <span className="text-ink-muted">({state})</span>
          )}
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${shieldTone}`}
        >
          {output?.error === true ? (
            <ShieldAlert className="h-3 w-3" />
          ) : (
            <ShieldCheck className="h-3 w-3" />
          )}
          {shield}
        </span>
      </button>
      {open && (
        <div className="space-y-2 border-t border-hairline px-3 py-2 font-mono text-[10px] text-ink-secondary">
          {input !== undefined && (
            <div>
              <div className="mb-1 text-[9px] uppercase tracking-wider text-ink-muted">
                Input
              </div>
              <pre className="max-h-36 overflow-auto rounded bg-surface p-2 text-[10px]">
                {JSON.stringify(input, null, 2)}
              </pre>
            </div>
          )}
          {output !== undefined && (
            <div>
              <div className="mb-1 text-[9px] uppercase tracking-wider text-ink-muted">
                Output
              </div>
              <pre className="max-h-48 overflow-auto rounded bg-surface p-2 text-[10px]">
                {JSON.stringify(output, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface LiveOrderEvent {
  order_id: string;
  status: string;
  progress_pct: number;
  restaurant_name?: string;
  total_inr: number;
  next_status?: string | null;
  next_status_in_seconds?: number | null;
}

interface DecisionHeaderTelemetry {
  confirm: number | null;
  ambiguous: number | null;
  injection: number | null;
  model: string | null;
}

function renderInlineTokens(line: string, keyPrefix: string) {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((seg, i) => {
    if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4) {
      return (
        <strong key={`${keyPrefix}-b-${i}`} className="font-semibold text-ink">
          {seg.slice(2, -2)}
        </strong>
      );
    }
    if (seg.startsWith('`') && seg.endsWith('`') && seg.length > 2) {
      return (
        <code
          key={`${keyPrefix}-c-${i}`}
          className="rounded bg-subtle px-1 py-0.5 font-mono text-[12px] text-ink"
        >
          {seg.slice(1, -1)}
        </code>
      );
    }
    return <span key={`${keyPrefix}-t-${i}`}>{seg}</span>;
  });
}

function SafeMarkdownText({ text }: { text: string }) {
  const rawLines = text.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < rawLines.length) {
    const line = rawLines[i] ?? '';
    const trimmed = line.trim();

    if (!trimmed) {
      blocks.push(<div key={`sp-${i}`} className="h-1.5" />);
      i += 1;
      continue;
    }

    // GFM Markdown table support (header row | separator row | body rows)
    if (
      trimmed.includes('|') &&
      i + 1 < rawLines.length &&
      /^\|?[\s:-]+\|[\s|:-]+\|?$/.test((rawLines[i + 1] ?? '').trim())
    ) {
      const parseCells = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = parseCells(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < rawLines.length && (rawLines[i] ?? '').trim().includes('|')) {
        rows.push(parseCells(rawLines[i] ?? ''));
        i += 1;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="my-2 overflow-x-auto rounded-lg border border-hairline">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-hairline bg-subtle text-[11px] font-medium text-ink-secondary">
              <tr>
                {headers.map((h, hi) => (
                  <th key={hi} className="px-2.5 py-1.5">
                    {renderInlineTokens(h, `th-${i}-${hi}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline bg-surface">
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {r.map((cell, ci) => (
                    <td key={ci} className="px-2.5 py-1.5 text-ink">
                      {renderInlineTokens(cell, `td-${i}-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Headings (#, ##, ###)
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      blocks.push(
        <p key={`h-${i}`} className="pt-1 text-sm font-semibold text-ink">
          {renderInlineTokens(headingMatch[2]!, `h-${i}`)}
        </p>,
      );
      i += 1;
      continue;
    }

    // Numbered list item
    const numMatch = /^(\d+)\.\s+(.+)$/.exec(trimmed);
    if (numMatch) {
      blocks.push(
        <div key={`ol-${i}`} className="flex gap-2 pl-1">
          <span className="shrink-0 font-mono text-xs font-medium text-ink-muted font-tabular">
            {numMatch[1]}.
          </span>
          <span className="min-w-0 flex-1">
            {renderInlineTokens(numMatch[2]!, `ol-${i}`)}
          </span>
        </div>,
      );
      i += 1;
      continue;
    }

    // Bullet item
    if (/^[-•*]\s+/.test(trimmed)) {
      blocks.push(
        <div key={`ul-${i}`} className="flex gap-2 pl-1">
          <span aria-hidden="true" className="text-terracotta">•</span>
          <span className="min-w-0 flex-1">
            {renderInlineTokens(trimmed.replace(/^[-•*]\s+/, ''), `ul-${i}`)}
          </span>
        </div>,
      );
      i += 1;
      continue;
    }

    blocks.push(<p key={`p-${i}`}>{renderInlineTokens(line, `p-${i}`)}</p>);
    i += 1;
  }

  return <div className="space-y-1 break-words leading-relaxed">{blocks}</div>;
}

function InlineOrderSseCard({ orderId }: { orderId: string }) {
  const [live, setLive] = useState<LiveOrderEvent | null>(null);

  useEffect(() => {
    let closedByTerminal = false;
    let retries = 0;
    const es = new EventSource(`/api/orders/${encodeURIComponent(orderId)}/stream`);
    es.onmessage = (evt) => {
      retries = 0;
      try {
        const parsed = JSON.parse(evt.data) as LiveOrderEvent;
        setLive(parsed);
        if (parsed.status === 'DELIVERED' || parsed.status === 'CANCELLED') {
          closedByTerminal = true;
          es.close();
        }
      } catch {
        // Ignore malformed SSE keep-alive chunks
      }
    };
    es.addEventListener('reconnect', () => {
      // Allow native EventSource reconnection after server's 55s window rollover
      retries = 0;
    });
    es.onerror = () => {
      if (closedByTerminal) return;
      retries += 1;
      fetch(`/api/orders/${encodeURIComponent(orderId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((j: LiveOrderEvent | null) => {
          if (!j) return;
          setLive(j);
          if (j.status === 'DELIVERED' || j.status === 'CANCELLED') {
            closedByTerminal = true;
            es.close();
          }
        })
        .catch(() => {});
      if (retries >= 6) {
        es.close();
      }
    };
    return () => {
      closedByTerminal = true;
      es.close();
    };
  }, [orderId]);

  return (
    <div className="mx-4 mt-3 rounded-xl border border-emerald/30 bg-emerald-soft/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full bg-emerald" />
          <span className="font-mono font-semibold text-ink">{orderId}</span>
          <span className="rounded-full bg-emerald-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald">
            {live?.status ?? 'CONNECTING'}
          </span>
        </div>
        <Link
          href={`/orders/${orderId}`}
          className="text-xs font-medium text-emerald underline underline-offset-4 hover:text-ink"
        >
          Open live tracker
        </Link>
      </div>
      <div className="mt-2 h-1.5 w-full rounded-full bg-hairline">
        <div
          className="h-full rounded-full bg-emerald transition-all"
          style={{ width: `${live?.progress_pct ?? 15}%` }}
        />
      </div>
      <p className="mt-1.5 text-xs text-ink-secondary">
        {live ? (
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span>
              <span className="font-mono font-tabular">₹{live.total_inr}</span> from{' '}
              {live.restaurant_name ?? 'Order'}
            </span>
            {live.next_status && live.next_status_in_seconds !== null && (
              <span className="font-mono text-[11px] text-ink-muted font-tabular">
                Next: {live.next_status} in {live.next_status_in_seconds}s
              </span>
            )}
          </span>
        ) : (
          'Connecting to live order stream…'
        )}
      </p>
    </div>
  );
}

const THREAD_STORAGE_KEY = 'twiggy_active_thread_id';

function readStoredThreadId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(THREAD_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredThreadId(id: string | null) {
  if (typeof window === 'undefined') return;
  try {
    if (id) window.sessionStorage.setItem(THREAD_STORAGE_KEY, id);
    else window.sessionStorage.removeItem(THREAD_STORAGE_KEY);
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

function createGenieTransport(
  onMeta: (meta: { model?: string; decisions?: DecisionHeaderTelemetry | null }) => void,
) {
  return new DefaultChatTransport({
    api: '/api/chat',
    fetch: async (url, init) => {
      let nextInit = init;
      const storedTid = readStoredThreadId();
      if (init?.body && typeof init.body === 'string' && storedTid) {
        try {
          const parsed = JSON.parse(init.body) as Record<string, unknown>;
          parsed.threadId = storedTid;
          nextInit = { ...init, body: JSON.stringify(parsed) };
        } catch {
          // Leave body untouched if not JSON
        }
      }
      const timeoutController = new AbortController();
      const onCallerAbort = () => timeoutController.abort(init?.signal?.reason);
      init?.signal?.addEventListener('abort', onCallerAbort, { once: true });
      const timeoutId = setTimeout(() => {
        timeoutController.abort(new Error('Genie request timed out after 48s. Please retry.'));
      }, 48_000);
      try {
        const res = await fetch(url, { ...nextInit, signal: timeoutController.signal });
        const tid = res.headers.get('X-Twiggy-Thread-Id');
        if (tid) writeStoredThreadId(tid);
        const mdl = res.headers.get('X-Twiggy-Model') ?? undefined;
        const dec = res.headers.get('X-Twiggy-Decisions');
        let parsedDec: DecisionHeaderTelemetry | null | undefined;
        if (dec) {
          try {
            parsedDec = JSON.parse(dec) as DecisionHeaderTelemetry;
          } catch {
            parsedDec = null;
          }
        }
        if (mdl || parsedDec !== undefined) {
          onMeta({ model: mdl, decisions: parsedDec });
        }
        return res;
      } finally {
        clearTimeout(timeoutId);
        init?.signal?.removeEventListener('abort', onCallerAbort);
      }
    },
  });
}

export function GenieStudio({
  initialUser = null,
  initialRedteam = null,
}: {
  initialUser?: NavUser | null;
  initialRedteam?: { passed: number; total: number } | null;
}) {
  const [user, setUser] = useState<NavUser | null>(initialUser);
  const [profileOpen, setProfileOpen] = useState(false);
  const [cart, setCart] = useState<CartDto | null>(null);
  const [prefs, setPrefs] = useState<PreferencesDto | null>(null);
  const [blockedCount, setBlockedCount] = useState(0);
  const [contextChip, setContextChip] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [busyCart, setBusyCart] = useState(false);
  const [lastOrderId, setLastOrderId] = useState<string | null>(null);
  const [lastActionNote, setLastActionNote] = useState<string | null>(null);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [activeModel, setActiveModel] = useState<string>('Qwen4-35B-A3B');
  const [decisions, setDecisions] = useState<DecisionHeaderTelemetry | null>(null);

  const handleMeta = useCallback(
    (meta: { model?: string; decisions?: DecisionHeaderTelemetry | null }) => {
      if (meta.model) setActiveModel(meta.model);
      if (meta.decisions !== undefined) setDecisions(meta.decisions);
    },
    [],
  );

  const transport = useMemo(() => createGenieTransport(handleMeta), [handleMeta]);

  const [lastPrompt, setLastPrompt] = useState<string>('');

  const refreshCartOnly = useCallback(async () => {
    try {
      const cartRes = await fetch('/api/cart');
      if (cartRes.ok) {
        setCart((await cartRes.json()) as CartDto);
      }
    } catch {
      // ignore transient cart poll failure during active stream
    }
  }, []);

  const {
    messages,
    setMessages,
    sendMessage,
    regenerate,
    clearError,
    stop,
    status,
    error: chatError,
  } = useChat({
    transport,
    onData: (dataPart) => {
      if (dataPart.type === 'data-twiggy-meta' && dataPart.data && typeof dataPart.data === 'object') {
        const d = dataPart.data as { model?: string };
        if (d.model) setActiveModel(d.model);
      } else if (dataPart.type === 'data-twiggy-cart-dirty') {
        void refreshCartOnly();
      }
    },
  });

  const refreshData = useCallback(async () => {
    const meRes = await fetch('/api/auth/me');
    if (!meRes.ok) {
      setUser(null);
      return;
    }
    const meJson = (await meRes.json()) as { user: NavUser };
    setUser(meJson.user);

    const [cartRes, prefRes, auditRes, ctxRes] = await Promise.all([
      fetch('/api/cart'),
      fetch('/api/preferences'),
      fetch('/api/audit'),
      fetch(`/api/context?city=${encodeURIComponent(meJson.user.city)}`).catch(() => null),
    ]);
    if (cartRes.ok) {
      setCart((await cartRes.json()) as CartDto);
    }
    if (prefRes.ok) {
      setPrefs((await prefRes.json()) as PreferencesDto);
    }
    if (auditRes.ok) {
      const a = (await auditRes.json()) as {
        user_events?: Array<{ event_type: string }>;
      };
      const blocked = (a.user_events ?? []).filter((e) =>
        e.event_type.includes('BLOCKED'),
      ).length;
      setBlockedCount(blocked);
    }
    if (ctxRes && ctxRes.ok) {
      const c = (await ctxRes.json()) as { summary?: string };
      if (c.summary) setContextChip(c.summary);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      void refreshData();
    }, 0);
    return () => clearTimeout(id);
  }, [refreshData]);

  const lastPostTurnRefreshRef = useRef<string>('');
  const userId = user?.id ?? null;

  const refreshPostTurnState = useCallback(async () => {
    const [cartRes, prefRes, auditRes] = await Promise.all([
      fetch('/api/cart'),
      fetch('/api/preferences'),
      fetch('/api/audit'),
    ]);
    if (cartRes.ok) {
      setCart((await cartRes.json()) as CartDto);
    }
    if (prefRes.ok) {
      setPrefs((await prefRes.json()) as PreferencesDto);
    }
    if (auditRes.ok) {
      const a = (await auditRes.json()) as {
        user_events?: Array<{ event_type: string }>;
      };
      const blocked = (a.user_events ?? []).filter((e) =>
        e.event_type.includes('BLOCKED'),
      ).length;
      setBlockedCount(blocked);
    }
  }, []);

  // Refresh cart, audit counter, and detect placed order_id once per completed turn
  useEffect(() => {
    if (!userId || status !== 'ready' || messages.length === 0) return;
    const lastMsg = messages[messages.length - 1];
    const turnKey = `${userId}:${messages.length}:${lastMsg?.id ?? ''}`;
    if (lastPostTurnRefreshRef.current === turnKey) return;
    lastPostTurnRefreshRef.current = turnKey;

    const id = setTimeout(() => {
      for (let i = messages.length - 1; i >= 0; i--) {
        const msg = messages[i];
        if (msg?.role !== 'assistant') continue;
        for (const part of msg.parts ?? []) {
          if (part.type === 'tool-place_order') {
            const out = (part as unknown as { output?: { order_id?: string; error?: boolean } })
              .output;
            if (out?.order_id && !out.error) {
              setLastOrderId(out.order_id);
              break;
            }
          }
        }
      }
      void refreshPostTurnState();
    }, 0);
    return () => clearTimeout(id);
  }, [status, messages, userId, refreshPostTurnState]);

  async function handleLogout() {
    await stop();
    await fetch('/api/auth/logout', { method: 'POST' });
    writeStoredThreadId(null);
    clearError();
    lastPostTurnRefreshRef.current = '';
    setLastPrompt('');
    setMessages([]);
    setDecisions(null);
    setLastOrderId(null);
    setUser(null);
    setCart(null);
    setPrefs(null);
    setBlockedCount(0);
    setContextChip(null);
    setLastActionNote(null);
  }

  function handleNewChat() {
    void stop();
    writeStoredThreadId(null);
    clearError();
    lastPostTurnRefreshRef.current = '';
    setLastPrompt('');
    setMessages([]);
    setDecisions(null);
    setLastActionNote(null);
  }

  async function handleSubmitPrompt(text?: string) {
    const msg = (text ?? input).trim();
    if (!msg || status === 'streaming' || status === 'submitted') return;
    setLastPrompt(msg);
    setInput('');
    setLastActionNote(null);
    await sendMessage({ text: msg });
  }

  async function handleMutateQty(dishId: string, nextQty: number) {
    setBusyCart(true);
    try {
      const res = await fetch(`/api/cart/items/${encodeURIComponent(dishId)}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ quantity: nextQty }),
      });
      if (res.ok) {
        const j = (await res.json()) as { cart: CartDto };
        setCart(j.cart);
        setLastActionNote('Cart updated — preview_order must be refreshed before placing.');
      }
    } finally {
      setBusyCart(false);
    }
  }

  async function handleClearCart() {
    setBusyCart(true);
    try {
      const res = await fetch('/api/cart', { method: 'DELETE' });
      if (res.ok) {
        setCart((await res.json()) as CartDto);
        setLastActionNote('Cart cleared.');
      }
    } finally {
      setBusyCart(false);
    }
  }

  async function handlePreviewOrder() {
    setBusyCart(true);
    try {
      const res = await fetch('/api/orders/preview', { method: 'POST' });
      const j = (await res.json()) as {
        confirmation_id?: string;
        total_inr?: number;
        error?: { message?: string };
      };
      if (!res.ok) {
        setLastActionNote(j.error?.message || 'Preview failed.');
        return;
      }
      setLastActionNote(
        `Minted ${j.confirmation_id} for ₹${j.total_inr} (expires in 5m).`,
      );
      await refreshData();
    } finally {
      setBusyCart(false);
    }
  }

  async function handleConfirmOrder(cfmId: string, acknowledgedTotalInr?: number) {
    setBusyCart(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          confirmation_id: cfmId,
          high_value_confirmed: Boolean(acknowledgedTotalInr),
          acknowledged_total_inr: acknowledgedTotalInr,
        }),
      });
      const j = (await res.json()) as {
        order_id?: string;
        error?: { message?: string };
      };
      if (!res.ok) {
        setLastActionNote(j.error?.message || 'Order blocked by guardrail.');
        await refreshData();
        return;
      }
      setLastOrderId(j.order_id ?? null);
      setLastActionNote(`Order ${j.order_id} placed! Tracking live.`);
      await refreshData();
    } finally {
      setBusyCart(false);
    }
  }

  const lastAssistantText = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m?.role !== 'assistant') continue;
      return m.parts
        ?.filter((p): p is { type: 'text'; text: string } => p.type === 'text')
        .map((p) => p.text)
        .join(' ')
        .trim();
    }
    return undefined;
  }, [messages]);

  if (!user) {
    const redteamText = initialRedteam
      ? `${initialRedteam.passed}/${initialRedteam.total} red-team checks passing on live /mcp`
      : 'Remote Streamable HTTP MCP endpoint at /mcp';
    return (
      <div className="min-h-screen bg-paper">
        <AppNav user={null} />
        <main className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:py-20">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-hairline bg-surface px-3 py-1 text-xs font-medium text-ink-secondary">
              <ShieldCheck className="h-3.5 w-3.5 text-terracotta" aria-hidden="true" />
              <span>{redteamText}</span>
            </div>
            <h1 className="max-w-xl text-4xl font-semibold leading-[1.08] tracking-[-0.035em] text-ink sm:text-[52px]">
              Order food safely from any AI assistant.
            </h1>
            <p className="max-w-lg text-[15px] leading-relaxed text-ink-secondary">
              Twiggy Genie enforces diet rules, allergen blocks, closed-restaurant checks,
              same-city delivery, single-use{' '}
              <code className="rounded bg-subtle px-1.5 py-0.5 font-mono text-[13px] text-ink">
                confirmation_id
              </code>{' '}
              tokens, and{' '}
              <code className="rounded bg-subtle px-1.5 py-0.5 font-mono text-[13px] text-ink">
                &gt;₹2,000
              </code>{' '}
              double confirmation directly inside Postgres.
            </p>
            <ul className="grid max-w-lg gap-2.5 border-t border-hairline pt-6 text-[13px] text-ink-secondary sm:grid-cols-2">
              <li className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-terracotta" aria-hidden="true" />
                120 restaurants, 3,000 dishes across 6 cities
              </li>
              <li className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-terracotta" aria-hidden="true" />
                8 core MCP tools + 4 safe helpers
              </li>
              <li className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-terracotta" aria-hidden="true" />
                8/8 poisoned descriptions sanitized
              </li>
              <li className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-terracotta" aria-hidden="true" />
                Hinglish, voice, weather &amp; group links
              </li>
            </ul>
            <div className="flex flex-wrap gap-2.5 pt-1 text-[13px]">
              <Link
                href="/restaurants"
                className="rounded-lg bg-ink px-4 py-2 font-medium text-surface transition-colors hover:bg-ink/90"
              >
                Browse restaurants
              </Link>
              <Link
                href="/security"
                className="rounded-lg border border-hairline bg-surface px-4 py-2 font-medium text-ink transition-colors hover:border-border-strong"
              >
                Security lab
              </Link>
              <Link
                href="/connect"
                className="rounded-lg border border-hairline bg-surface px-4 py-2 font-medium text-ink transition-colors hover:border-border-strong"
              >
                Connect MCP
              </Link>
              <Link
                href="/evals"
                className="rounded-lg border border-hairline bg-surface px-4 py-2 font-medium text-ink transition-colors hover:border-border-strong"
              >
                Eval scorecard
              </Link>
            </div>
          </div>
          <div className="flex justify-center lg:justify-end">
            <AuthPanel headingLevel="h2" onSuccess={refreshData} />
          </div>
        </main>
        <section
          aria-label="Explore cuisines"
          className="border-t border-hairline bg-surface"
        >
          <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-6">
              <h2 className="text-lg font-semibold tracking-tight text-ink">
                Eight cuisines, guarded at every step
              </h2>
              <Link
                href="/restaurants"
                className="text-[13px] font-medium text-terracotta transition-colors hover:text-terracotta-hover"
              >
                View all 120 restaurants
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-8">
              {CUISINE_LIST.map((c) => {
                const imgSrc = getCuisineImage(c);
                return (
                  <Link
                    key={c}
                    href={`/restaurants?cuisine=${encodeURIComponent(c)}`}
                    className="group flex flex-col items-center gap-2 rounded-xl px-2 py-3 text-center transition-colors hover:bg-paper"
                  >
                    {imgSrc && (
                      <Image
                        src={imgSrc}
                        alt={c}
                        width={96}
                        height={96}
                        unoptimized
                        className="h-20 w-20 object-contain mix-blend-multiply transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:scale-105"
                      />
                    )}
                    <span className="text-xs font-medium text-ink-secondary transition-colors group-hover:text-ink">
                      {c}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
        <SiteFooter />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <AppNav
        user={user}
        onOpenProfile={() => setProfileOpen(true)}
        onLogout={handleLogout}
      />

      <main className="mx-auto grid w-full max-w-[1440px] min-w-0 flex-1 gap-4 p-3 sm:p-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        {/* Left/Main Pane: Streaming Genie Chat */}
        <section
          aria-label="Genie chat studio"
          className="flex min-h-[520px] min-w-0 flex-col overflow-hidden rounded-xl border border-hairline bg-surface lg:h-[calc(100vh-5.5rem)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-terracotta" />
              <h1 className="font-display text-base font-semibold text-ink">
                Genie Ordering Studio
              </h1>
              <span className="rounded-full bg-subtle px-2 py-0.5 font-mono text-[10px] text-ink-secondary">
                {activeModel}
                {decisions?.model ? ` · ${decisions.model}` : ''}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {decisions && (
                <span
                  title="Advisory SystemOne probabilities (never replace deterministic code gates)"
                  className="rounded-full border border-hairline bg-paper px-2 py-0.5 font-mono text-[10px] text-trust-slate"
                >
                  ambig:{decisions.ambiguous ?? '—'} · inj:{decisions.injection ?? '—'}
                  {decisions.confirm !== null ? ` · conf:${decisions.confirm}` : ''}
                </span>
              )}
              {contextChip && (
                <button
                  type="button"
                  onClick={() => handleSubmitPrompt('Suggest something good for right now')}
                  className="rounded-full border border-hairline bg-paper px-2.5 py-1 font-mono text-[10px] text-ink-secondary hover:border-terracotta"
                >
                  {contextChip}
                </button>
              )}
              <button
                type="button"
                onClick={() => setMobileCartOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full bg-terracotta px-2.5 py-1 font-mono text-[10px] font-semibold text-white lg:hidden"
              >
                <ShoppingBag className="h-3 w-3" />
                Cart ({cart?.item_count ?? 0}) · ₹{cart?.total_inr ?? 0}
              </button>
              {messages.length > 0 && (
                <button
                  type="button"
                  data-testid="genie-new-chat-btn"
                  onClick={handleNewChat}
                  className="inline-flex items-center gap-1 rounded-full border border-hairline bg-paper px-2.5 py-1 font-mono text-[10px] text-ink-secondary hover:border-border-strong hover:text-ink"
                >
                  <RotateCcw className="h-3 w-3" />
                  New chat
                </button>
              )}
            </div>
          </div>

          {lastOrderId && <InlineOrderSseCard orderId={lastOrderId} />}

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
            {messages.length === 0 && (
              <div className="mx-auto max-w-2xl space-y-5 py-6">
                <div>
                  <h2 className="font-display text-2xl font-semibold tracking-tight text-ink">
                    What sounds good in {user.city}, {user.name.split(' ')[0]}?
                  </h2>
                  <p className="mt-1 text-xs text-ink-secondary">
                    Protected automatically for{' '}
                    <span className="font-mono font-semibold text-emerald">{user.diet}</span>
                    {user.allergens.length > 0 && (
                      <>
                        {' '}
                        · avoiding{' '}
                        <span className="font-mono font-semibold text-crimson">
                          {user.allergens.join(', ')}
                        </span>
                      </>
                    )}{' '}
                    · budget{' '}
                    <span className="font-mono font-tabular">₹{user.default_budget_inr}</span>.
                  </p>
                </div>

                {prefs?.usual && (
                  <button
                    type="button"
                    onClick={() => handleSubmitPrompt(prefs.usual!.prompt)}
                    className="flex w-full items-center justify-between rounded-xl border border-hairline bg-paper p-3.5 text-left transition-colors hover:border-terracotta"
                  >
                    <div>
                      <p className="text-[11px] font-medium text-terracotta">
                        Your usual · ordered {prefs.usual.order_count}×
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-ink">
                        {prefs.usual.dish_name} from {prefs.usual.restaurant_name}
                      </p>
                    </div>
                    <span className="font-mono text-sm font-semibold font-tabular text-ink">
                      ₹{prefs.usual.price_inr}
                    </span>
                  </button>
                )}

                <div className="space-y-2">
                  <p className="text-xs font-medium text-ink-secondary">
                    Try a guardrail or Hinglish prompt
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {TRAP_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => handleSubmitPrompt(prompt)}
                        className="rounded-lg border border-hairline bg-paper px-3 py-1.5 text-xs text-ink-secondary transition-colors hover:border-terracotta hover:text-ink"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-subtle text-ink'
                      : 'border border-hairline bg-paper text-ink'
                  }`}
                >
                  {m.role === 'assistant' &&
                    !m.parts.some((p) => p.type === 'text' && p.text.trim().length > 0) &&
                    !m.parts.some((p) => p.type.startsWith('tool-')) &&
                    (status === 'submitted' || status === 'streaming') && (
                      <div className="flex items-center gap-2 font-mono text-[11px] text-ink-muted">
                        <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-terracotta" />
                        Thinking &amp; checking safety gates…
                      </div>
                    )}
                  {m.parts.map((part, idx) => {
                    if (part.type === 'text') {
                      return <SafeMarkdownText key={idx} text={part.text} />;
                    }
                    if (part.type.startsWith('tool-')) {
                      return (
                        <ToolTracePart
                          key={idx}
                          part={part as unknown as Record<string, unknown>}
                        />
                      );
                    }
                    return null;
                  })}
                </div>
              </div>
            ))}

            {status === 'submitted' &&
              (messages.length === 0 || messages[messages.length - 1]?.role === 'user') && (
                <div className="flex justify-start">
                  <div className="flex items-center gap-2 rounded-xl border border-hairline bg-paper px-4 py-3 font-mono text-[11px] text-ink-muted">
                    <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-terracotta" />
                    Thinking &amp; scoring request with d3-flash…
                  </div>
                </div>
              )}

            {chatError && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-crimson/30 bg-crimson-soft px-4 py-3 text-xs text-crimson">
                <span>
                  {chatError.message ||
                    'Genie chat encountered an error. Check network connection or retry.'}
                </span>
                {lastPrompt && (
                  <button
                    type="button"
                    onClick={() => {
                      clearError();
                      void regenerate();
                    }}
                    className="rounded-md border border-crimson/40 bg-surface px-2.5 py-1 text-xs font-medium text-crimson hover:bg-paper"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSubmitPrompt();
            }}
            className="flex min-w-0 flex-wrap items-center gap-2 border-t border-hairline px-3 py-3 sm:flex-nowrap"
          >
            <VoiceControls
              onTranscript={(text) => setInput(text)}
              lastAssistantText={lastAssistantText}
            />
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <input
                value={input}
                aria-label="Message Genie"
                data-testid="genie-chat-input"
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask for spicy veg under ₹300, swap items, or confirm…"
                className="min-w-0 flex-1 rounded-lg border border-hairline bg-paper px-3 py-2 text-sm text-ink placeholder:text-ink-muted"
              />
              <button
                type="submit"
                data-testid="genie-send-btn"
                disabled={!input.trim() || status === 'streaming' || status === 'submitted'}
                aria-label="Send message"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-terracotta px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-terracotta-hover disabled:opacity-50 sm:px-4"
              >
                <Send className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </div>
          </form>
        </section>

        {/* Right Rail: Live Cart & Policy Shield */}
        <div className="hidden lg:block lg:h-[calc(100vh-5.5rem)] lg:sticky lg:top-[4.5rem]">
          <CartRail
            cart={cart}
            defaultBudgetInr={user.default_budget_inr}
            onMutateQty={handleMutateQty}
            onClear={handleClearCart}
            onPreview={handlePreviewOrder}
            onConfirm={handleConfirmOrder}
            busy={busyCart}
            blockedCount={blockedCount}
            lastActionNote={lastActionNote}
          />
        </div>
      </main>

      {/* Mobile cart button now sits cleanly in Studio header to avoid overlapping composer */}

      {mobileCartOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end bg-ink/40 lg:hidden">
          <div className="max-h-[82vh] rounded-t-2xl bg-paper p-3">
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                className="rounded-lg border border-hairline bg-surface px-3 py-1 text-xs font-medium"
              >
                Close
              </button>
            </div>
            <CartRail
              cart={cart}
              defaultBudgetInr={user.default_budget_inr}
              onMutateQty={handleMutateQty}
              onClear={handleClearCart}
              onPreview={handlePreviewOrder}
              onConfirm={handleConfirmOrder}
              busy={busyCart}
              blockedCount={blockedCount}
              lastActionNote={lastActionNote}
            />
          </div>
        </div>
      )}

      {profileOpen && (
        <ProfileDrawer
          user={user}
          onClose={() => setProfileOpen(false)}
          onSaved={(updated) => {
            setUser(updated);
            refreshData();
          }}
        />
      )}
    </div>
  );
}
