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
import { joinGame, playerNameTaken, setPlayerConnected } from '@/lib/game';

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
  const [joinNonce, setJoinNonce] = useState(0);
  const joinedRef = useRef(false);

  const alreadyInRoom = Boolean(playUid && game?.players[playUid]);
  const shouldJoin = joinRequested || alreadyInRoom;
  const showNameGate = !loading && !alreadyInRoom && (!shouldJoin || Boolean(error));
  const nameTaken = playerNameTaken(game?.players, nameValue);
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
        if (!ignore) joinedRef.current = true;
      } catch (err) {
        if (!ignore) {
          joinedRef.current = false;
          setError(describeFirebaseError(err));
        }
      }
    }

    void join();

    return () => {
      ignore = true;
      if (playUid && joinedRef.current) void setPlayerConnected(code, playUid, false);
    };
  }, [code, joinNonce, nameValue, playUid, shouldJoin]);

  const continueAsPlayer = async () => {
    const trimmed = nameValue.trim();
    if (!trimmed) return;
    localStorage.setItem(PLAYER_NAME_KEY, trimmed);
    setError('');
    setJoinRequested(true);
    setJoinNonce((nonce) => nonce + 1);
    try {
      await signInAsPlayer();
    } catch (err) {
      setJoinRequested(false);
      setError(describeFirebaseError(err));
    }
  };

  const playing = Boolean(playUid && game?.meta && game.meta.phase !== 'lobby' && game.players[playUid]);

  return (
    <PageShell showSetsLink={false} showHeader={!playing}>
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
            <Button disabled={!nameValue.trim() || nameTaken} onClick={() => void continueAsPlayer()}>
              Continue as player
            </Button>
            {nameTaken && !error ? (
              <p className="text-sm text-red-200">That name is already in this room.</p>
            ) : null}
          </div>
        </section>
      ) : null}
      {error ? <p className="my-3 rounded-xl bg-red-900/50 p-3 text-red-100">{error}</p> : null}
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
