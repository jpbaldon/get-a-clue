/**
 * In-memory stand-in for the parts of `firebase/database` that game.ts uses. Use it with:
 *
 *   vi.mock('firebase/database', () => import('@/test/fake-rtdb'));
 *
 * It copies the Realtime Database behavior the game depends on: null and empty objects are not stored,
 * undefined is rejected, server timestamps are filled in on write (from Date.now()), updates can span several paths, and a transaction that throws writes nothing.
 * It does not apply database.rules.json, and it does not retry transactions.
 */
type Json = unknown;
type Tree = Record<string, Json>;

interface FakeRef {
  path: string;
}

interface FakeSnapshot {
  exists: () => boolean;
  val: () => Json;
}

interface Listener {
  path: string;
  callback: (snapshot: FakeSnapshot) => void;
}

let root: Tree = {};
let listeners: Listener[] = [];

const split = (path: string) => path.split('/').filter(Boolean);

/** Drop what the real database would not store. */
function prune(value: Json, path: string): Json {
  if (value === undefined) throw new Error(`Realtime Database rejects undefined (at ${path}).`);
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.length ? value.map((item, index) => prune(item, `${path}/${index}`)) : null;
  }
  if ((value as Tree)['.sv'] === 'timestamp') return Date.now();
  const entries = Object.entries(value)
    .map(([key, child]) => [key, prune(child, `${path}/${key}`)] as const)
    .filter(([, child]) => child !== null);
  return entries.length ? Object.fromEntries(entries) : null;
}

/** Always returns a copy, so callers cannot change stored data by accident. */
function readPath(path: string): Json {
  const value = split(path).reduce<Json>((node, key) => (node as Tree | null | undefined)?.[key], root);
  return structuredClone(value ?? null);
}

function writePath(path: string, value: Json): void {
  const keys = split(path);
  const next = structuredClone(root);
  let node = next;
  keys.slice(0, -1).forEach((key) => {
    if (typeof node[key] !== 'object' || node[key] === null) node[key] = {};
    node = node[key] as Tree;
  });
  node[keys[keys.length - 1]] = structuredClone(value);
  root = (prune(next, '') ?? {}) as Tree;
}

function snapshot(path: string): FakeSnapshot {
  const value = readPath(path);
  return { exists: () => value !== null, val: () => value };
}

function notify(): void {
  [...listeners].forEach(({ path, callback }) => callback(snapshot(path)));
}

export const serverTimestamp = () => ({ '.sv': 'timestamp' });

export const ref = (_db: unknown, path = ''): FakeRef => ({ path });

export async function get(target: FakeRef): Promise<FakeSnapshot> {
  return snapshot(target.path);
}

export async function set(target: FakeRef, value: Json): Promise<void> {
  writePath(target.path, value);
  notify();
}

export async function update(target: FakeRef, values: Tree): Promise<void> {
  Object.entries(values).forEach(([path, value]) => writePath(`${target.path}/${path}`, value));
  notify();
}

export async function remove(target: FakeRef): Promise<void> {
  await set(target, null);
}

export async function runTransaction(target: FakeRef, apply: (current: Json) => Json): Promise<void> {
  const next = apply(readPath(target.path));
  // The real API aborts, without writing, when the callback returns undefined.
  if (next !== undefined) await set(target, next);
}

export function onValue(target: FakeRef, callback: Listener['callback']): () => void {
  const listener = { path: target.path, callback };
  listeners.push(listener);
  callback(snapshot(target.path));
  return () => {
    listeners = listeners.filter((item) => item !== listener);
  };
}

/** Accepts disconnect hooks but never runs them: the fake has no connection to lose. */
export function onDisconnect() {
  return { set: async () => undefined, cancel: async () => undefined };
}

// Helpers for tests. The real module does not have these.

export function resetFakeRtdb(): void {
  root = {};
  listeners = [];
}

export function seed(path: string, value: Json): void {
  writePath(path, value);
}

export function peek<T>(path: string): T {
  return readPath(path) as T;
}

export function listenerCount(): number {
  return listeners.length;
}
