import { Button } from '../ui';

interface GameOverPanelProps {
  pending: boolean;
  onPlayAgain: () => void;
  onEndGame: () => void;
}

export function GameOverPanel({ pending, onPlayAgain, onEndGame }: GameOverPanelProps) {
  return (
    <section className="rounded-2xl border border-gold/30 bg-white/5 p-6 text-center">
      <h2 className="mb-4 text-4xl font-black text-gold">Game complete</h2>
      <div className="flex justify-center gap-2">
        <Button disabled={pending} onClick={onPlayAgain}>
          Play again
        </Button>
        <Button variant="danger" onClick={onEndGame}>
          End game
        </Button>
      </div>
    </section>
  );
}
