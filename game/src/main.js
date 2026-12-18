// Emberfall Duel — game flow, rendering and the Ash Warden's AI.
//
// You and the Warden each hold a hand from the same 24-card pool. On your
// turn you spend energy (3, +1 every other round, capped at 5) to play any
// number of cards, then end the turn; the Warden plays the face-up intent
// card you have been staring at, plus a second card on harder settings.
// Suits form a cycle (Ember>Grove>Tide>Ember): a hit whose suit beats the
// suit of the opponent's last played card deals +2. Chaining the same suit
// in one turn grows a combo that multiplies score. Guard absorbs damage
// before health. First duellist to 0 health loses the lanterns.

import { SUITS, cardById, buildDeck, mulberry32 } from './cards.js';
import { sfx } from './audio.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
// Difficulty is mostly Warden health; on Warden he also plays a second
// card each turn (chosen by pickOppCard) and hits for +2.
const DIFFS = [
  { name: 'Apprentice', oppHp: 34, oppPlays: 1, bonus: 0 },
  { name: 'Adept',      oppHp: 46, oppPlays: 2, bonus: 0 },
  { name: 'Warden',     oppHp: 58, oppPlays: 2, bonus: 2 },
];

let S = null;          // whole game state
let diff = 1;
let sel = 0;           // keyboard-selected card index
let busy = false;      // true while the Warden is acting

// The Warden's portrait: a hooded mask with ember eyes, drawn as inline SVG.
$('portrait').innerHTML = `
<svg viewBox="0 0 120 120" aria-hidden="true">
  <defs><radialGradient id="pg" cx="50%" cy="32%"><stop offset="0%" stop-color="#6b4423"/><stop offset="100%" stop-color="#20122f"/></radialGradient></defs>
  <rect width="120" height="120" fill="url(#pg)"/>
  <path d="M60 8 C34 8 22 30 24 58 C25 84 40 104 60 112 C80 104 95 84 96 58 C98 30 86 8 60 8Z" fill="#2c1a40" stroke="#e8b64c" stroke-width="2.5"/>
  <path d="M60 22 C44 22 36 38 37 58 C38 78 47 92 60 97 C73 92 82 78 83 58 C84 38 76 22 60 22Z" fill="#e8dcc0"/>
  <path d="M37 58 C46 50 74 50 83 58 C80 44 70 36 60 36 C50 36 40 44 37 58Z" fill="#3a2450"/>
  <ellipse cx="48" cy="60" rx="6" ry="3.6" fill="#1a0f24"/><ellipse cx="72" cy="60" rx="6" ry="3.6" fill="#1a0f24"/>
  <circle cx="48" cy="60" r="2.2" fill="#ff8a3c"/><circle cx="72" cy="60" r="2.2" fill="#ff8a3c"/>
  <path d="M50 84 Q60 78 70 84" stroke="#8e2418" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M60 26 l4 8 l-4 8 l-4 -8Z" fill="#e2543e"/>
  <circle cx="26" cy="96" r="5" fill="#ffc46b"/><circle cx="94" cy="96" r="5" fill="#ffc46b"/>
</svg>`;

function newGame(seed) {
  const rng = mulberry32(seed);
  const d = DIFFS[diff];
  S = {
    rng, round: 1, score: 0, combo: 1, bestCombo: 1, played: 0, over: false, paused: false,
    you: { hp: 30, max: 30, guard: 0, energy: 3, maxEnergy: 3, hand: [], deck: buildDeck(rng), lastSuit: null },
    opp: { hp: d.oppHp, max: d.oppHp, guard: 0, hand: [], deck: buildDeck(rng), lastSuit: null, intent: null },
    clashYou: null, clashOpp: null,
    log: 'The Warden waits. <b>Play a card</b> — his next move is face-up on the right.',
  };
  draw(S.you, 5); draw(S.opp, 5);
  S.opp.intent = S.opp.hand[0] || null;
  sel = 0; busy = false;
}

