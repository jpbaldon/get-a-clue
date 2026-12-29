'use client';

import { useParams, useRouter } from 'next/navigation';

import { HostBoard } from '@/components/HostBoard';
import { Button } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useBoardGame } from '@/hooks/useGame';
import { useHostDevice } from '@/hooks/useHostDevice';

export default function HostBoardPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = params.code.toUpperCase();
  const { user, loading, signInWithGoogle } = useAuth();
  const { game, loading: gameLoading } = useBoardGame(code);
  const error = useHostDevice(code, user?.uid, 'board');

  if (!user && !loading) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-navy p-6 text-cream">
        <div className="text-center">
          <h1 className="mb-4 text-3xl font-black text-gold">Host sign-in</h1>
          <Button onClick={() => void signInWithGoogle()}>Sign in with Google</Button>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-navy p-6 text-cream">
        <p className="rounded-xl bg-red-900/50 p-3 text-red-100">{error}</p>
        <Button onClick={() => router.push(`/host/${code}`)}>Back to pairing</Button>
      </main>
    );
  }

  if (!user || gameLoading || !game?.meta) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-navy text-cream">
        Loading board...
      </main>
    );
  }

  return <HostBoard code={code} hostId={user.uid} game={game} />;
}
