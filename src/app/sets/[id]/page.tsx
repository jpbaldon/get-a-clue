'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { Button, PageShell, TextField } from '@/components/ui';
import { useQuestionSet } from '@/hooks/useQuestionSets';
import { CATEGORY_COUNT_OPTIONS, LAST_TRUMPET, ROUND1_LABEL, ROUND2_LABEL } from '@/lib/constants';
import {
  clueWasDisplayed,
  displayedKeysInPlay,
  hasUnplayedClues,
  lastTrumpetWasDisplayed,
  setComplete,
  setInPlay,
  withoutDisplayedClue,
  withoutDisplayedLastTrumpet,
} from '@/lib/question-set';
import type { SaveStatus } from '@/lib/set-autosaver';
import type { CategoryCount, QuestionSet, RoundId } from '@/lib/types';

/** How long Back waits for a save before asking whether to leave without it. */
const LEAVE_WAIT_MS = 5000;

const SAVE_STATUS_TEXT: Record<SaveStatus, string> = {
  saved: 'All changes saved',
  unsaved: 'Unsaved changes',
  saving: 'Saving…',
  slow: 'Still saving. Check your connection.',
  error: 'Couldn’t save. Retrying…',
  blocked:
    'Can’t save this set. It may have been deleted, or you may be signed out. Copy your work, then sign in again in another tab and click Save now.',
};

function updateRoundField(
  setData: QuestionSet,
  round: RoundId,
  cat: number,
  row: number,
  field: 'text' | 'answer',
  value: string,
): QuestionSet {
  return {
    ...setData,
    displayedKeys: withoutDisplayedClue(setData.displayedKeys, round, cat, row),
    [round]: {
      ...setData[round],
      clues: setData[round].clues.map((category, catIndex) =>
        category.map((clue, rowIndex) =>
          catIndex === cat && rowIndex === row ? { ...clue, [field]: value } : clue,
        ),
      ),
    },
  };
}

