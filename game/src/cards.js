// Emberfall Duel — the card pool. Four suits, one cycle:
// Ember beats Grove, Grove beats Tide, Tide beats Ember; Void is wild.
// Every card is original: name, cost, art glyph and effect live here, and
// both duelists draw from the same pool so the Warden's intent is readable.

export const SUITS = {
  ember: { label: 'Ember', glyph: '♦', beats: 'grove' },
  grove: { label: 'Grove', glyph: '♣', beats: 'tide' },
  tide:  { label: 'Tide',  glyph: '♥', beats: 'ember' },
  void:  { label: 'Void',  glyph: '♠', beats: null },
};

// kind: hit (damage), guard (shield), mend (heal), draw, drain (hit + heal),
// surge (gain energy), hex (damage + strip guard). pow is the headline number.
export const POOL = [
  { id:'spark',    name:'Lantern Spark',  suit:'ember', cost:0, kind:'hit',   pow:3,  art:'✦', txt:'Deal 3 damage.' },
  { id:'cinder',   name:'Cinder Dart',    suit:'ember', cost:1, kind:'hit',   pow:5,  art:'➶', txt:'Deal 5 damage.' },
  { id:'flare',    name:'Festival Flare', suit:'ember', cost:2, kind:'hit',   pow:8,  art:'☀', txt:'Deal 8 damage.' },
  { id:'pyre',     name:'River Pyre',     suit:'ember', cost:3, kind:'hit',   pow:12, art:'♨', txt:'Deal 12 damage.' },
  { id:'kindle',   name:'Kindle',         suit:'ember', cost:0, kind:'surge', pow:1,  art:'♡', txt:'Gain 1 energy.' },
  { id:'briar',    name:'Briar Screen',   suit:'grove', cost:1, kind:'guard', pow:6,  art:'❀', txt:'Gain 6 guard.' },
  { id:'thorn',    name:'Thorn Lash',     suit:'grove', cost:1, kind:'hit',   pow:4,  art:'⚘', txt:'Deal 4 damage.' },
  { id:'canopy',   name:'Old Canopy',     suit:'grove', cost:2, kind:'guard', pow:11, art:'♧', txt:'Gain 11 guard.' },
  { id:'sap',      name:'Mending Sap',    suit:'grove', cost:1, kind:'mend',  pow:5,  art:'✿', txt:'Heal 5 health.' },
  { id:'groveheart',name:'Groveheart',    suit:'grove', cost:3, kind:'mend',  pow:11, art:'❦', txt:'Heal 11 health.' },
  { id:'ripple',   name:'Ripple Jab',     suit:'tide',  cost:0, kind:'hit',   pow:2,  art:'≈', txt:'Deal 2, draw 1.', draw:1 },
  { id:'wave',     name:'Lantern Wave',   suit:'tide',  cost:2, kind:'hit',   pow:7,  art:'∿', txt:'Deal 7 damage.' },
  { id:'mirror',   name:'Mirror Pool',    suit:'tide',  cost:1, kind:'guard', pow:5,  art:'◐', txt:'Gain 5 guard, draw 1.', draw:1 },
  { id:'undertow', name:'Undertow',       suit:'tide',  cost:2, kind:'drain', pow:5,  art:'↺', txt:'Deal 5, heal 3.', heal:3 },
  { id:'flood',    name:'Moon Flood',     suit:'tide',  cost:3, kind:'hit',   pow:10, art:'☾', txt:'Deal 10 damage.' },
  { id:'peek',     name:'Star Reading',   suit:'void',  cost:0, kind:'draw',  pow:2,  art:'★', txt:'Draw 2 cards.' },
  { id:'ashveil',  name:'Ash Veil',       suit:'void',  cost:1, kind:'guard', pow:7,  art:'☁', txt:'Gain 7 guard.' },
  { id:'hex',      name:'Snuff Hex',      suit:'void',  cost:2, kind:'hex',   pow:6,  art:'☄', txt:'Deal 6, strip all guard.' },
  { id:'eclipse',  name:'Eclipse Bell',   suit:'void',  cost:3, kind:'drain', pow:8,  art:'●', txt:'Deal 8, heal 4.', heal:4 },
  { id:'secondwind',name:'Second Wind',   suit:'void',  cost:1, kind:'surge', pow:2,  art:'↯', txt:'Gain 2 energy.' },
];

const byId = Object.fromEntries(POOL.map(c => [c.id, c]));
export const cardById = id => byId[id];

// A 24-card duelling deck: cheap cards twice, finishers once.
const RECIPE = [
  'spark','spark','cinder','cinder','flare','pyre','kindle',
  'briar','briar','thorn','thorn','canopy','sap','groveheart',
  'ripple','ripple','wave','mirror','undertow','flood',
  'peek','ashveil','hex','eclipse','secondwind',
];

// Deterministic RNG so ?seed= screenshots and play-tests reproduce exactly.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildDeck(rng) {
  const deck = RECIPE.map(id => ({ ...byId[id] }));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
