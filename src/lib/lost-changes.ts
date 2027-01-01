/** Titles of sets whose last edits could not be saved after the host left the editor. */
let titles: readonly string[] = [];
const listeners = new Set<() => void>();

function setTitles(next: readonly string[]): void {
  titles = next;
  listeners.forEach((listener) => listener());
}

export function subscribeLostChanges(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getLostChanges(): readonly string[] {
  return titles;
}

export function reportLostChanges(title: string): void {
  if (!titles.includes(title)) setTitles([...titles, title]);
}

export function dismissLostChanges(): void {
  setTitles([]);
}
