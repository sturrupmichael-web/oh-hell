// The rules of the game and nothing else: no DOM, no storage. Totals are never stored,
// they are always worked out from the bids and tricks, so editing any round fixes
// every later total by itself.

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;

export const DEFAULT_SCORING = 'tens';
export const SCORING = {
  tens: { title: 'Win or lose tens', text: 'Exact bid: 10, plus 10 per trick. Miss: lose 10, plus 10 per trick over or under.' },
  zero: { title: 'Miss scores 0', text: 'Exact bid: 10 + bid. Miss: 0.' },
  tricks: { title: 'Miss scores tricks', text: 'Exact bid: 10 + bid. Miss: 1 point per trick taken.' },
  minus: { title: 'Miss loses points', text: 'Exact bid: 10 + bid. Miss: minus 1 per trick over or under.' },
};

export const SUITS = {
  S: { symbol: '♠', name: 'Spades' },
  H: { symbol: '♥', name: 'Hearts' },
  D: { symbol: '♦', name: 'Diamonds' },
  C: { symbol: '♣', name: 'Clubs' },
  N: { symbol: 'NT', name: 'No trump' },
};

const sum = (list) => list.reduce((a, b) => a + (b || 0), 0);
const isNum = (n) => Number.isInteger(n);

// One card is always left over to flip for trump, hence 51.
export const maxPeak = (players) => Math.floor(51 / players);
export const totalRounds = (peak) => peak * 2 - 1;
export const cardsIn = (index, peak) => (index < peak ? index + 1 : peak * 2 - 1 - index);
export const direction = (index, peak) => (index === peak - 1 ? 'peak' : index < peak ? 'up' : 'down');

export function describeLength(players, peak) {
  const rounds = totalRounds(peak);
  if (peak === 1) return `${players} players: 1 card, 1 round`;
  return `${players} players: 1 up to ${peak}, back to 1, ${rounds} rounds`;
}

export function points(bid, took, scoring) {
  if (scoring === 'tens') return bid === took ? 10 + 10 * bid : -(10 + 10 * Math.abs(bid - took));
  if (bid === took) return 10 + bid;
  if (scoring === 'tricks') return took;
  if (scoring === 'minus') return -Math.abs(bid - took);
  return 0;
}

export const cleanName = (name) => String(name ?? '').trim().replace(/\s+/g, ' ');
const nameKey = (name) => cleanName(name).toLocaleLowerCase();
export const sameName = (a, b) => nameKey(a) === nameKey(b);

// One message per name, or null when that name is fine.
export function nameErrors(names) {
  return names.map((name, i) => {
    if (!cleanName(name)) return 'Enter a name';
    return names.some((other, j) => j !== i && sameName(other, name)) ? 'Name already used' : null;
  });
}

const newRound = (players) => ({ bids: Array(players).fill(null), tricks: Array(players).fill(null), trump: null, stage: 'bid' });

export function createGame({ id, players, firstDealer, peak, scoring = DEFAULT_SCORING, hook = true, now }) {
  return {
    id,
    createdAt: now,
    status: 'active',
    players: players.map(cleanName),
    firstDealer,
    peak: Math.min(Math.max(1, peak), maxPeak(players.length)),
    scoring,
    hook,
    rounds: [newRound(players.length)],
  };
}

export const roundCount = (g) => totalRounds(g.peak);
export const dealerOf = (g, index) => (g.firstDealer + index) % g.players.length;
export const currentIndex = (g) => g.rounds.length - 1;
export const doneRounds = (g) => g.rounds.filter((r) => r.stage === 'done').length;
export const isLastRound = (g, index) => index === roundCount(g) - 1;

// Seats in bidding order: left of the dealer first, the dealer last.
export function bidOrder(g, index) {
  const n = g.players.length;
  return Array.from({ length: n }, (_, k) => (dealerOf(g, index) + 1 + k) % n);
}

// The bid the dealer may not make, or null. Only known once everyone else has bid.
export function forbiddenBid(g, index, bids = g.rounds[index].bids) {
  if (!g.hook) return null;
  const dealer = dealerOf(g, index);
  const others = bids.filter((_, p) => p !== dealer);
  if (others.some((b) => !isNum(b))) return null;
  const left = cardsIn(index, g.peak) - sum(others);
  return left >= 0 ? left : null;
}

export const nextBidder = (g, index) => bidOrder(g, index).find((p) => !isNum(g.rounds[index].bids[p])) ?? null;

