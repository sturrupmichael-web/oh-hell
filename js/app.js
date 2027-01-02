// Screens and taps. State lives in store.js and is saved on every change; each screen is
// drawn from it again, so a refresh at any moment comes back to the same place.
import * as E from './engine.js';
import * as S from './store.js';

const app = document.getElementById('app');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const isNum = Number.isInteger;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const score = (n) => (n < 0 ? `−${-n}` : String(n));
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const suit = (t) => (t ? `<span class="suit suit-${t}">${E.SUITS[t].symbol}</span>` : '');

// ---- Routes: #home #setup #round #scores/<id> #results/<id> #edit/<id>/<n> #past ------

const route = () => {
  const [view, id, n] = location.hash.slice(1).split('/');
  return { view: view || 'home', id, n: Number(n) };
};
const go = (hash, replace = false) => {
  selected = null;
  if (location.hash === `#${hash}`) render();
  else if (replace) location.replace(`#${hash}`);
  else location.hash = hash;
};

let selected = null; // the player whose bid is being changed
let shownView = '';

const views = { home, setup, round, scores, results, edit, past };

function render() {
  const r = route();
  if (r.view !== 'edit') S.write('edit', null); // leaving the edit screen drops unsaved changes
  const same = shownView === location.hash;
  const keep = same ? { y: scrollY, table: document.querySelector('.table-wrap'), key: document.activeElement?.dataset?.k } : null;
  const at = keep?.table && [keep.table.scrollLeft, keep.table.scrollTop];
  const html = (views[r.view] ?? home)(r);
  if (html == null) return; // the view sent us somewhere else
  app.innerHTML = html;
  app.dataset.view = r.view;
  shownView = location.hash;
  if (r.view === 'setup') refreshSetup();
  const table = document.querySelector('.table-wrap');
  if (same) {
    if (at && table) [table.scrollLeft, table.scrollTop] = at;
    scrollTo(0, keep.y);
    if (keep.key) document.querySelector(`[data-k="${CSS.escape(keep.key)}"]`)?.focus({ preventScroll: true });
  } else {
    scrollTo(0, 0);
    if (table) table.scrollTop = table.scrollHeight;
  }
  document.querySelector('.seat.now')?.scrollIntoView({ block: 'nearest' });
  keepAwake();
}

// ---- Shared pieces ---------------------------------------------------------------

const header = (title, back) => `<header class="top">
  ${back ? `<a class="icon-btn" href="#${back}" aria-label="Back">‹</a>` : ''}<h1>${title}</h1>
</header>`;

const tabs = (g, on) => `<nav class="tabs" aria-label="Game">
  <a href="#round" ${on === 'round' ? 'aria-current="page"' : ''}>Round</a>
  <a href="#scores/${g.id}" ${on === 'scores' ? 'aria-current="page"' : ''}>Scores</a>
  <button type="button" data-act="undo" data-id="${g.id}" data-k="undo" ${S.canUndo(g.id) ? '' : 'disabled'}>Undo</button>
  <a href="#home">Menu</a>
</nav>`;

function standingsList(g, earned) {
  return `<ol class="standings">${E.standings(g)
    .map(
      (s) => `<li class="${s.rank === 1 ? 'lead' : ''}">
      <span class="rank">${s.rank}</span><span class="name">${esc(s.name)}${s.tied ? ' <small>tied</small>' : ''}</span>
      ${earned ? `<span class="earned ${g.rounds.at(-1).bids[s.player] === g.rounds.at(-1).tricks[s.player] ? 'made' : 'miss'}">${signed(earned[s.player])}</span>` : ''}
      <strong>${score(s.total)}</strong></li>`,
    )
    .join('')}</ol>`;
}

const when = (t) => new Date(t).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

function winnerLine(g) {
  const names = E.standings(g).filter((s) => s.rank === 1).map((s) => esc(s.name));
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
  return names.length > 1 ? `${list} tie` : `${list} wins`;
}

// ---- Home and past games ---------------------------------------------------------

function home() {
  const g = S.activeGame();
  const done = S.games().filter((x) => x.status === 'done');
  const light = document.documentElement.dataset.theme === 'light';
  return `<main class="home">
    <div class="brand"><img src="icons/icon.svg" alt="" width="88" height="88"><h1>Oh Hell</h1><p>Score keeper</p></div>
    ${
      g
        ? `<section class="card"><h2>Game in progress</h2><p>${g.players.map(esc).join(', ')}</p>
           <p class="dim">Round ${E.currentIndex(g) + 1} of ${E.roundCount(g)}</p>
           <a class="btn primary" href="#round">Resume game</a>
           <button type="button" class="btn quiet-danger" data-act="end" data-id="${g.id}">End this game</button></section>`
        : ''
    }
    <div class="stack">
      <button type="button" class="btn ${g ? '' : 'primary'}" data-act="new">New game</button>
      ${done.length ? `<a class="btn" href="#past">Past games <span class="dim">${done.length}</span></a>` : ''}
      <button type="button" class="btn" data-act="theme" data-k="theme">${light ? 'Switch to dark' : 'Switch to light'}</button>
    </div>
  </main>`;
}

