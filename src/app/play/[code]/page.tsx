'use client';

import { useParams } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { PlayerLobby } from '@/components/PlayerLobby';
import { PlayerPlay } from '@/components/PlayerPlay';
import { Button, PageShell, TextField } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { usePlayerGame } from '@/hooks/useGame';
import { PLAYER_NAME_KEY } from '@/lib/constants';
import { describeFirebaseError } from '@/lib/firebase';
import { joinGame, setPlayerConnected } from '@/lib/game';

function subscribePlayerName(onStoreChange: () => void) {
  window.addEventListener('storage', onStoreChange);
  return () => window.removeEventListener('storage', onStoreChange);
}

function readPlayerName() {
  return localStorage.getItem(PLAYER_NAME_KEY) ?? '';
}

export default function PlayerRoomPage() {
  const params = useParams<{ code: string }>();
  const code = params.code.toUpperCase();
  const { user, loading, signInAsPlayer } = useAuth();
  const playUid = user?.isAnonymous ? user.uid : undefined;
  const { game, loading: gameLoading } = usePlayerGame(code, playUid);
  const [error, setError] = useState('');
  const storedName = useSyncExternalStore(subscribePlayerName, readPlayerName, () => '');
  const [name, setName] = useState<string | undefined>(undefined);
  const nameValue = name ?? storedName;
  const [joinRequested, setJoinRequested] = useState(false);

  const alreadyInRoom = Boolean(playUid && game?.players[playUid]);
  const shouldJoin = joinRequested || alreadyInRoom;
  const showNameGate = !loading && !shouldJoin;
  const existingNameRef = useRef('');

  useEffect(() => {
    existingNameRef.current = game?.players[playUid ?? '']?.name ?? '';
  }, [game, playUid]);

  useEffect(() => {
    let ignore = false;

    async function join() {
      if (!playUid || !shouldJoin) return;
      const playerName =
        nameValue.trim() ||
        localStorage.getItem(PLAYER_NAME_KEY)?.trim() ||
        existingNameRef.current.trim();
      if (!playerName) return;
      try {
        await joinGame(code, playUid, playerName);
      } catch (err) {
        if (!ignore) setError(describeFirebaseError(err));
      }
    }

    void join();

    return () => {
      ignore = true;
      if (playUid) void setPlayerConnected(code, playUid, false);
    };
  }, [code, nameValue, playUid, shouldJoin]);

  const continueAsPlayer = async () => {
    const trimmed = nameValue.trim();
    if (!trimmed) return;
    localStorage.setItem(PLAYER_NAME_KEY, trimmed);
    setError('');
    setJoinRequested(true);
    try {
      await signInAsPlayer();
    } catch (err) {
      setJoinRequested(false);
      setError(describeFirebaseError(err));
    }
  };

  return (
    <PageShell showSetsLink={false}>
      {showNameGate ? (
        <section className="mx-auto max-w-xl rounded-2xl border border-cream/15 bg-white/5 p-6 text-center">
          <h1 className="mb-4 text-3xl font-black text-gold">Join room {code}</h1>
          <div className="space-y-3">
            <TextField
              value={nameValue}
              onChange={(event) => setName(event.target.value)}
              placeholder="Your name"
              className="w-full"
            />
            <Button disabled={!nameValue.trim()} onClick={() => void continueAsPlayer()}>
              Continue as player
            </Button>
          </div>
        </section>
      ) : null}
      {error ? <p className="rounded-xl bg-red-900/50 p-3 text-red-100">{error}</p> : null}
      {shouldJoin && gameLoading ? <p>Loading room...</p> : null}
      {playUid && game && game.meta?.phase === 'lobby' && !showNameGate ? (
        <PlayerLobby code={code} uid={playUid} game={game} />
      ) : null}
      {playUid && game && game.meta && game.meta.phase !== 'lobby' && game.players[playUid] ? (
        <PlayerPlay code={code} uid={playUid} game={game} />
      ) : null}
      {playUid && game && game.meta && game.meta.phase !== 'lobby' && !game.players[playUid] && !error ? (
        <p>Joining the game...</p>
      ) : null}
    </PageShell>
  );
}
