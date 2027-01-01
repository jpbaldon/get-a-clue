import { FirebaseError } from 'firebase/app';

import { isPermissionDenied } from './firebase';
import type { QuestionSet } from './types';

/** Save once the host has stopped typing for this long. */
export const AUTOSAVE_IDLE_MS = 2000;
/** While the host keeps typing, save at least this often. */
export const AUTOSAVE_MAX_WAIT_MS = 15_000;
export const AUTOSAVE_RETRY_MS = 10_000;
/** How many times to retry a failing save after the host has left the editor. */
export const AUTOSAVE_CLOSE_RETRIES = 6;
/** Firestore waits instead of failing while offline, so a save this slow is reported to the host. */
export const AUTOSAVE_SLOW_MS = 8000;

export type SaveStatus = 'saved' | 'unsaved' | 'saving' | 'slow' | 'error' | 'blocked';

/** True if retrying cannot help: the set is gone, or the host is no longer signed in as its owner. */
function isRefused(error: unknown): boolean {
  // The security rules also report a deleted set as permission-denied.
  return isPermissionDenied(error) || (error instanceof FirebaseError && error.code === 'not-found');
}

/** Waits up to `ms` for a save. Resolves to false if it failed or is still running. */
export function savedWithin(save: Promise<boolean>, ms: number): Promise<boolean> {
  return Promise.race([save, new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms))]);
}

/**
 * Holds the set being edited and saves it as it changes. Only one save runs at a time.
 * It is not tied to a component, so a save can finish after the host has left the editor.
 */
export class SetAutosaver {
  private saved: QuestionSet;
  private current: QuestionSet;
  private inFlight: Promise<boolean> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** When the oldest edit that no save has picked up yet was made. */
  private waitingSince: number | null = null;
  private closed = false;
  /** Changes on every close and reopen, so that reopening ends the retries of an earlier close. */
  private session = 0;
  private status: SaveStatus = 'saved';
  /** The last save was refused. Only an edit or a flush tries again, in case the host has signed back in. */
  private blocked = false;

  constructor(
    set: QuestionSet,
    private readonly write: (before: QuestionSet, after: QuestionSet) => Promise<void>,
    private onStatus: (status: SaveStatus) => void,
  ) {
    this.saved = set;
    this.current = set;
  }

  get set(): QuestionSet {
    return this.current;
  }

  get hasUnsavedChanges(): boolean {
    return this.current !== this.saved;
  }

  update(updater: (set: QuestionSet) => QuestionSet): QuestionSet {
    this.current = updater(this.current);
    this.waitingSince ??= Date.now();
    const longestWait = this.waitingSince + AUTOSAVE_MAX_WAIT_MS - Date.now();
    this.schedule(Math.max(0, Math.min(AUTOSAVE_IDLE_MS, longestWait)));
    if (!this.inFlight) this.report('unsaved');
    return this.current;
  }

  /** Saves everything now. Resolves to false if a save failed. */
  async flush(): Promise<boolean> {
    if (this.inFlight) return (await this.inFlight) && this.flush();
    clearTimeout(this.timer);
    if (!this.hasUnsavedChanges) return true;

    return (await this.startSave()) && this.flush();
  }

  /**
   * Stops reporting status and makes a last save, retrying for about a minute unless it is refused.
   * Resolves to false if it gave up, or to true if it saved or was reopened.
   */
  async close(): Promise<boolean> {
    this.closed = true;
    const session = ++this.session;
    // If the running save fails, newer edits still need their own first try.
    if (this.inFlight) await this.inFlight;

    for (let retriesLeft = AUTOSAVE_CLOSE_RETRIES; ; retriesLeft--) {
      if (await this.flush()) return true;
      if (session !== this.session) return true;
      if (this.blocked || retriesLeft === 0) return false;
      await new Promise((resolve) => setTimeout(resolve, AUTOSAVE_RETRY_MS));
    }
  }

  /** Carries on editing after `close`, and saves anything still unsaved. */
  reopen(onStatus: (status: SaveStatus) => void): void {
    this.closed = false;
    this.session++;
    this.onStatus = onStatus;
    onStatus(this.status);
    void this.flush();
  }

  private startSave(): Promise<boolean> {
    this.inFlight = this.saveOnce().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  private async saveOnce(): Promise<boolean> {
    const snapshot = this.current;
    this.waitingSince = null;
    this.report('saving');
    const slowTimer = setTimeout(() => this.report('slow'), AUTOSAVE_SLOW_MS);

    try {
      await this.write(this.saved, snapshot);
      this.saved = snapshot;
      this.blocked = false;
      this.report(this.hasUnsavedChanges ? 'unsaved' : 'saved');
      return true;
    } catch (error) {
      this.blocked = isRefused(error);
      this.report('error');
      if (!this.closed && !this.blocked) this.schedule(AUTOSAVE_RETRY_MS);
      return false;
    } finally {
      clearTimeout(slowTimer);
    }
  }

  private schedule(ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.saveOnTimer(), ms);
  }

  /** Unlike `flush`, this saves only once, so typing during a save does not cause back-to-back writes. */
  private async saveOnTimer(): Promise<void> {
    if (this.inFlight) await this.inFlight;
    if (this.inFlight || !this.hasUnsavedChanges) return;
    await this.startSave();
  }

  private report(status: SaveStatus): void {
    // Once refused, the host keeps seeing why until a save works.
    this.status = this.blocked ? 'blocked' : status;
    if (!this.closed) this.onStatus(this.status);
  }
}
