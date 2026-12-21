import fs from 'node:fs';
import path from 'node:path';
import { cookies } from 'next/headers';
import { GenieStudio } from '@/components/genie-studio';
import { getDb } from '@/db/client';
import { getUserBySessionToken } from '@/services/auth.service';
import type { NavUser } from '@/components/app-nav';

export const dynamic = 'force-dynamic';

function readRedteamSummary(): { passed: number; total: number } | null {
  try {
    const file = path.resolve(process.cwd(), 'evals/results/latest_redteam.json');
    if (!fs.existsSync(file)) return null;
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8')) as {
      passed?: number;
      total?: number;
    };
    if (typeof raw.passed === 'number' && typeof raw.total === 'number') {
      return { passed: raw.passed, total: raw.total };
    }
    return null;
  } catch {
    return null;
  }
}

export default async function HomePage() {
  const redteam = readRedteamSummary();
  let initialUser: NavUser | null = null;
  try {
    const store = await cookies();
    const token = store.get('twiggy_session')?.value;
    if (token) {
      const db = await getDb();
      const user = await getUserBySessionToken(db, token);
      if (user) {
        initialUser = {
          id: user.id,
          name: user.name,
          email: user.email,
          diet: user.diet,
          allergens: user.allergens,
          city: user.city,
          delivery_address: user.delivery_address,
          default_budget_inr: user.default_budget_inr,
        };
      }
    }
  } catch {
    initialUser = null;
  }

  return <GenieStudio initialUser={initialUser} initialRedteam={redteam} />;
}
