// Plays the app in a real phone-sized browser, served from /oh-hell/ only. Any console
// error, uncaught exception or request outside the folder fails the run.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './serve.mjs';

let server;
let browser;
const errors = [];

before(async () => {
  const { chromium } = await import('playwright');
  server = await serve();
  browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
});
after(async () => {
  await browser?.close();
  await server?.close();
  assert.deepEqual(errors, []);
  assert.deepEqual(server.requests.filter((p) => !p.startsWith('/oh-hell/')), []);
});

async function open() {
  const context = await browser.newContext({ viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true });
  context.setDefaultTimeout(5000);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(server.url);
  return page;
}

const act = (page, name, extra = '') => page.locator(`[data-act="${name}"]${extra}`);
const chip = (page, name) => page.locator('#dealers').getByRole('button', { name, exact: true });

async function setup(page, names, dealer = names[0]) {
  await act(page, 'new').click();
  for (const n of names) {
    await page.fill('#add-name', n);
    await page.keyboard.press('Enter');
  }
  await chip(page, dealer).click();
}

async function bid(page, ...bids) {
  for (const n of bids) await act(page, 'bid', `[data-n="${n}"]`).click();
}

// Everyone bids 0 except the last to bid (the dealer), who bids 1 more than the hook
// allows; the player left of the dealer takes all the tricks.
async function playRound(page, players, cards) {
  await bid(page, cards, ...Array(players - 2).fill(0), 1);
  await act(page, 'play').click();
  const rows = page.locator('.trick');
  for (let i = 0; i < players - 1; i++) await rows.nth(i).locator('.made-btn').click();
  await rows.nth(players - 1).getByRole('button', { name: 'one fewer' }).click();
  await act(page, 'save').click();
}

const stored = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);

test('setup: live game length, names, dealer, seats and shorter games', async () => {
  const page = await open();
  await act(page, 'new').click();
  const lengths = { 3: '1 up to 17, back to 1, 33', 4: '1 up to 12, back to 1, 23', 5: '1 up to 10, back to 1, 19', 6: '1 up to 8, back to 1, 15', 7: '1 up to 7, back to 1, 13', 8: '1 up to 6, back to 1, 11' };
  const names = ['Ann', 'Bob', 'Cy', 'Dee', 'Eve', 'Fay', 'Gus', 'Hal'];
  for (const [i, n] of names.entries()) {
    await page.fill('#add-name', n);
    await act(page, 'add').click();
    if (lengths[i + 1]) assert.equal(await page.textContent('#length'), `${i + 1} players: ${lengths[i + 1]} rounds`);
  }
  assert.equal(await page.locator('#adder').isVisible(), false, 'no ninth player');
  for (let i = 0; i < 4; i++) await act(page, 'remove').last().click();
  await page.fill('#add-name', ' aNN ');
  await act(page, 'add').click();
  assert.match(await page.textContent('#add-error'), /already playing/);
  await page.fill('#add-name', '');
  await page.locator('[data-name]').nth(1).fill('');
  assert.equal(await page.isDisabled('#start'), true);
  await page.locator('[data-name]').nth(1).fill('ann');
  assert.match(await page.locator('#seats li').nth(1).textContent(), /already used/);
  await page.locator('[data-name]').nth(1).fill('Bob');
  assert.match(await page.textContent('#start-why'), /first dealer/);

  await page.locator('#peak').fill('5');
  assert.equal(await page.textContent('#length'), '4 players: 1 up to 5, back to 1, 9 rounds');
  await act(page, 'peak', '[data-d="-1"]').click();
  assert.equal(await page.textContent('#length'), '4 players: 1 up to 4, back to 1, 7 rounds');

  // Drag Ann to the last seat with a finger.
  await page.evaluate(() => scrollTo(0, 0));
  const from = await page.locator('.handle').first().boundingBox();
  const to = await page.locator('.handle').last().boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y == null ? [] : [{ x: from.x + 20, y }] });
  await touch('touchStart', from.y + 20);
  for (let k = 1; k <= 12; k++) await touch('touchMove', from.y + 20 + ((to.y + 20 - from.y) * k) / 12);
  await touch('touchEnd');
  assert.deepEqual(await page.locator('[data-name]').evaluateAll((l) => l.map((x) => x.value)), ['Bob', 'Cy', 'Dee', 'Ann']);

  await page.reload();
  assert.equal(await page.locator('#seats li').count(), 4, 'setup survives a refresh');
  await act(page, 'random').click();
  await act(page, 'scoring', '[data-id="minus"]').click();
  await act(page, 'hook').click();
  await act(page, 'start').click();
  const [g] = await stored(page, 'ohhell_games');
  assert.deepEqual([g.players, g.peak, g.scoring, g.hook], [['Bob', 'Cy', 'Dee', 'Ann'], 4, 'minus', false]);
  await page.context().close();
});

