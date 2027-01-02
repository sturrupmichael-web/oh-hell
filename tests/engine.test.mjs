import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';

const NAMES = ['Ann', 'Bob', 'Cy', 'Dee', 'Eve', 'Fay', 'Gus', 'Hal'];
const make = (n = 4, extra = {}) => E.createGame({ id: 'g', players: NAMES.slice(0, n), firstDealer: 0, peak: E.maxPeak(n), now: 0, ...extra });

// Plays one round where seat `winner` bids and takes everything, unless bids are given.
function play(g, bids, tricks) {
  const i = E.currentIndex(g);
  for (const p of E.bidOrder(g, i)) E.setBid(g, i, p, bids[p]);
  g.rounds[i].tricks = [...tricks];
  E.saveRound(g, i);
}

test('peak and round count for 3 to 8 players', () => {
  const table = { 3: [17, 33], 4: [12, 23], 5: [10, 19], 6: [8, 15], 7: [7, 13], 8: [6, 11] };
  for (const [n, [peak, rounds]] of Object.entries(table)) {
    assert.equal(E.maxPeak(Number(n)), peak);
    assert.equal(E.totalRounds(peak), rounds);
    const cards = Array.from({ length: rounds }, (_, i) => E.cardsIn(i, peak));
    assert.equal(cards[0], 1);
    assert.equal(cards.at(-1), 1);
    assert.equal(cards.filter((c) => c === peak).length, 1, 'the peak is played once');
    cards.slice(1).forEach((c, i) => assert.equal(Math.abs(c - cards[i]), 1));
  }
  assert.equal(E.describeLength(4, 12), '4 players: 1 up to 12, back to 1, 23 rounds');
  assert.equal(E.totalRounds(1), 1);
});

test('hook rule: 4 players, 5 cards, bids 2, 1, 0: the dealer cannot bid 2', () => {
  const g = make();
  g.rounds = Array.from({ length: 5 }, () => ({ bids: [null, null, null, null], tricks: [null, null, null, null], trump: null, stage: 'bid' }));
  const i = 4; // 5 cards; seat 0 deals again
  assert.equal(E.cardsIn(i, g.peak), 5);
  assert.deepEqual(E.bidOrder(g, i), [1, 2, 3, 0]);
  assert.equal(E.forbiddenBid(g, i), null);
  assert.throws(() => E.setBid(g, i, 0, 1), /last/);
  [2, 1, 0].forEach((b, k) => E.setBid(g, i, k + 1, b));
  assert.equal(E.forbiddenBid(g, i), 2);
  assert.throws(() => E.setBid(g, i, 0, 2), /Hook/);
  E.setBid(g, i, 0, 3);
  // Changing an earlier bid so that 3 becomes the forbidden one clears the dealer's bid.
  assert.equal(E.setBid(g, i, 1, 1), true);
  assert.equal(g.rounds[i].bids[0], null);
  g.hook = false;
  assert.equal(E.forbiddenBid(g, i), null);
  E.setBid(g, i, 0, 3);
});

test('no bid is forbidden once the others have bid more than the tricks', () => {
  const g = make();
  [1, 1, 0].forEach((b, k) => E.setBid(g, 0, k + 1, b));
  assert.equal(E.forbiddenBid(g, 0), null);
});

test('scoring in tens, the default', () => {
  assert.equal(make().scoring, 'tens');
  assert.equal(E.points(2, 2, 'tens'), 30);
  assert.equal(E.points(2, 1, 'tens'), -20);
  assert.equal(E.points(0, 0, 'tens'), 10);
  assert.equal(E.points(2, 0, 'tens'), -30);
  assert.equal(E.points(0, 2, 'tens'), -30);
});

test('the other scoring rules', () => {
  assert.equal(E.points(2, 2, 'zero'), 12);
  assert.equal(E.points(0, 0, 'zero'), 10);
  assert.equal(E.points(3, 2, 'zero'), 0);
  assert.equal(E.points(2, 2, 'tricks'), 12);
  assert.equal(E.points(3, 2, 'tricks'), 2);
  assert.equal(E.points(3, 0, 'tricks'), 0);
  assert.equal(E.points(3, 1, 'minus'), -2);
  assert.equal(E.points(0, 3, 'minus'), -3);
  assert.equal(E.points(1, 1, 'minus'), 11);
});

