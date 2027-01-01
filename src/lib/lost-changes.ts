export interface LostChanges {
  id: string;
  title: string;
}

/** Sets whose last edits could not be saved after the host left the editor. */
let lost: readonly LostChanges[] = [];
const listeners = new Set<() => void>();

function setLost(next: readonly LostChanges[]): void {
  lost = next;
  listeners.forEach((listener) => listener());
}

export function subscribeLostChanges(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getLostChanges(): readonly LostChanges[] {
  return lost;
}

export function reportLostChanges(id: string, title: string): void {
  setLost([...lost.filter((set) => set.id !== id), { id, title }]);
}

export function dismissLostChanges(id: string): void {
  if (lost.some((set) => set.id === id)) setLost(lost.filter((set) => set.id !== id));
}