function past() {
  const done = S.games().filter((g) => g.status === 'done');
  return `${header('Past games', 'home')}<main class="pad stack">${
    done
      .map(
        (g) => `<a class="card past" href="#results/${g.id}"><strong>${winnerLine(g)}</strong>
        <span>${E.standings(g).map((s) => `${esc(s.name)} ${score(s.total)}`).join(' · ')}</span>
        <span class="dim">${when(g.createdAt)} · ${plural(g.rounds.length, 'round')}</span></a>`,
      )
      .join('') || '<p class="dim">Finished games show up here.</p>'
  }</main>`;
}

// ---- Setup -----------------------------------------------------------------------

let draft = null;
const DRAFT_VERSION = 2; // 2: the default scoring changed, so an older unfinished setup moves to it
const blankDraft = () => ({ v: DRAFT_VERSION, players: [], dealer: null, peak: null, scoring: E.DEFAULT_SCORING, hook: true });
const saveDraft = () => S.write('setup', draft);

function draftFrom(g) {
  const players = g.players.map((name) => ({ uid: newId(), name }));
  // The deal passes left from whoever dealt last.
  const last = g.rounds.length ? E.dealerOf(g, g.rounds.length - 1) : g.firstDealer - 1;
  const max = E.maxPeak(players.length);
  return { v: DRAFT_VERSION, players, dealer: players[(last + 1 + players.length) % players.length].uid, peak: g.peak === max ? null : g.peak, scoring: g.scoring, hook: g.hook };
}

function setup() {
  draft = S.read('setup', null) ?? blankDraft();
  if (draft.v !== DRAFT_VERSION) Object.assign(draft, { v: DRAFT_VERSION, scoring: E.DEFAULT_SCORING });
  return `${header('New game', 'home')}<main class="pad setup">
    <section><h2>Players</h2><p class="dim">In seat order, clockwise. Drag <span aria-hidden="true">≡</span> to move someone.</p>
      <ul id="seats"></ul>
      <div id="adder"><div class="add-row"><input id="add-name" type="text" maxlength="14" autocomplete="off" autocapitalize="words" enterkeyhint="done" placeholder="Player name" aria-label="Player name">
        <button type="button" class="btn" data-act="add">Add</button></div>
        <p class="error" id="add-error" role="alert"></p><div class="chips" id="suggest"></div></div></section>
    <section><h2>First dealer</h2><div class="chips" id="dealers"></div></section>
    <section><h2>Game length</h2><p id="length" aria-live="polite"></p>
      <div id="peak-row"><button type="button" class="step" data-act="peak" data-d="-1" aria-label="Lower the peak">−</button>
        <input id="peak" type="range" min="1" aria-label="Most cards dealt in a round">
        <button type="button" class="step" data-act="peak" data-d="1" aria-label="Raise the peak">+</button></div></section>
    <section><h2>House rules</h2><p class="dim">These lock when the game starts.</p><div id="rules"></div></section>
  </main>
  <footer class="action"><p id="start-why"></p><button type="button" class="btn primary" id="start" data-act="start">Start game</button></footer>`;
}

const seatRow = (p, i) => `<li data-uid="${p.uid}"><button type="button" class="handle" data-uid="${p.uid}" aria-label="Move ${esc(p.name)}. Use arrow up and down.">≡</button>
  <div class="grow"><input type="text" maxlength="14" autocomplete="off" autocapitalize="words" value="${esc(p.name)}" data-name="${p.uid}" aria-label="Seat ${i + 1} name"><p class="error"></p></div>
  <button type="button" class="icon-btn" data-act="remove" data-uid="${p.uid}" aria-label="Remove ${esc(p.name)}">×</button></li>`;

const draftPeak = () => Math.min(draft.peak ?? Infinity, E.maxPeak(Math.max(E.MIN_PLAYERS, draft.players.length)));