test('a game: hook, refresh mid-bid, corrections, undo, results and rematch', async () => {
  const page = await open();
  await setup(page, ['Ann', 'Bob', 'Cy', 'Dee']);
  assert.equal(await act(page, 'scoring', '[aria-checked="true"]').getAttribute('data-id'), 'tens');
  await act(page, 'start').click();
  for (let cards = 1; cards <= 4; cards++) {
    await playRound(page, 4, cards);
    await act(page, 'next').click();
  }

  // Round 5, 5 cards, Ann deals: bids of 2, 1, 0.
  assert.match(await page.textContent('.round-head'), /Round 5 of 23.*Deal 5 cards.*Ann deals/s);
  await bid(page, 2, 1);
  await act(page, 'trump', '[data-suit="H"]').click();
  const before = await stored(page, 'ohhell_games');
  await page.reload();
  assert.deepEqual(await stored(page, 'ohhell_games'), before);
  assert.match(await page.textContent('.seats'), /Bob.*2.*Cy.*1.*Dee.*\?/s);
  assert.equal(await page.locator('.suit-H').getAttribute('aria-pressed'), 'true');
  await bid(page, 0);
  assert.equal(await act(page, 'bid', '[data-n="2"]').isDisabled(), true);
  assert.equal(await act(page, 'bid', ':disabled').count(), 1);
  await bid(page, 3);

  // Tricks: + and - and made it; no saving until they add up.
  await act(page, 'play').click();
  const row = (n) => page.locator('.trick', { hasText: n });
  await row('Bob').locator('.made-btn').click();
  await row('Cy').locator('.made-btn').click();
  await row('Dee').locator('.made-btn').click();
  assert.equal(await act(page, 'save').isDisabled(), true);
  await row('Ann').locator('.made-btn').click();
  assert.match(await page.textContent('.action'), /1 too many/);
  await page.reload();
  await row('Ann').getByRole('button', { name: 'one fewer' }).click();
  await act(page, 'save').click();
  assert.match(await page.textContent('.standings'), /Bob.*\+30/s);
  await act(page, 'next').click();
  await playRound(page, 4, 6);

  // Edit round 2 after round 6.
  const running = async () => {
    await page.locator('tbody tr').first().waitFor(); // the screen changes just after the tap
    return page.locator('tbody tr').evaluateAll((l) => l.map((tr) => [...tr.querySelectorAll('td b')].map((b) => Number(b.textContent.replace('−', '-')))));
  };
  await page.locator('.tabs a', { hasText: 'Scores' }).click();
  const was = await running();
  await page.locator('tbody th a').nth(1).click();
  await act(page, 'edit', '[data-kind="tricks"][data-p="1"][data-d="1"]').click();
  assert.equal(await act(page, 'edit-save').isDisabled(), true);
  await act(page, 'edit', '[data-kind="tricks"][data-p="2"][data-d="-1"]').click();
  await page.reload();
  await act(page, 'edit-save').click();
  const now = await running();
  assert.deepEqual(now[0], was[0]);
  for (let i = 1; i < 6; i++) assert.deepEqual(now[i], [was[i][0], was[i][1] + 40, was[i][2] - 50, was[i][3]], `round ${i + 1}`);
  await act(page, 'undo').click();
  assert.deepEqual(await running(), was);

  // Undo steps back through the round itself.
  await page.locator('.tabs a', { hasText: 'Round' }).click();
  await act(page, 'undo').click();
  assert.equal(await act(page, 'save').isVisible(), true);
  await act(page, 'save').click();

  // End early: cancel does nothing, confirm goes to the results.
  await page.locator('.tabs a', { hasText: 'Menu' }).click();
  await act(page, 'end').click();
  await page.locator('dialog button[value=no]').click();
  assert.equal((await stored(page, 'ohhell_games'))[0].status, 'active');
  await act(page, 'end').click();
  await page.locator('dialog button[value=yes]').click();
  assert.match(await page.textContent('.results'), /ended after round 6 of 23/);

  // Rematch keeps players and rules; the deal passes left (Bob dealt round 6).
  await act(page, 'rematch').click();
  assert.equal(await chip(page, 'Cy').getAttribute('aria-pressed'), 'true');
  await act(page, 'start').click();
  assert.match(await page.textContent('.round-head'), /Cy deals/);

  // Names from past games are offered; a second game asks before ending the first.
  await page.locator('.tabs a', { hasText: 'Menu' }).click();
  await act(page, 'new').click();
  for (const n of ['Dee', 'Ann', 'Bob']) await act(page, 'suggest', `[data-name-value="${n}"]`).click();
  await chip(page, 'Dee').click();
  await act(page, 'start').click();
  await page.locator('dialog button[value=yes]').click();
  assert.match(await page.textContent('.round-head'), /Round 1 of 33/);

  // Delete a past game.
  await page.goto(`${server.url}#past`);
  await page.locator('.past').click();
  await act(page, 'delete').click();
  await page.locator('dialog button[value=yes]').click();
  assert.equal(await page.locator('.past').count(), 0);
  assert.ok((await page.evaluate(() => Object.keys(localStorage))).every((k) => k.startsWith('ohhell_')));
  await page.context().close();
});

test('a short game to the end, then offline', async () => {
  const page = await open();
  await setup(page, ['Ann', 'Bob', 'Cy']);
  await page.locator('#peak').fill('2');
  await act(page, 'start').click();
  for (const cards of [1, 2, 1]) {
    await playRound(page, 3, cards);
    if (await act(page, 'next').count()) await act(page, 'next').click();
  }
  await act(page, 'finish').click();
  assert.match(await page.textContent('.final'), /Bob/);
  const registered = await page.evaluate(async () => {
    const r = await navigator.serviceWorker.ready;
    return { scope: new URL(r.scope).pathname, caches: await caches.keys() };
  });
  assert.equal(registered.scope, '/oh-hell/');
  assert.deepEqual(registered.caches, ['ohhell_dev']);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.context().setOffline(true);
  await page.goto(server.url);
  assert.match(await page.textContent('#app'), /Past games/);
  await act(page, 'theme').click();
  await page.reload();
  assert.equal(await page.getAttribute('html', 'data-theme'), 'light');
  assert.equal(await page.locator('.brand img').evaluate((i) => i.naturalWidth > 0), true);
  await page.context().close();
});