// Returns true when the dealer's bid had to be cleared because it became forbidden.
export function setBid(g, index, player, bid) {
  const { bids } = g.rounds[index];
  const dealer = dealerOf(g, index);
  if (!isNum(bid) || bid < 0 || bid > cardsIn(index, g.peak)) throw new Error('Bid out of range');
  if (player === dealer && nextBidder(g, index) !== null && nextBidder(g, index) !== dealer) throw new Error('The dealer bids last');
  if (player === dealer && bid === forbiddenBid(g, index)) throw new Error('Hook rule: the dealer cannot make this bid');
  bids[player] = bid;
  if (player !== dealer && isNum(bids[dealer]) && bids[dealer] === forbiddenBid(g, index)) {
    bids[dealer] = null;
    return true;
  }
  return false;
}

// What stops a set of tricks from being saved, or null when it adds up.
export function tricksProblem(g, index, tricks = g.rounds[index].tricks) {
  const cards = cardsIn(index, g.peak);
  const total = sum(tricks);
  if (total > cards) return `${total - cards} too many: only ${cards} ${cards === 1 ? 'trick' : 'tricks'} this round`;
  const waiting = g.players.filter((_, p) => !isNum(tricks[p]));
  if (waiting.length) return waiting.length > 2 ? `${waiting.length} players still to enter` : `Still to enter: ${waiting.join(' and ')}`;
  if (total < cards) return `${cards - total} ${cards - total === 1 ? 'trick' : 'tricks'} not accounted for`;
  return null;
}

export function bidsProblem(g, index, bids = g.rounds[index].bids) {
  const cards = cardsIn(index, g.peak);
  if (bids.some((b) => !isNum(b) || b < 0 || b > cards)) return 'Every player needs a bid';
  const dealer = dealerOf(g, index);
  if (bids[dealer] === forbiddenBid(g, index, bids)) return `Hook rule: bids can't add up to ${cards}. ${g.players[dealer]} dealt, so that bid must change.`;
  return null;
}

export function saveRound(g, index) {
  if (bidsProblem(g, index) || tricksProblem(g, index)) throw new Error('Round is not complete');
  g.rounds[index].stage = 'done';
}

export function nextRound(g) {
  const index = currentIndex(g);
  if (g.rounds[index].stage !== 'done' || isLastRound(g, index)) throw new Error('No next round');
  g.rounds.push(newRound(g.players.length));
}

export function editRound(g, index, { bids, tricks, trump }) {
  if (g.rounds[index].stage !== 'done') throw new Error('Only finished rounds can be edited');
  if (bidsProblem(g, index, bids) || tricksProblem(g, index, tricks)) throw new Error('Round does not add up');
  Object.assign(g.rounds[index], { bids: [...bids], tricks: [...tricks], trump });
}

// Drops a half-entered round, so that only finished rounds count.
export function finishGame(g) {
  g.rounds = g.rounds.filter((r) => r.stage === 'done');
  g.status = 'done';
}

// Per finished round: points for the round and the running total, per player.
export function ledger(g) {
  const totals = g.players.map(() => 0);
  return g.rounds
    .filter((r) => r.stage === 'done')
    .map((r) => {
      const earned = r.bids.map((b, p) => points(b, r.tricks[p], g.scoring));
      earned.forEach((n, p) => (totals[p] += n));
      return { earned, totals: [...totals] };
    });
}

export const totalsOf = (g) => ledger(g).at(-1)?.totals ?? g.players.map(() => 0);

// Ranked best first; equal scores share a rank and the next rank is skipped (1, 1, 3).
export function standings(g) {
  const totals = totalsOf(g);
  const done = g.rounds.filter((r) => r.stage === 'done');
  return g.players
    .map((name, player) => {
      let made = 0;
      let run = 0;
      let streak = 0;
      for (const r of done) {
        const hit = r.bids[player] === r.tricks[player];
        run = hit ? run + 1 : 0;
        made += hit ? 1 : 0;
        streak = Math.max(streak, run);
      }
      const rank = 1 + totals.filter((t) => t > totals[player]).length;
      return { player, name, total: totals[player], rank, tied: totals.filter((t) => t === totals[player]).length > 1, made, rounds: done.length, accuracy: done.length ? made / done.length : 0, streak };
    })
    .sort((a, b) => a.rank - b.rank || a.player - b.player);
}

export const leaders = (g) => (doneRounds(g) ? standings(g).filter((s) => s.rank === 1).map((s) => s.player) : []);
