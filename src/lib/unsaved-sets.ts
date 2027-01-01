import { dismissLostChanges, reportLostChanges } from './lost-changes';
import type { SetAutosaver } from './set-autosaver';

/**
 * Savers whose editor has closed but whose edits are not all saved yet, by set id. Until they are, the database
 * has older text, so the set must be reopened or hosted through its saver.
 */
const savers = new Map<string, SetAutosaver>();

/** Call when the editor closes. Resolves once the edits are saved or the saver has given up. */
export async function finishSaving(saver: SetAutosaver): Promise<void> {
  const { id } = saver.set;
  savers.set(id, saver);
  const done = await saver.close();
  // The set was reopened or deleted meanwhile.
  if (savers.get(id) !== saver) return;
  if (!saver.hasUnsavedChanges) savers.delete(id);
  else if (!done) reportLostChanges(id, saver.set.title);
}

/** Hands over the saver of a set being reopened, if it still has edits to save. */
export function takeUnsavedSet(id: string): SetAutosaver | undefined {
  const saver = savers.get(id);
  forgetUnsavedSet(id);
  return saver;
}

/** Saves any edits left from a closed editor. Resolves to false if the save failed. */
export async function saveUnsavedSet(id: string): Promise<boolean> {
  const saver = savers.get(id);
  if (!saver) return true;
  const saved = await saver.flush();
  if (saved && savers.get(id) === saver) forgetUnsavedSet(id);
  return saved;
}

export function forgetUnsavedSet(id: string): void {
  savers.delete(id);
  dismissLostChanges(id);
}