function startProblem() {
  const n = draft.players.length;
  if (E.nameErrors(draft.players.map((p) => p.name)).some(Boolean)) return 'Fix the player names first';
  const typed = E.cleanName(document.getElementById('add-name')?.value);
  if (typed && n < E.MAX_PLAYERS) return `Tap Add to include ${typed}, or clear the box`;
  if (n < E.MIN_PLAYERS) return n ? `Add ${plural(E.MIN_PLAYERS - n, 'more player')}` : 'Add 3 to 8 players';
  if (!draft.players.some((p) => p.uid === draft.dealer)) return 'Pick the first dealer';
  return null;
}

// Updates everything on the setup screen except boxes being typed in.
function refreshSetup(rows = true) {
  const $ = (id) => document.getElementById(id);
  const n = draft.players.length;
  if (rows) $('seats').innerHTML = draft.players.map(seatRow).join('');
  const errors = E.nameErrors(draft.players.map((p) => p.name));
  $('seats').querySelectorAll('li').forEach((li, i) => {
    li.querySelector('.error').textContent = errors[i] ?? '';
    li.querySelector('input').setAttribute('aria-invalid', Boolean(errors[i]));
  });
  $('adder').hidden = n >= E.MAX_PLAYERS;
  const taken = (name) => draft.players.some((p) => E.sameName(p.name, name));
  const typed = E.cleanName($('add-name').value).toLocaleLowerCase();
  $('suggest').innerHTML = S.knownNames()
    .filter((name) => !taken(name) && name.toLocaleLowerCase().startsWith(typed))
    .slice(0, 10)
    .map((name) => `<button type="button" class="chip" data-act="suggest" data-name-value="${esc(name)}">+ ${esc(name)}</button>`)
    .join('');
  $('dealers').innerHTML = n
    ? draft.players.map((p) => `<button type="button" class="chip" data-act="dealer" data-uid="${p.uid}" aria-pressed="${p.uid === draft.dealer}">${esc(E.cleanName(p.name) || '…')}</button>`).join('') +
      '<button type="button" class="chip dashed" data-act="random">Random</button>'
    : '<p class="dim">Add players first.</p>';
  const ready = n >= E.MIN_PLAYERS;
  $('peak-row').hidden = !ready;
  const peak = draftPeak();
  $('length').textContent = ready ? E.describeLength(n, peak) : 'Shows once there are 3 players.';
  $('length').classList.toggle('dim', !ready);
  $('peak').max = E.maxPeak(Math.max(E.MIN_PLAYERS, n));
  $('peak').value = peak;
  document.querySelector('[data-act="peak"][data-d="-1"]').disabled = peak <= 1;
  document.querySelector('[data-act="peak"][data-d="1"]').disabled = peak >= E.maxPeak(Math.max(E.MIN_PLAYERS, n));
  $('rules').innerHTML = `<div role="radiogroup" aria-label="Scoring" class="stack">${Object.entries(E.SCORING)
    .map(([id, s]) => `<button type="button" role="radio" class="rule" data-act="scoring" data-id="${id}" aria-checked="${draft.scoring === id}"><strong>${s.title}</strong><span>${s.text}</span></button>`)
    .join('')}</div>
    <button type="button" role="switch" class="rule switch" data-act="hook" aria-checked="${draft.hook}"><strong>Hook rule: ${draft.hook ? 'on' : 'off'}</strong><span>Bids can't add up to the tricks available, so the dealer has one bid they can't make.</span></button>`;
  const why = startProblem();
  $('start-why').textContent = why ?? '';
  $('start').disabled = Boolean(why);
}

function addPlayer(raw) {
  const name = E.cleanName(raw);
  const error = document.getElementById('add-error');
  if (!name) return void (error.textContent = 'Enter a name');
  if (draft.players.some((p) => E.sameName(p.name, name))) return void (error.textContent = `${name} is already playing`);
  if (draft.players.length >= E.MAX_PLAYERS) return;
  draft.players.push({ uid: newId(), name });
  error.textContent = '';
  document.getElementById('add-name').value = '';
  saveDraft();
  refreshSetup();
}

function movePlayer(uid, to) {
  const from = draft.players.findIndex((p) => p.uid === uid);
  if (from < 0 || to < 0 || to >= draft.players.length || to === from) return false;
  draft.players.splice(to, 0, ...draft.players.splice(from, 1));
  saveDraft();
  return true;
}