function draw(who, n) {
  for (let i = 0; i < n; i++) {
    if (!who.deck.length) who.deck = buildDeck(S.rng); // reshuffle a fresh pool
    if (who.hand.length < 7) who.hand.push(who.deck.pop());
  }
}

// Resolve one card played by `me` against `foe`. Returns a log sentence.
function resolve(me, foe, card, isYou) {
  const suit = SUITS[card.suit];
  const beats = suit.beats && foe.lastSuit === suit.beats;
  let msg = '';
  const hit = amount => {
    const total = amount + (beats ? 2 : 0) + (isYou ? 0 : DIFFS[diff].bonus);
    const absorbed = Math.min(foe.guard, total);
    foe.guard -= absorbed;
    foe.hp = Math.max(0, foe.hp - (total - absorbed));
    floater(isYou ? 'opp' : 'you', `-${total}`, beats ? '#ffd24c' : '#ff8a6b');
    sfx.hit(total >= 9);
    return `${total} damage${beats ? ' <b>(suit advantage +2!)</b>' : ''}${absorbed ? `, ${absorbed} blocked by guard` : ''}`;
  };
  switch (card.kind) {
    case 'hit':   msg = hit(card.pow); break;
    case 'hex':   foe.guard = 0; msg = `${hit(card.pow)} and all guard stripped`; break;
    case 'drain': msg = hit(card.pow); me.hp = Math.min(me.max, me.hp + card.heal);
                  floater(isYou ? 'you' : 'opp', `+${card.heal}`, '#9ed67a'); break;
    case 'guard': me.guard += card.pow; floater(isYou ? 'you' : 'opp', `🛡+${card.pow}`, '#8ec9ec'); sfx.guard();
                  msg = `gains ${card.pow} guard`; break;
    case 'mend':  me.hp = Math.min(me.max, me.hp + card.pow);
                  floater(isYou ? 'you' : 'opp', `+${card.pow}`, '#9ed67a'); sfx.heal();
                  msg = `heals ${card.pow}`; break;
    case 'draw':  draw(me, card.pow); msg = `draws ${card.pow} cards`; sfx.deal(); break;
    case 'surge': if (isYou) me.energy += card.pow; msg = `gains ${card.pow} energy`; sfx.turn(); break;
  }
  if (card.draw && card.kind !== 'draw') { draw(me, card.draw); msg += ', draws 1'; }
  me.lastSuit = card.suit;
  return msg;
}

function playCard(index) {
  if (!S || S.over || S.paused || busy) return;
  const card = S.you.hand[index];
  if (!card) return;
  if (card.cost > S.you.energy) {
    sfx.deny();
    S.log = `<b>${card.name}</b> costs ${card.cost}◆ — you have ${S.you.energy}◆. End the turn to refill.`;
    render(); return;
  }
  S.you.energy -= card.cost;
  S.you.hand.splice(index, 1);
  // combo: same suit as your previous card this turn grows the multiplier
  S.combo = (S.clashYou && S.clashYou.suit === card.suit) ? Math.min(5, S.combo + 1) : 1;
  S.bestCombo = Math.max(S.bestCombo, S.combo);
  S.played++;
  const before = S.opp.hp;
  const msg = resolve(S.you, S.opp, card, true);
  S.clashYou = card;
  const dealt = before - S.opp.hp;
  S.score += (dealt * 10 + card.cost * 5 + 5) * S.combo;
  sfx.play(S.combo);
  S.log = `You play <b>${card.name}</b> ${SUITS[card.suit].glyph} — ${msg}.` +
          (S.combo > 1 ? ` <b>Combo ×${S.combo}!</b>` : '');
  sel = Math.min(sel, Math.max(0, S.you.hand.length - 1));
  render();
  checkEnd();
}