test('tricks must add up before a round can be saved', () => {
  const g = make();
  [0, 0, 0].forEach((b, k) => E.setBid(g, 0, k + 1, b));
  E.setBid(g, 0, 0, 0);
  assert.throws(() => E.saveRound(g, 0));
  g.rounds[0].tricks = [0, 0, 0, 0];
  assert.match(E.tricksProblem(g, 0), /1 trick not/);
  g.rounds[0].tricks = [1, 1, 0, 0];
  assert.match(E.tricksProblem(g, 0), /too many/);
  g.rounds[0].tricks = [1, null, null, 0];
  assert.match(E.tricksProblem(g, 0), /Bob and Cy/);
  g.rounds[0].tricks = [1, 0, 0, 0];
  assert.equal(E.tricksProblem(g, 0), null);
});

test('editing round 2 after round 6 changes every later total', () => {
  const g = make(4, { scoring: 'zero' });
  for (let i = 0; i < 6; i++) {
    if (i) E.nextRound(g);
    const cards = E.cardsIn(i, g.peak);
    const dealer = E.dealerOf(g, i);
    const winner = (dealer + 1) % 4;
    // The winner takes everything; the dealer overbids by one so the hook is satisfied.
    play(g, NAMES.slice(0, 4).map((_, p) => (p === winner ? cards : p === dealer ? 1 : 0)), NAMES.slice(0, 4).map((_, p) => (p === winner ? cards : 0)));
  }
  const before = E.ledger(g).map((r) => r.totals);
  const { bids, tricks } = g.rounds[1]; // Cy won both tricks, Bob dealt and missed
  assert.deepEqual([bids, tricks], [[0, 1, 2, 0], [0, 0, 2, 0]]);
  E.editRound(g, 1, { bids, tricks: [0, 1, 1, 0], trump: null }); // Bob makes 1 (+11), Cy misses (-12)
  const after = E.ledger(g).map((r) => r.totals);
  assert.deepEqual(after[0], before[0]);
  for (let i = 1; i < 6; i++) assert.deepEqual(after[i], [before[i][0], before[i][1] + 11, before[i][2] - 12, before[i][3]]);
  assert.throws(() => E.editRound(g, 1, { bids, tricks: [1, 1, 1, 0], trump: null }));
  assert.throws(() => E.editRound(g, 1, { bids: [0, 0, 2, 0], tricks, trump: null }));
});

test('standings: ties share a rank, with accuracy and longest streak', () => {
  const g = make(3, { hook: false, peak: 2, scoring: 'zero' });
  play(g, [0, 0, 0], [0, 0, 1]);
  E.nextRound(g);
  play(g, [0, 0, 1], [1, 0, 1]);
  E.nextRound(g);
  play(g, [1, 1, 0], [1, 0, 0]);
  assert.ok(E.isLastRound(g, 2));
  assert.throws(() => E.nextRound(g));
  E.finishGame(g);
  const s = E.standings(g);
  assert.deepEqual(s.map((x) => [x.name, x.total, x.rank, x.tied]), [['Ann', 21, 1, true], ['Cy', 21, 1, true], ['Bob', 20, 3, false]]);
  assert.deepEqual(s.map((x) => [x.made, x.streak]), [[2, 1], [2, 2], [2, 2]]);
  assert.deepEqual(E.leaders(g), [0, 2]);
});

test('the dealer moves left each round', () => {
  const g = make(3, { firstDealer: 2 });
  assert.deepEqual([0, 1, 2, 3].map((i) => E.dealerOf(g, i)), [2, 0, 1, 2]);
});

test('names: blank and duplicate names are refused', () => {
  assert.deepEqual(E.nameErrors(['Ann', ' ann ', '  ', 'Bob']), ['Name already used', 'Name already used', 'Enter a name', null]);
});