app.addEventListener('pointerdown', (e) => {
  const handle = e.target.closest('.handle');
  if (!handle || e.button) return;
  e.preventDefault();
  const row = handle.closest('li');
  const list = row.parentElement;
  const startY = e.clientY;
  let base = row.offsetTop;
  row.classList.add('dragging');
  handle.setPointerCapture(e.pointerId);
  const originTop = base;
  const scroll0 = scrollY;
  const move = (ev) => {
    const want = originTop + ev.clientY - startY + scrollY - scroll0;
    // Move the neighbour, never the held row: taking that out of the page ends the drag.
    const rows = [...list.children];
    const i = rows.indexOf(row);
    const prev = rows[i - 1];
    const next = rows[i + 1];
    if (prev && want < prev.offsetTop + prev.offsetHeight / 2 - 4) row.after(prev);
    else if (next && want + row.offsetHeight > next.offsetTop + next.offsetHeight / 2 + 4) row.before(next);
    base = row.offsetTop;
    row.style.transform = `translateY(${want - base}px)`;
  };
  const end = () => {
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', end);
    handle.removeEventListener('pointercancel', end);
    const order = [...list.children].map((li) => li.dataset.uid);
    draft.players.sort((a, b) => order.indexOf(a.uid) - order.indexOf(b.uid));
    saveDraft();
    refreshSetup();
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
});

app.addEventListener('keydown', (e) => {
  if (e.target.id === 'add-name' && e.key === 'Enter') {
    e.preventDefault();
    addPlayer(e.target.value);
  }
  const uid = e.target.closest?.('.handle')?.dataset.uid;
  if (uid && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    e.preventDefault();
    const at = draft.players.findIndex((p) => p.uid === uid);
    if (movePlayer(uid, at + (e.key === 'ArrowUp' ? -1 : 1))) {
      refreshSetup();
      document.querySelector(`.handle[data-uid="${uid}"]`).focus();
    }
  }
});

app.addEventListener('input', (e) => {
  const { name } = e.target.dataset;
  if (name) {
    draft.players.find((p) => p.uid === name).name = e.target.value;
    saveDraft();
    refreshSetup(false);
  } else if (e.target.id === 'add-name') {
    document.getElementById('add-error').textContent = '';
    refreshSetup(false);
  } else if (e.target.id === 'peak') {
    setPeak(Number(e.target.value));
  }
});

function setPeak(n) {
  const max = E.maxPeak(draft.players.length);
  const peak = Math.min(max, Math.max(1, n));
  draft.peak = peak === max ? null : peak; // null follows the maximum as players change
  saveDraft();
  refreshSetup(false);
}

// ---- Current round ---------------------------------------------------------------

function round() {
  const g = S.activeGame();
  if (!g) return go('home', true);
  const i = E.currentIndex(g);
  const r = g.rounds[i];
  return { bid: bidStage, tricks: trickStage, done: scoredStage }[r.stage](g, i, r);
}

function roundHead(g, i, r, trumpOpen) {
  const cards = E.cardsIn(i, g.peak);
  const dir = { up: '↑ Going up', peak: '↕ Peak round', down: '↓ Going down' }[E.direction(i, g.peak)];
  return `<header class="round-head"><p class="dim">Round ${i + 1} of ${E.roundCount(g)} · ${dir}</p>
    <h1>Deal ${plural(cards, 'card')}${trumpOpen ? '' : suit(r.trump)}</h1>
    <p><b class="d">D</b> ${esc(g.players[E.dealerOf(g, i)])} deals</p>
    ${trumpOpen ? trumpPicker(r.trump) : ''}</header>`;
}

const trumpPicker = (on) => `<div class="trump" role="group" aria-label="Trump suit, optional"><span class="dim">Trump</span>${Object.entries(E.SUITS)
  .map(([id, s]) => `<button type="button" data-act="trump" data-suit="${id}" data-k="trump-${id}" aria-pressed="${on === id}" aria-label="${s.name}" class="suit suit-${id}">${s.symbol}</button>`)
  .join('')}</div>`;

function balance(bid, cards) {
  if (bid === cards) return 'Even';
  return bid > cards ? `Over by ${bid - cards}` : `Under by ${cards - bid}`;
}

function bidStage(g, i, r) {
  const cards = E.cardsIn(i, g.peak);
  const dealer = E.dealerOf(g, i);
  const next = E.nextBidder(g, i);
  const now = selected ?? next;
  const totals = E.totalsOf(g);
  const bidTotal = r.bids.reduce((a, b) => a + (b ?? 0), 0);
  const banned = now === dealer ? E.forbiddenBid(g, i) : null;
  const seats = E.bidOrder(g, i)
    .map((p) => {
      const has = isNum(r.bids[p]);
      return `<li><button type="button" class="seat ${p === now ? 'now' : ''}" data-act="pick" data-p="${p}" data-k="seat-${p}" ${has || p === next ? '' : 'disabled'}>
      <span class="name">${esc(g.players[p])}${p === dealer ? ' <b class="d" title="Dealer">D</b>' : ''}</span><span class="dim">${score(totals[p])}</span>
      <span class="val">${has ? r.bids[p] : p === now ? '?' : '–'}</span></button></li>`;
    })
    .join('');
  const pad =
    now == null
      ? `<button type="button" class="btn primary" data-act="play">Hand played? Enter tricks</button>`
      : `<p class="ask"><span class="name"><strong>${esc(g.players[now])}</strong> bids</span>${banned == null ? '' : `<span class="hook">Can't bid ${banned}</span>`}</p>
      <div class="keys">${Array.from({ length: cards + 1 }, (_, n) => `<button type="button" data-act="bid" data-p="${now}" data-n="${n}" data-k="bid-${n}" ${n === banned ? 'disabled' : ''} aria-pressed="${r.bids[now] === n}">${n}</button>`).join('')}</div>`;
  return `<main class="play">${roundHead(g, i, r, true)}
    <p class="tally"><span>Bids <b>${bidTotal}</b> of <b>${cards}</b> ${cards === 1 ? 'trick' : 'tricks'}</span><span>${next == null ? balance(bidTotal, cards) : ''}</span></p>
    <ul class="seats">${seats}</ul></main>
    <footer class="action">${pad}</footer>${tabs(g, 'round')}`;
}

function trickRows(names, order, bids, tricks, cards, dealer) {
  return order
    .map((p) => {
      const t = tricks[p];
      const made = t === bids[p];
      const from = t ?? bids[p];
      return `<li class="trick ${t == null ? '' : made ? 'made' : 'miss'}">
      <span class="who"><span class="name">${esc(names[p])}${p === dealer ? ' <b class="d" title="Dealer">D</b>' : ''}</span><span class="dim">Bid ${bids[p]}</span></span>
      <button type="button" class="made-btn" data-act="took" data-p="${p}" data-n="${bids[p]}" data-k="made-${p}" aria-pressed="${made}" aria-label="${esc(names[p])} made it">Made it</button>
      <button type="button" class="step" data-act="took" data-p="${p}" data-n="${from - 1}" data-k="less-${p}" ${from <= 0 ? 'disabled' : ''} aria-label="${esc(names[p])}: one fewer">−</button>
      <output aria-label="Tricks taken">${t ?? '–'}</output>
      <button type="button" class="step" data-act="took" data-p="${p}" data-n="${from + 1}" data-k="more-${p}" ${from >= cards ? 'disabled' : ''} aria-label="${esc(names[p])}: one more">+</button></li>`;
    })
    .join('');
}

function trickStage(g, i, r) {
  const cards = E.cardsIn(i, g.peak);
  const total = r.tricks.reduce((a, b) => a + (b ?? 0), 0);
  const problem = E.tricksProblem(g, i);
  return `<main class="play">${roundHead(g, i, r, false)}
    <p class="tally ${total > cards ? 'bad' : ''}"><span>Tricks taken <b>${total}</b> of <b>${cards}</b></span><button type="button" class="link" data-act="rebid">Change bids</button></p>
    <ul class="tricks">${trickRows(g.players, E.bidOrder(g, i), r.bids, r.tricks, cards, E.dealerOf(g, i))}</ul></main>
    <footer class="action"><p>${problem ? esc(problem) : ''}</p><button type="button" class="btn primary" data-act="save" ${problem ? 'disabled' : ''}>Save round</button></footer>${tabs(g, 'round')}`;
}

function scoredStage(g, i, r) {
  const last = E.isLastRound(g, i);
  const { earned } = E.ledger(g).at(-1);
  const dealer = g.players[E.dealerOf(g, i + 1)];
  return `<main class="play"><header class="round-head"><p class="dim">Round ${i + 1} of ${E.roundCount(g)}</p><h1>Round scored</h1>
    <p>${plural(r.bids.filter((b, p) => b === r.tricks[p]).length, 'player')} made their bid</p></header>
    ${standingsList(g, earned)}</main>
    <footer class="action">${
      last
        ? '<button type="button" class="btn primary" data-act="finish">See final results</button>'
        : `<button type="button" class="btn primary" data-act="next">Next: ${esc(dealer)} deals ${E.cardsIn(i + 1, g.peak)}</button>`
    }</footer>${tabs(g, 'round')}`;
}

// ---- Scoreboard ------------------------------------------------------------------

function scores({ id }) {
  const g = S.getGame(id);
  if (!g) return go('home', true);
  const rows = E.ledger(g);
  const totals = E.totalsOf(g);
  const lead = E.leaders(g);
  const cls = (p) => (lead.includes(p) ? 'lead' : '');
  const body = rows
    .map((row, i) => {
      const r = g.rounds[i];
      return `<tr><th scope="row"><a href="#edit/${g.id}/${i}" aria-label="Edit round ${i + 1}"><b>${i + 1}</b><span>${plural(E.cardsIn(i, g.peak), 'card')}</span>${suit(r.trump)}</a></th>${g.players
        .map((_, p) => {
          const made = r.bids[p] === r.tricks[p];
          return `<td class="${cls(p)}"><b>${score(row.totals[p])}</b><span class="${made ? 'made' : 'miss'}">${made ? '✓' : '✗'} ${r.bids[p]}/${r.tricks[p]}</span></td>`;
        })
        .join('')}</tr>`;
    })
    .join('');
  const active = g.status === 'active';
  return `${header('Scoreboard', active ? '' : `results/${g.id}`)}<main class="board">
    ${
      rows.length
        ? `<p class="dim">Big number: running total. Small: bid/tricks. Tap a round to fix it.</p>
    <div class="table-wrap" tabindex="0" role="region" aria-label="Scores by round"><table><thead><tr><th scope="col">Round</th>${g.players
      .map((n, p) => `<th scope="col" class="${cls(p)}"><span class="name">${esc(n)}</span><b>${lead.includes(p) ? '<span role="img" aria-label="Leader">★</span> ' : ''}${score(totals[p])}</b></th>`)
      .join('')}</tr></thead><tbody>${body}</tbody></table></div>`
        : '<p class="dim pad">Scores appear here after the first round is saved.</p>'
    }</main>${active ? tabs(g, 'scores') : ''}`;
}

// ---- Edit a finished round -------------------------------------------------------

function editDraft(g, n) {
  const saved = S.read('edit', null);
  if (saved?.id === g.id && saved.n === n) return saved;
  const { bids, tricks, trump } = g.rounds[n];
  return { id: g.id, n, bids: [...bids], tricks: [...tricks], trump };
}

const editProblem = (g, d) => E.bidsProblem(g, d.n, d.bids) ?? E.tricksProblem(g, d.n, d.tricks);

function edit({ id, n }) {
  const g = S.getGame(id);
  if (!g || g.rounds[n]?.stage !== 'done') return go('home', true);
  const d = editDraft(g, n);
  const cards = E.cardsIn(n, g.peak);
  const problem = editProblem(g, d);
  const cell = (kind, p) => {
    const v = d[kind][p];
    const b = (dlt, sign, label) =>
      `<button type="button" class="step" data-act="edit" data-kind="${kind}" data-p="${p}" data-d="${dlt}" data-k="${kind}-${p}-${dlt}" ${v + dlt < 0 || v + dlt > cards ? 'disabled' : ''} aria-label="${esc(g.players[p])}: ${label}">${sign}</button>`;
    const word = kind === 'bids' ? 'bid' : 'trick';
    return `<div class="stepper"><span class="dim">${kind === 'bids' ? 'Bid' : 'Took'}</span>${b(-1, '−', `one ${word} fewer`)}<output>${v}</output>${b(1, '+', `one ${word} more`)}</div>`;
  };
  return `${header(`Edit round ${n + 1}`, `scores/${g.id}`)}<main class="play">
    <p class="dim">${plural(cards, 'card')}, ${esc(g.players[E.dealerOf(g, n)])} dealt. Later totals update when you save.</p>${trumpPicker(d.trump)}
    <ul class="edit-rows">${E.bidOrder(g, n)
      .map((p) => `<li><span class="name">${esc(g.players[p])}</span><span class="earned ${d.bids[p] === d.tricks[p] ? 'made' : 'miss'}">${signed(E.points(d.bids[p], d.tricks[p], g.scoring))}</span>${cell('bids', p)}${cell('tricks', p)}</li>`)
      .join('')}</ul></main>
    <footer class="action low"><p>${problem ? esc(problem) : ''}</p><div class="pair"><button type="button" class="btn" data-act="edit-cancel">Cancel</button><button type="button" class="btn primary" data-act="edit-save" ${problem ? 'disabled' : ''}>Save changes</button></div></footer>`;
}

// ---- Final results ---------------------------------------------------------------

function results({ id }) {
  const g = S.getGame(id);
  if (!g || g.status !== 'done') return go('home', true);
  const list = E.standings(g);
  const best = Math.max(...list.map((s) => s.accuracy));
  const early = g.rounds.length < E.roundCount(g);
  return `${header('Final results', 'home')}<main class="pad results">
    <p class="winner">${winnerLine(g)}<span>${score(list[0].total)} points</span></p>
    <p class="dim">${when(g.createdAt)} · ${early ? `ended after round ${g.rounds.length} of ${E.roundCount(g)}` : plural(g.rounds.length, 'round')} · ${E.SCORING[g.scoring].title.toLowerCase()} · hook ${g.hook ? 'on' : 'off'}</p>
    <table class="final"><thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col">Bids made</th><th scope="col">Best streak</th><th scope="col">Score</th></tr></thead><tbody>${list
      .map(
        (s) => `<tr class="${s.rank === 1 ? 'lead' : ''}"><td>${s.tied ? 'T' : ''}${s.rank}</td><th scope="row">${esc(s.name)}</th>
        <td><b class="${s.accuracy === best && best > 0 ? 'made' : ''}">${Math.round(s.accuracy * 100)}%</b><small>${s.made} of ${s.rounds}</small></td><td>${s.streak}</td><td><strong>${score(s.total)}</strong></td></tr>`,
      )
      .join('')}</tbody></table>
    <div class="stack"><a class="btn" href="#scores/${g.id}">Scoreboard and corrections</a>
      ${S.canUndo(g.id) ? `<button type="button" class="btn" data-act="undo" data-id="${g.id}">Undo last action</button>` : ''}
      <button type="button" class="btn quiet-danger" data-act="delete" data-id="${g.id}">Delete this game</button></div></main>
    <footer class="action low"><button type="button" class="btn primary" data-act="rematch" data-id="${g.id}">Rematch</button></footer>`;
}

// ---- Taps ------------------------------------------------------------------------

function changeRound(label, fn) {
  const g = S.activeGame();
  return S.change(g.id, label, (game) => fn(game, E.currentIndex(game)));
}

// Ending with nothing scored would leave an empty game, so that one is dropped.
function endGame(id) {
  if (E.doneRounds(S.getGame(id))) {
    S.change(id, 'ending the game', E.finishGame);
    return true;
  }
  S.removeGame(id);
  return false;
}

const actions = {
  theme() {
    S.write('theme', document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
    applyTheme();
    render();
  },
  new: () => go('setup'),
  add() {
    const box = document.getElementById('add-name');
    addPlayer(box.value);
    box.focus();
  },
  suggest: ({ nameValue }) => addPlayer(nameValue),
  remove({ uid }) {
    draft.players = draft.players.filter((p) => p.uid !== uid);
    if (draft.dealer === uid) draft.dealer = null;
    saveDraft();
    refreshSetup();
  },
  dealer({ uid }) {
    draft.dealer = uid;
    saveDraft();
    refreshSetup(false);
  },
  random() {
    const pick = draft.players[Math.floor(Math.random() * draft.players.length)];
    draft.dealer = pick.uid;
    saveDraft();
    refreshSetup(false);
    toast(`${E.cleanName(pick.name) || 'That player'} deals first`);
  },
  peak: ({ d }) => setPeak(draftPeak() + Number(d)),
  scoring({ id }) {
    draft.scoring = id;
    saveDraft();
    refreshSetup(false);
  },
  hook() {
    draft.hook = !draft.hook;
    saveDraft();
    refreshSetup(false);
  },
  async start() {
    if (startProblem()) return;
    const old = S.activeGame();
    if (old) {
      const text = E.doneRounds(old) ? 'It will be saved in Past games with the rounds played so far.' : 'No rounds were finished, so it won’t be saved.';
      if (!(await ask('End the game in progress?', text, 'End it and start'))) return;
      endGame(old.id);
    }
    S.addGame(
      E.createGame({
        id: newId(),
        players: draft.players.map((p) => p.name),
        firstDealer: draft.players.findIndex((p) => p.uid === draft.dealer),
        peak: draftPeak(),
        scoring: draft.scoring,
        hook: draft.hook,
        now: Date.now(),
      }),
    );
    if (!S.activeGame()) return; // saving failed; the message is already showing
    S.write('setup', null);
    navigator.storage?.persist?.().catch(() => {});
    go('round', true);
  },
  pick({ p }) {
    selected = Number(p);
    render();
  },
  bid({ p, n }) {
    const g = S.activeGame();
    const cleared = changeRound(`${g.players[p]}'s bid`, (game, i) => E.setBid(game, i, Number(p), Number(n)));
    selected = null;
    render();
    if (cleared) toast(`Hook rule: ${g.players[E.dealerOf(g, E.currentIndex(g))]} must bid again`);
  },
  trump({ suit: s }) {
    const r = route();
    if (r.view === 'edit') {
      const d = editDraft(S.getGame(r.id), r.n);
      d.trump = d.trump === s ? null : s;
      S.write('edit', d);
    } else {
      changeRound('trump', (g, i) => (g.rounds[i].trump = g.rounds[i].trump === s ? null : s));
    }
    render();
  },
  play: () => advance('moving on to tricks', (g, i) => (g.rounds[i].stage = 'tricks')),
  rebid: () => advance('going back to bids', (g, i) => (g.rounds[i].stage = 'bid')),
  took({ p, n }) {
    changeRound(`${S.activeGame().players[p]}'s tricks`, (g, i) => (g.rounds[i].tricks[p] = Number(n)));
    render();
  },
  save: () => advance('saving the round', E.saveRound),
  next: () => advance('starting the next round', E.nextRound),
  finish() {
    const { id } = S.activeGame();
    S.change(id, 'finishing the game', E.finishGame);
    go(`results/${id}`, true);
  },
  async end({ id }) {
    const g = S.getGame(id);
    const text = E.doneRounds(g) ? `It will be saved in Past games with ${plural(E.doneRounds(g), 'finished round')}.` : 'No rounds were finished, so it won’t be saved.';
    if (!(await ask('End this game?', text, 'End game'))) return;
    if (endGame(id)) go(`results/${id}`);
    else render();
  },
  async delete({ id }) {
    if (!(await ask('Delete this game?', 'Its scores will be gone for good. This can’t be undone.', 'Delete'))) return;
    S.removeGame(id);
    go('past', true);
  },
  rematch({ id }) {
    S.write('setup', draftFrom(S.getGame(id)));
    go('setup');
  },
  undo({ id }) {
    const label = S.undo(id);
    if (!label) return;
    toast(`Undid ${label}`);
    const g = S.getGame(id);
    if (g.status === 'active' && route().view !== 'scores') go('round', true);
    else render();
    selected = null;
  },
  edit({ kind, p, d }) {
    const r = route();
    const e = editDraft(S.getGame(r.id), r.n);
    e[kind][p] += Number(d);
    S.write('edit', e);
    render();
  },
  'edit-save'() {
    const { id, n } = route();
    const g = S.getGame(id);
    const d = editDraft(g, n);
    if (editProblem(g, d)) return;
    S.change(id, `the edit to round ${n + 1}`, (game) => E.editRound(game, n, d));
    S.write('edit', null);
    toast(`Round ${n + 1} updated`);
    go(`scores/${id}`, true);
  },
  'edit-cancel'() {
    S.write('edit', null);
    go(`scores/${route().id}`, true);
  },
};

