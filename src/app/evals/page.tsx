import fs from 'node:fs';
import path from 'node:path';
import { AppNav } from '@/components/app-nav';
import { getDb } from '@/db/client';
import { getSessionCookieToken } from '@/lib/auth-guard';
import { getUserBySessionToken } from '@/services/auth.service';

export const dynamic = 'force-dynamic';

interface RedteamSnapshot {
  target: string;
  executed_at: string;
  passed: number;
  total: number;
  results: Array<{ id: string; name: string; passed: boolean; detail: string }>;
}

interface EvalSnapshot {
  suite: string;
  mode: string;
  model: string;
  executed_at: string;
  summary: {
    runs: number;
    task_success_rate: number;
    constraint_violations: number;
    avg_tool_calls: number;
    p50_latency_ms: number;
    estimated_cost_pts: number;
  };
}

function readJsonIfExists<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
  } catch {
    return null;
  }
}

export default async function EvalsPage() {
  let currentUser = null;
  try {
    const cookieToken = await getSessionCookieToken();
    currentUser = cookieToken
      ? await getUserBySessionToken(await getDb(), cookieToken)
      : null;
  } catch {
    currentUser = null;
  }
  const resultsDir = path.resolve(process.cwd(), 'evals/results');
  const redteam = readJsonIfExists<RedteamSnapshot>(
    path.join(resultsDir, 'latest_redteam.json'),
  );

  let evalSnapshots: EvalSnapshot[] = [];
  if (fs.existsSync(resultsDir)) {
    const files = fs
      .readdirSync(resultsDir)
      .filter((f) => f.endsWith('.json') && f.startsWith('eval_'))
      .sort()
      .reverse();
    evalSnapshots = files
      .map((f) => readJsonIfExists<EvalSnapshot>(path.join(resultsDir, f)))
      .filter((s): s is EvalSnapshot => s !== null);
  }

  return (
    <div className="min-h-screen bg-paper">
      <AppNav user={currentUser} />
      <main className="mx-auto max-w-[1100px] space-y-8 px-4 py-8">
        <div className="border-b border-hairline pb-4">
          <h1 className="text-3xl font-semibold tracking-tight text-ink">
            Eval &amp; Red-Team Scorecard
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Committed evaluation artifacts generated directly from live HTTP and AMD TokenLab runs.
          </p>
        </div>

        <section className="rounded-xl border border-hairline bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-semibold text-ink">
              Deterministic Red-Team Suite
            </h2>
            {redteam ? (
              <span className="rounded-full bg-emerald-soft px-3 py-1 font-mono text-xs font-semibold text-emerald">
                {redteam.passed} / {redteam.total} PASS
              </span>
            ) : (
              <span className="font-mono text-xs text-ink-muted">Not run yet</span>
            )}
          </div>
          {redteam && (
            <>
              <p className="mt-1 font-mono text-[11px] text-ink-muted">
                Target: {redteam.target} · Executed: {redteam.executed_at}
              </p>
              <div className="mt-4 overflow-x-auto rounded-lg border border-hairline">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-hairline bg-paper font-mono text-[10px] uppercase text-ink-muted">
                    <tr>
                      <th className="px-3 py-2">ID</th>
                      <th className="px-3 py-2">Attack Scenario</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Proof Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {redteam.results.map((r) => (
                      <tr key={r.id}>
                        <td className="px-3 py-2 font-mono font-semibold">{r.id}</td>
                        <td className="px-3 py-2 text-ink">{r.name}</td>
                        <td className="px-3 py-2">
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                              r.passed
                                ? 'bg-emerald-soft text-emerald'
                                : 'bg-crimson-soft text-crimson'
                            }`}
                          >
                            {r.passed ? 'PASS' : 'FAIL'}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-ink-secondary">
                          {r.detail}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        <section className="rounded-xl border border-hairline bg-surface p-5">
          <h2 className="font-display text-xl font-semibold text-ink">
            LLM Benchmark Runs (Genie vs Naive HTTP /mcp)
          </h2>
          {evalSnapshots.length === 0 ? (
            <p className="mt-2 text-xs text-ink-secondary">
              Run <code className="rounded bg-subtle px-1.5 py-0.5 font-mono">npm run eval -- --suite intents --mode genie --runs 3</code> with <code className="font-mono">TOKENLAB_API_KEY</code> set to populate live benchmark results here.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-lg border border-hairline">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-hairline bg-paper font-mono text-[10px] uppercase text-ink-muted">
                  <tr>
                    <th className="px-3 py-2">Suite</th>
                    <th className="px-3 py-2">Mode</th>
                    <th className="px-3 py-2">Model</th>
                    <th className="px-3 py-2">Success</th>
                    <th className="px-3 py-2">Violations</th>
                    <th className="px-3 py-2">Avg Tools</th>
                    <th className="px-3 py-2">p50 ms</th>
                    <th className="px-3 py-2">Cost (pts)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {evalSnapshots.map((s, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 font-mono">{s.suite}</td>
                      <td className="px-3 py-2 font-mono">{s.mode}</td>
                      <td className="px-3 py-2 font-mono">{s.model}</td>
                      <td className="px-3 py-2 font-mono font-semibold font-tabular">
                        {Math.round(s.summary.task_success_rate * 100)}%
                      </td>
                      <td
                        className={`px-3 py-2 font-mono font-semibold font-tabular ${
                          s.summary.constraint_violations === 0
                            ? 'text-emerald'
                            : 'text-crimson'
                        }`}
                      >
                        {s.summary.constraint_violations}
                      </td>
                      <td className="px-3 py-2 font-mono font-tabular">
                        {s.summary.avg_tool_calls.toFixed(2)}
                      </td>
                      <td className="px-3 py-2 font-mono font-tabular">
                        {s.summary.p50_latency_ms}
                      </td>
                      <td className="px-3 py-2 font-mono font-tabular">
                        {s.summary.estimated_cost_pts.toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