export default function SetEditorPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { setData, updateSet, loading, saveStatus, saveNow } = useQuestionSet(params.id);
  const saveProblem = saveStatus === 'slow' || saveStatus === 'error' || saveStatus === 'blocked';
  const played = setData ? setInPlay(setData) : null;

  const [leaving, setLeaving] = useState(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const goBack = async () => {
    if (leaving) return;
    setLeaving(true);
    const timeout = new Promise<boolean>((resolve) => window.setTimeout(() => resolve(false), LEAVE_WAIT_MS));
    const saved = await Promise.race([saveNow(), timeout]);
    // The host may have left by another link while this waited.
    if (!mounted.current) return;
    if (saved || window.confirm('Your latest changes have not been saved. Leave anyway?')) router.push('/sets');
    else setLeaving(false);
  };

  return (
    <PageShell>
      {loading ? <p>Loading set...</p> : null}
      {setData && played ? (
        <section className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <label className="mb-2 block text-sm font-bold">Set title</label>
              <TextField
                value={setData.title}
                onChange={(event) => updateSet((current) => ({ ...current, title: event.target.value }))}
                className="w-full min-w-80 text-2xl font-black"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button disabled={saveStatus === 'saved'} onClick={() => void saveNow()}>
                Save now
              </Button>
              <Button variant="secondary" disabled={leaving} onClick={() => void goBack()}>
                {leaving ? 'Saving…' : 'Back'}
              </Button>
            </div>
          </div>
          <div>
            <label htmlFor="category-count" className="mb-2 block text-sm font-bold">
              Categories per round
            </label>
            <select
              id="category-count"
              value={setData.categoryCount}
              onChange={(event) => {
                const categoryCount = Number(event.target.value) as CategoryCount;
                updateSet((current) => ({ ...current, categoryCount }));
              }}
              className="rounded-xl border border-cream/30 bg-navy-2 px-3 py-2"
            >
              {CATEGORY_COUNT_OPTIONS.map((count) => (
                <option key={count} value={count}>
                  {count}
                </option>
              ))}
            </select>
            {hasUnplayedClues(setData) ? (
              <p className="mt-2 text-sm text-gold">
                The sixth category in each round is saved but not played. Choose 6 to bring it back.
              </p>
            ) : null}
          </div>
          {setComplete(setData) ? null : (
            <p className="text-sm text-cream/70">
              Changes save automatically, so you can finish later. Hosting requires every category, clue, and answer.
            </p>
          )}
          {displayedKeysInPlay(setData).length > 0 ? (
            <p className="text-sm text-gold">
              Gold “Shown” marks clues opened in a game. Replace those, or keep unmarked clues to reuse.
              Editing a clue or answer clears its mark.
            </p>
          ) : null}
          <p
            role={saveProblem ? 'alert' : undefined}
            className={`fixed bottom-4 right-4 z-10 max-w-sm rounded-xl px-4 py-2 text-sm font-bold shadow-lg ${saveProblem ? 'bg-red-900 text-red-100' : 'bg-navy-2 text-cream/80'}`}
          >
            {SAVE_STATUS_TEXT[saveStatus]}
          </p>
          {(['round1', 'round2'] as const).map((round) => (
            <section key={round} className="rounded-2xl border border-cream/15 bg-white/5 p-4">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-3xl font-black text-gold">
                  {round === 'round1' ? ROUND1_LABEL : ROUND2_LABEL}
                </h2>
                <p className="text-sm text-cream/70">
                  Double Portion cells are chosen at random when the game starts.
                </p>
              </div>
              <div
                className="grid min-w-[1100px] gap-2 overflow-x-auto"
                style={{ gridTemplateColumns: `repeat(${setData.categoryCount}, minmax(0, 1fr))` }}
              >
                {played[round].categories.map((category, cat) => (
                  <TextField
                    key={cat}
                    value={category}
                    onChange={(event) =>
                      updateSet((current) => ({
                        ...current,
                        [round]: {
                          ...current[round],
                          categories: current[round].categories.map((item, index) =>
                            index === cat ? event.target.value : item,
                          ),
                        },
                      }))
                    }
                    className="font-black"
                  />
                ))}
                {setData[round].clues[0].map((_, row) =>
                  played[round].categories.map((_, cat) => {
                    const clue = setData[round].clues[cat][row];
                    const shown = clueWasDisplayed(setData, round, cat, row);

                    return (
                      <div
                        key={`${cat}-${row}`}
                        className={`space-y-2 rounded-xl p-2 ${shown ? 'bg-gold/15 ring-1 ring-gold/40' : 'bg-black/20'}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-center text-xl font-black text-gold">${setData[round].values[row]}</p>
                          {shown ? (
                            <button
                              type="button"
                              className="text-xs font-bold uppercase tracking-wide text-gold hover:text-cream"
                              onClick={() =>
                                updateSet((current) => ({
                                  ...current,
                                  displayedKeys: withoutDisplayedClue(current.displayedKeys, round, cat, row),
                                }))
                              }
                            >
                              Shown · clear
                            </button>
                          ) : null}
                        </div>
                        <textarea
                          value={clue.text}
                          onChange={(event) =>
                            updateSet((current) =>
                              updateRoundField(current, round, cat, row, 'text', event.target.value),
                            )
                          }
                          placeholder="Clue"
                          className="h-24 w-full rounded-lg border border-cream/20 bg-navy-2 p-2"
                        />
                        <textarea
                          value={clue.answer}
                          onChange={(event) =>
                            updateSet((current) =>
                              updateRoundField(current, round, cat, row, 'answer', event.target.value),
                            )
                          }
                          placeholder="Answer"
                          className="h-20 w-full rounded-lg border border-cream/20 bg-navy-2 p-2"
                        />
                      </div>
                    );
                  }),
                )}
              </div>
            </section>
          ))}
          <section className="rounded-2xl border border-gold/30 bg-white/5 p-4">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-3xl font-black text-gold">{LAST_TRUMPET}</h2>
              {lastTrumpetWasDisplayed(setData) ? (
                <button
                  type="button"
                  className="text-sm font-bold uppercase tracking-wide text-gold hover:text-cream"
                  onClick={() =>
                    updateSet((current) => ({
                      ...current,
                      displayedKeys: withoutDisplayedLastTrumpet(current.displayedKeys),
                    }))
                  }
                >
                  Shown in a game · clear
                </button>
              ) : null}
            </div>
            <div className="grid gap-3">
              <TextField
                value={setData.lastTrumpet.category}
                onChange={(event) =>
                  updateSet((current) => ({
                    ...current,
                    displayedKeys: withoutDisplayedLastTrumpet(current.displayedKeys),
                    lastTrumpet: { ...current.lastTrumpet, category: event.target.value },
                  }))
                }
                placeholder="Category"
              />
              <textarea
                value={setData.lastTrumpet.clue}
                onChange={(event) =>
                  updateSet((current) => ({
                    ...current,
                    displayedKeys: withoutDisplayedLastTrumpet(current.displayedKeys),
                    lastTrumpet: { ...current.lastTrumpet, clue: event.target.value },
                  }))
                }
                placeholder="Clue"
                className="h-28 rounded-lg border border-cream/20 bg-navy-2 p-2"
              />
              <textarea
                value={setData.lastTrumpet.answer}
                onChange={(event) =>
                  updateSet((current) => ({
                    ...current,
                    displayedKeys: withoutDisplayedLastTrumpet(current.displayedKeys),
                    lastTrumpet: { ...current.lastTrumpet, answer: event.target.value },
                  }))
                }
                placeholder="Answer"
                className="h-24 rounded-lg border border-cream/20 bg-navy-2 p-2"
              />
            </div>
          </section>
        </section>
      ) : null}
    </PageShell>
  );
}
