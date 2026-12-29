// Everything saved on the device. Other games share this domain, so every key starts
// with "ohhell_".

const PREFIX = 'ohhell_';
const UNDO_LIMIT = 60;
let onFail = () => {};
export const onSaveFail = (cb) => (onFail = cb);

export function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + key)) ?? fallback;
  } catch {
    return fallback;
  }
}

export function write(key, value) {
  try {
    if (value == null) localStorage.removeItem(PREFIX + key);
    else localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    onFail();
    return false;
  }
}

export const games = () => {
  const list = read('games', []);
  return Array.isArray(list) ? list : [];
};
export const getGame = (id) => games().find((g) => g.id === id) ?? null;
export const activeGame = () => games().find((g) => g.status === 'active') ?? null;

function putGame(game) {
  const list = games();
  const at = list.findIndex((g) => g.id === game.id);
  if (at < 0) list.unshift(game);
  else list[at] = game;
  return write('games', list);
}

// A new game clears older undo history: undoing the end of an old game would otherwise
// leave two games in progress.
export function addGame(game) {
  write('undo', null);
  return putGame(game);
}

export function removeGame(id) {
  write('games', games().filter((g) => g.id !== id));
  const undo = read('undo', {});
  delete undo[id];
  write('undo', undo);
}

// Change a game and save it straight away, keeping the version before for Undo.
export function change(id, label, fn) {
  const game = getGame(id);
  if (!game) return null;
  const before = JSON.stringify(game);
  const result = fn(game);
  if (JSON.stringify(game) === before) return result;
  if (!putGame(game)) return result;
  const undo = read('undo', {});
  undo[id] = [...(undo[id] ?? []), { label, before: JSON.parse(before) }].slice(-UNDO_LIMIT);
  write('undo', undo);
  return result;
}

export const canUndo = (id) => (read('undo', {})[id]?.length ?? 0) > 0;

export function undo(id) {
  const all = read('undo', {});
  const last = all[id]?.pop();
  if (!last) return null;
  if (!putGame(last.before)) return null;
  write('undo', all);
  return last.label;
}

// Names from past games, most recent first.
export function knownNames() {
  const seen = new Map();
  for (const g of games()) for (const name of g.players) if (!seen.has(name.toLocaleLowerCase())) seen.set(name.toLocaleLowerCase(), name);
  return [...seen.values()];
}