function endTurn() {
  if (!S || S.over || S.paused || busy) return;
  busy = true; render();
  $('banner').firstChild.textContent = "WARDEN'S TURN";
  const plays = DIFFS[diff].oppPlays;
  let step = 0;
  const act = () => {
    if (S.over) { busy = false; return; }
    if (step >= plays || !S.opp.hand.length) return nextRound();
    // the intent card is always played first — exactly what you planned for
    let idx = S.opp.hand.indexOf(S.opp.intent);
    if (idx < 0) idx = pickOppCard();
    const [card] = S.opp.hand.splice(idx, 1);
    const msg = resolve(S.opp, S.you, card, false);
    S.clashOpp = card;
    S.log = `The Warden plays <b>${card.name}</b> ${SUITS[card.suit].glyph} — ${msg}.`;
    $('portrait').classList.remove('shake'); void $('portrait').offsetWidth;
    render();
    if (checkEnd()) { busy = false; return; }
    step++;
    setTimeout(act, 950);
  };
  setTimeout(act, 650);
}

// Simple readable AI for the second card: finish you if possible, heal when
// hurt, guard when you threaten lethal, otherwise the biggest hit.
function pickOppCard() {
  const hand = S.opp.hand;
  const hits = hand.filter(c => ['hit', 'hex', 'drain'].includes(c.kind));
  const lethal = hits.find(c => c.pow >= S.you.hp + S.you.guard);
  if (lethal) return hand.indexOf(lethal);
  if (S.opp.hp <= 10) {
    const mend = hand.find(c => c.kind === 'mend' || c.kind === 'drain');
    if (mend) return hand.indexOf(mend);
  }
  if (hits.length) return hand.indexOf(hits.sort((a, b) => b.pow - a.pow)[0]);
  return 0;
}

function nextRound() {
  S.round++;
  S.combo = 1; S.clashYou = null; S.clashOpp = null;
  S.you.maxEnergy = Math.min(5, 3 + Math.floor((S.round - 1) / 2));
  S.you.energy = S.you.maxEnergy;
  S.you.guard = Math.floor(S.you.guard / 2);   // guard fades between rounds
  S.opp.guard = Math.floor(S.opp.guard / 2);
  draw(S.you, 2); draw(S.opp, 2);
  S.opp.intent = S.opp.hand[0] || null;
  S.log = `Round ${S.round}. Energy refilled to ${S.you.energy}◆ — the Warden intends <b>${S.opp.intent ? S.opp.intent.name : 'nothing'}</b>.`;
  busy = false;
  sfx.turn();
  render();
}

function checkEnd() {
  if (S.opp.hp <= 0 || S.you.hp <= 0) {
    S.over = true;
    const win = S.opp.hp <= 0;
    if (win) S.score += S.you.hp * 25 + Math.max(0, 600 - S.round * 40);
    $('endTitle').textContent = win ? 'VICTORY' : 'DEFEAT';
    $('endTitle').className = win ? 'win' : 'lose';
    $('endKicker').textContent = win ? '✦ EVERY LANTERN RELIT ✦' : '✦ THE RIVER GOES DARK ✦';
    $('endText').innerHTML = win
      ? `The Ash Warden bows and returns the flame. You kept <b>${S.you.hp} health</b> ` +
        `through ${S.round} rounds on ${DIFFS[diff].name} — the festival can begin.`
      : `Your last lantern gutters out in round ${S.round}. The Warden keeps the river… ` +
        `this time. Watch his intent, guard the big hits, and chain your suits.`;
    $('tScore').textContent = S.score;
    $('tRounds').textContent = S.round;
    $('tCards').textContent = S.played;
    $('tBest').textContent = '×' + S.bestCombo;
    setTimeout(() => { $('endVeil').classList.add('on'); win ? sfx.win() : sfx.lose(); }, 700);
    render();
    return true;
  }
  return false;
}

// ---------- rendering ----------
function cardEl(card, { key = null, playable = null, fan = 0 } = {}) {
  const el = document.createElement('div');
  el.className = `card s-${card.suit}` + (playable === false ? ' cant' : '');
  if (fan) el.style.transform = `rotate(${fan}deg) translateY(${Math.abs(fan) * 2.2}px)`;
  el.innerHTML = `
    <div class="cost">${card.cost}</div>
    <div class="nm">${card.name}</div>
    <div class="art">${card.art}</div>
    <div class="suit">${SUITS[card.suit].glyph} ${SUITS[card.suit].label} · ${card.kind}</div>
    <div class="txt">${card.txt}</div>
    ${key !== null ? `<div class="key">${key}</div>` : ''}
    <div class="pow">${card.pow}</div>`;
  return el;
}