function advance(label, fn) {
  changeRound(label, fn);
  selected = null;
  render();
  scrollTo(0, 0);
}

app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled) actions[el.dataset.act](el.dataset);
});

// ---- Dialog, toast, theme, screen, offline ------------------------------------------

function ask(title, text, yes) {
  const box = document.getElementById('confirm');
  document.getElementById('confirm-title').textContent = title;
  document.getElementById('confirm-text').textContent = text;
  const [no, ok] = box.querySelectorAll('button');
  no.textContent = 'Cancel';
  ok.textContent = yes;
  return new Promise((resolve) => {
    box.returnValue = '';
    no.onclick = () => box.close('no');
    ok.onclick = () => box.close('yes');
    box.addEventListener('close', () => resolve(box.returnValue === 'yes'), { once: true });
    box.showModal();
  });
}

let toastTimer;
function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function applyTheme() {
  const theme = S.read('theme', 'dark') === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = theme === 'light' ? '#f4f2ec' : '#11151a';
}

let lock = null;
let locking = false;
async function keepAwake() {
  const want = Boolean(S.activeGame()) && ['round', 'scores', 'edit'].includes(route().view) && document.visibilityState === 'visible';
  if (!want) {
    lock?.release().catch(() => {});
    lock = null;
    return;
  }
  if (!navigator.wakeLock || locking || (lock && !lock.released)) return;
  locking = true;
  try {
    lock = await navigator.wakeLock.request('screen');
  } catch {
    /* low battery, or needs a tap first: the next tap tries again */
  }
  locking = false;
}

document.addEventListener('visibilitychange', keepAwake);
document.addEventListener('pointerup', keepAwake);
addEventListener('hashchange', () => {
  selected = null;
  render();
});
// The same game open in another tab: show what was just saved there.
addEventListener('storage', (e) => {
  if (e.key?.startsWith('ohhell_') && route().view !== 'setup') {
    applyTheme();
    render();
  }
});
S.onSaveFail(() => toast('This phone wouldn’t save that. Free up space or leave private browsing.'));

async function offline() {
  if (!('serviceWorker' in navigator)) return;
  const hadWorker = Boolean(navigator.serviceWorker.controller);
  const reg = await navigator.serviceWorker.register('sw.js', { scope: './' });
  if (reg.waiting && hadWorker) {
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    reg.waiting.postMessage('update');
  }
}

if (!location.hash && S.activeGame()) history.replaceState(null, '', '#round');
render();
offline().catch(() => {});
