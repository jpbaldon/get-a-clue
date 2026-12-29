import { Button } from '../ui';

import { KeyHint } from './KeyHint';

interface JudgeButtonsProps {
  disabled: boolean;
  onJudge: (correct: boolean) => void;
}

/** Disabled rather than hidden when there is nothing to judge, so no other button takes their place. */
export function JudgeButtons({ disabled, onJudge }: JudgeButtonsProps) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <Button className="min-h-16 text-xl" disabled={disabled} onClick={() => onJudge(true)}>
        Correct
        <KeyHint>C</KeyHint>
      </Button>
      <Button variant="danger" className="min-h-16 text-xl" disabled={disabled} onClick={() => onJudge(false)}>
        Incorrect
        <KeyHint>X</KeyHint>
      </Button>
    </div>
  );
}