function floater(who, text, color) {
  const el = document.createElement('div');
  el.className = 'floater';
  el.textContent = text;
  el.style.color = color;
  el.style.left = who === 'opp' ? '790px' : '290px';
  el.style.top = who === 'opp' ? '250px' : '540px';
  $('floaters').appendChild(el);
  setTimeout(() => el.remove(), 1300);
}

function render() {
  if (!S) return;
  const pct = (hp, max) => Math.max(0, hp / max * 100) + '%';
  $('oppHp').firstElementChild.style.width = pct(S.opp.hp, S.opp.max);
  $('oppHp').lastElementChild.textContent = `❤ ${S.opp.hp} / ${S.opp.max}`;
  $('youHp').firstElementChild.style.width = pct(S.you.hp, S.you.max);
  $('youHp').lastElementChild.textContent = `❤ ${S.you.hp} / ${S.you.max}`;
  $('oppGuard').textContent = S.opp.guard;
  $('youGuard').textContent = S.you.guard;
  $('oppDeck').textContent = S.opp.deck.length;
  $('youDeck').textContent = S.you.deck.length;
  $('energy').textContent = `${S.you.energy}/${S.you.maxEnergy}`;
  $('score').textContent = S.score;
  $('combo').textContent = '×' + S.combo;
  $('round').textContent = S.round;
  $('log').innerHTML = S.log;
  if (!busy && !S.over) {
    $('banner').firstChild.textContent = 'YOUR TURN';
    $('banner').querySelector('small').textContent =
      `ROUND ${S.round} · ${DIFFS[diff].name.toUpperCase()} · PLAY CARDS, THEN END TURN`;
  }
  $('endBtn').disabled = busy || S.over;

  // opponent hand: face-down backs, count is public information
  $('oppHand').innerHTML = '';
  S.opp.hand.forEach(() => {
    const b = document.createElement('div');
    b.className = 'back';
    $('oppHand').appendChild(b);
  });
  // intent card, face-up
  $('intentCard').innerHTML = '';
  if (S.opp.intent && !S.over) $('intentCard').appendChild(cardEl(S.opp.intent));
  // clash slots
  const slot = (id, card, label) => {
    const el = $(id);
    el.innerHTML = ''; el.className = 'slot';
    if (card) { el.className = ''; el.appendChild(cardEl(card)); }
    else el.innerHTML = label;
  };
  slot('slotYou', S.clashYou, 'YOUR<br>CARD');
  slot('slotOpp', S.clashOpp, 'WARDEN<br>CARD');
  // your hand, fanned
  const hand = $('youHand');
  hand.innerHTML = '';
  const n = S.you.hand.length;
  S.you.hand.forEach((card, i) => {
    const el = cardEl(card, {
      key: i + 1,
      playable: !busy && card.cost <= S.you.energy,
      fan: (i - (n - 1) / 2) * 3.2,
    });
    if (i === sel) el.classList.add('sel');
    el.title = `${card.name} — ${card.txt}`;
    el.addEventListener('click', () => { sel = i; playCard(i); });
    el.addEventListener('mouseenter', () => { sel = i; renderSel(); });
    hand.appendChild(el);
  });
}
function renderSel() {
  [...$('youHand').children].forEach((el, i) => el.classList.toggle('sel', i === sel));
}

// ---------- screens & input ----------
function showGame() {
  $('titleVeil').classList.remove('on');
  $('endVeil').classList.remove('on');
  $('pauseVeil').classList.remove('on');
  $('game').classList.add('on');
}
function start(seed = (Date.now() % 100000)) {
  newGame(seed);
  showGame();
  render();
  sfx.turn();
}
function toTitle() {
  $('endVeil').classList.remove('on');
  $('pauseVeil').classList.remove('on');
  $('game').classList.remove('on');
  $('titleVeil').classList.add('on');
}
function togglePause(force) {
  if (!S || S.over) return;
  S.paused = force !== undefined ? force : !S.paused;
  $('pauseVeil').classList.toggle('on', S.paused);
}

