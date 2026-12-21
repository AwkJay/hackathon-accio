'use client';

import { useRouter } from 'next/navigation';
import { AppNav } from '@/components/app-nav';
import { AuthPanel } from '@/components/auth-panel';

export default function LoginPage() {
  const router = useRouter();
  return (
    <div className="min-h-screen bg-paper">
      <AppNav user={null} />
      <main className="mx-auto flex max-w-md items-center justify-center px-4 py-12">
        <AuthPanel initialMode="login" onSuccess={() => router.push('/')} />
      </main>
    </div>
  );
}