$('startBtn').addEventListener('click', () => start());
$('againBtn').addEventListener('click', () => start());
$('endBtn').addEventListener('click', endTurn);
$('pauseBtn').addEventListener('click', () => togglePause());
$('helpBtn').addEventListener('click', () => togglePause(true));
$('resumeBtn').addEventListener('click', () => togglePause(false));
$('restartBtn').addEventListener('click', () => start());
$('soundBtn').addEventListener('click', () => {
  $('soundBtn').textContent = sfx.toggle() ? '🔇 Muted (M)' : '🔊 Sound (M)';
});
$('diffRow').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  diff = +b.dataset.diff;
  [...$('diffRow').children].forEach(x => x.classList.toggle('on', x === b));
  sfx.deal();
});

document.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if ($('titleVeil').classList.contains('on')) {
    if (k === 'enter' || k === ' ') { e.preventDefault(); start(); }
    if (['1', '2', '3'].includes(k)) $('diffRow').children[+k - 1].click();
    return;
  }
  if ($('endVeil').classList.contains('on')) {
    if (k === 'r' || k === 'enter') start();
    if (k === 't') toTitle();
    return;
  }
  if (!S) return;
  if (k === 'p' || k === 'escape') togglePause();
  else if (k === 'm') $('soundBtn').click();
  else if (k === 'r') start();
  else if (S.paused) return;
  else if (k >= '1' && k <= '7') playCard(+k - 1);
  else if (k === 'arrowleft') { sel = Math.max(0, sel - 1); renderSel(); }
  else if (k === 'arrowright') { sel = Math.min(S.you.hand.length - 1, sel + 1); renderSel(); }
  else if (k === 'enter') playCard(sel);
  else if (k === ' ' || k === 'e') { e.preventDefault(); endTurn(); }
});

// ---------- deterministic screenshot staging: ?shot=title|play|clash|win|loss&seed=N
const shot = params.get('shot');
const seed = +(params.get('seed') || 7);
if (shot === 'title') {
  toTitle();
} else if (shot) {
  start(seed);
  if (shot === 'play' || shot === 'clash') {
    // a believable mid-duel: round 3, damage on both sides, a card clashed
    S.round = 3; S.score = 486; S.combo = 2; S.bestCombo = 3; S.played = 9;
    S.you.hp = 22; S.you.guard = 5; S.you.energy = 2; S.you.maxEnergy = 4;
    S.opp.hp = 19; S.opp.guard = 3;
    S.you.hand = ['flare', 'briar', 'undertow', 'peek', 'cinder'].map(id => ({ ...cardById(id) }));
    S.opp.hand = S.opp.hand.slice(0, 4);
    S.opp.intent = { ...cardById('wave') };
    S.clashYou = { ...cardById('cinder') };
    if (shot === 'clash') {
      S.clashOpp = { ...cardById('thorn') };
      S.log = 'You play <b>Cinder Dart</b> ♦ — 7 damage <b>(suit advantage +2!)</b> <b>Combo ×2!</b>';
      floater('opp', '-7', '#ffd24c');
    } else {
      S.log = 'Round 3. The Warden intends <b>Lantern Wave</b> ♥ — guard up, or finish him first.';
    }
    sel = 0; render();
  } else if (shot === 'win' || shot === 'loss') {
    S.round = 6; S.played = 17; S.bestCombo = 4;
    if (shot === 'win') { S.opp.hp = 0; S.you.hp = 14; S.score = 1480; }
    else { S.you.hp = 0; S.opp.hp = 9; S.score = 720; }
    S.clashYou = { ...cardById('pyre') };
    render(); checkEnd();
    $('endVeil').classList.add('on'); // no waiting for the reveal timer in a shot
  }
} else {
  toTitle();
}

// exposed for the headless play-test (not used by the game itself)
window.__emberfall = { get state() { return S; }, start, playCard, endTurn };
