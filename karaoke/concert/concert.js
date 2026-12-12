// The fan's phone at a BeatsWall Concert: a light stick in the show's colors, votes, reactions,
// messages and the fan bits. The Mac app hosts the room (BeatsWall/Show/FanRoom.swift).
//
// shows/CODE: { host, createdAt,
//   state: { title, headline, detail, colors:['#rrggbb'], effect, bpm, chant?, result?, cheer?, ended,
//            vote?: { id, question, options }, pick?: { id, bit, fans:{uid:true}, title, body, ask?, finished } },
//   fans/uid: { name, optIn, ts }, votes/voteId/uid: index, reactions/uid: { e, ts },
//   messages/uid: { text, ts }, answers/uid: { pick, text, ts },
//   plays/gameId/uid: { a, ts }, taps/gameId/uid: { n, ts }, openers/uid: { act, ts },
//   souvenirs/uid: { name, show, honors?, score, rank, setlist? } }
// state also carries game?: { id, kind, prompt, options?, open, correct?, right?, taps?, teams?, seconds? }, openers?: { open, queue?: { uid: place }, on?, fanStage? } and scores?: { uid: points }

import { light, WARM, GOLD } from './light.js';
import { connect as connectFirebase } from './room.js';
import { drawTicket } from './ticket.js';

const $ = id => document.getElementById(id);
const REACTIONS = { heart: '❤️', fire: '🔥', clap: '👏', star: '⭐' };
const REACT_GAP_MS = 800, MESSAGE_GAP_MS = 5500;
const SAVE_KEY = 'concert:me';
const SIDES = ['Left', 'Middle', 'Right'], ROWS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

let db, uid, code, state = {}, me = null, stopWatching = null;
let myPlays = {}, tapGame = null, souvenir = null;
let myVotes = {}, answered = null, lastReaction = 0, lastMessage = 0, lastPick = null, wakeLock = null;

const load = () => { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; } };
const save = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify({ code, ...me, calm: $('calm').checked })); } catch { /* private mode */ } };
const room = path => db.ref(`shows/${code}/${path}`);
const now = () => firebase.database.ServerValue.TIMESTAMP;

async function connect() {
  ({ db, uid } = await connectFirebase());
}

// ---- joining

async function join(event) {
  event.preventDefault();
  const wanted = $('room').value.trim().toUpperCase();
  const name = $('name').value.trim();
  $('joinError').textContent = '';
  if (wanted.length !== 4 || !name) { $('joinError').textContent = 'I need the 4-letter code and your name.'; return; }
  $('joinButton').disabled = true;
  try {
    if (!db) await connect();
    if (!(await db.ref(`shows/${wanted}/host`).get()).exists()) throw new Error("I can't find that show. Check the code on the big screen.");
    code = wanted;
    me = { name, optIn: $('optIn').checked, side: $('side').value };
    await room('fans/' + uid).set({ ...me, ts: now() });
  } catch (error) {
    $('joinError').textContent = /permission/i.test(error.message) ? "Couldn't join. Ask the host to check the room." : error.message;
    $('joinButton').disabled = false;
    return;
  }
  save();
  $('join').hidden = true;
  $('now').hidden = $('crowd').hidden = $('stickBar').hidden = false;
  $('optInLive').checked = me.optIn;
  stopWatching?.();
  const ref = room('state');
  const handler = ref.on('value', snapshot => { state = snapshot.val() || {}; render(); },
    () => { $('headline').textContent = 'Lost the show'; $('detail').textContent = 'Reload the page to join again.'; });
  stopWatching = () => ref.off('value', handler);
  room('souvenirs/' + uid).on('value', snapshot => { souvenir = snapshot.val(); renderSouvenir(); }, () => {});
  // The host can remove a fan; stop acting like one if that happens.
  room('fans/' + uid).on('value', snapshot => { if (!snapshot.exists()) leave(); });
  keepAwake();
}

function leave() {
  stopWatching?.();
  room('fans/' + uid).off();
  room('souvenirs/' + uid).off();
  state = {};
  souvenir = null;
  stopTapping();
  document.body.classList.remove('stick');
  for (const id of ['now', 'crowd', 'stickBar', 'chant', 'pick', 'vote', 'result', 'game', 'souvenir', 'opener', 'toss', 'sign', 'rate']) $(id).hidden = true;
  $('join').hidden = false;
  $('joinButton').disabled = false;
  $('joinError').textContent = 'You left the show.';
}

async function keepAwake() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* not allowed or not supported */ }
}
document.addEventListener('visibilitychange', () => { if (code && document.visibilityState === 'visible') keepAwake(); });

// ---- what's on screen

function render() {
  $('showName').textContent = state.title || 'BeatsWall Concert';
  const seat = !state.ended && state.seats?.[uid];
  $('seat').hidden = !seat;
  if (seat) $('seat').textContent = `🎟 ${SIDES[seat.side]} · Row ${ROWS[Math.min(seat.row, ROWS.length - 1)]} · Seat ${seat.number}`;
  $('headline').textContent = state.ended ? 'Goodnight!' : state.headline || "You're in!";
  $('detail').textContent = state.ended ? 'Thanks for being here.' : state.detail || '';
  $('chant').hidden = !state.chant || state.ended;
  $('chant').textContent = state.chant || '';
  $('cheer').hidden = state.cheer === undefined || state.ended;
  $('cheer').querySelector('i').style.width = (state.cheer || 0) + '%';
  $('result').hidden = !state.result || state.ended;
  $('result').textContent = state.result || '';
  renderVote();
  renderPick();
  renderGame();
  renderSouvenir();
  renderOpener();
  renderFun();
}

// ---- signs, throwing and ratings

const THINGS = { rose: '🌹', plush: '🧸', sock: '🧦', star: '⭐️' };
const TOSS_GAP_MS = 1700, SIGN_GAP_MS = 5200;
let lastToss = 0, lastSign = 0, myStars = 0;

function renderFun() {
  const fun = state.ended ? null : state.fun;
  $('toss').hidden = !fun?.toss;
  $('sign').hidden = !fun?.signs;
  $('rate').hidden = !fun?.rate;
}

for (const [key, emoji] of Object.entries(THINGS)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = emoji;
  button.setAttribute('aria-label', 'Throw a ' + (key === 'plush' ? 'plushie' : key));
  button.addEventListener('click', () => {
    if (Date.now() - lastToss < TOSS_GAP_MS) return;
    lastToss = Date.now();
    navigator.vibrate?.(30);
    room('tosses/' + uid).set({ t: key, ts: now() }).catch(() => {});
  });
  $('things').append(button);
}

$('signForm').addEventListener('submit', async event => {
  event.preventDefault();
  const text = $('signText').value.trim();
  if (!text) return;
  if (Date.now() - lastSign < SIGN_GAP_MS) { $('signNote').textContent = 'Give it a few seconds between signs.'; return; }
  try {
    await room('signs/' + uid).set({ text, ts: now() });
    lastSign = Date.now();
    $('signText').value = '';
    $('signNote').textContent = 'Sign sent! Watch the crowd.';
  } catch { $('signNote').textContent = "That didn't send. Try again in a moment."; }
});

function paintStars() {
  [...$('stars').children].forEach((button, index) => {
    button.className = index < myStars ? 'on' : '';
    button.setAttribute('aria-checked', String(index === myStars - 1));
  });
}

for (let stars = 1; stars <= 5; stars++) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = '⭐️';
  button.setAttribute('role', 'radio');
  button.setAttribute('aria-label', stars === 1 ? '1 star' : stars + ' stars');
  button.addEventListener('click', () => { myStars = stars; paintStars(); });
  $('stars').append(button);
}
paintStars();

$('rateForm').addEventListener('submit', async event => {
  event.preventDefault();
  if (!myStars) { $('rateNote').textContent = 'Tap a star first.'; return; }
  try {
    await room('ratings/' + uid).set({ stars: myStars, text: $('review').value.trim(), ts: now() });
    $('rateNote').textContent = 'Printed! You can change it until the show ends.';
  } catch { $('rateNote').textContent = "That didn't send. Try again."; }
});

// ---- opening the show

let wasOn = false;

function renderOpener() {
  const openers = state.ended ? null : state.openers;
  const place = openers?.queue?.[uid], on = openers?.on === uid;
  $('opener').hidden = !openers || !(openers.open || place || on);
  if (on && !wasOn) {
    document.body.classList.remove('stick');
    navigator.vibrate?.([300, 150, 300]);
    window.scrollTo({ top: 0 });
  }
  wasOn = on;
  if ($('opener').hidden) return;
  $('openerTitle').textContent = openers.fanStage ? '🎄 Fan stage' : 'Open the show';
  $('openerAsk').textContent = openers.fanStage ? "Want to play the fan stage? Say what you'll do." : "Want to be an opener? Say what you'll do.";
  $('openerForm').hidden = !!place || on;
  $('openerPlace').hidden = !place && !on;
  $('openerPlace').textContent = on ? "You're on! Head to the stage. 🎤" : place === 1 ? "You're next in line!" : `You're number ${place} in line.`;
  $('openerLeave').hidden = !place || on;
}

$('openerForm').addEventListener('submit', async event => {
  event.preventDefault();
  const act = $('openerAct').value.trim();
  if (!act) return;
  try {
    await room('openers/' + uid).set({ act, ts: now() });
    $('openerAct').value = '';
    $('openerNote').textContent = "Sent! Watch this spot for your place in line.";
  } catch { $('openerNote').textContent = "That didn't send. Try again in a moment."; }
});

$('openerLeave').addEventListener('click', () => {
  room('openers/' + uid).remove().catch(() => { $('openerNote').textContent = "That didn't work. Try again."; });
});

// ---- crowd games

let lastGame = null;

function renderGame() {
  const game = state.ended ? null : state.game;
  $('game').hidden = !game;
  if (!game) { stopTapping(); return; }
  if (lastGame !== game.id) {
    lastGame = game.id;
    document.body.classList.remove('stick');
    navigator.vibrate?.(150);
    window.scrollTo({ top: 0 });
  }
  const score = state.scores?.[uid];
  $('score').textContent = score ? `Your score: ${score}` : '';
  $('prompt').textContent = game.prompt;
  const battle = game.kind === 'tapBattle';
  $('tapArea').hidden = !battle;
  $('answers').hidden = battle;
  if (battle) { renderBattle(game); return; }
  stopTapping();
  const mine = myPlays[game.id];
  $('answers').replaceChildren(...Object.values(game.options || {}).map((label, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    const right = !game.open && game.correct === index;
    button.className = right ? 'right' : mine === index ? (game.open ? 'on' : 'wrong') : '';
    button.disabled = !game.open || mine !== undefined;
    button.addEventListener('click', async () => {
      myPlays[game.id] = index;
      renderGame();
      try { await room(`plays/${game.id}/${uid}`).set({ a: index, ts: now() }); } catch {
        delete myPlays[game.id];
        renderGame();
        $('verdict').textContent = "That didn't send. Try again.";
      }
    });
    return button;
  }));
  $('verdict').textContent = game.open ? (mine === undefined ? 'Fastest right answers score most.' : 'Locked in!')
    : mine === undefined ? 'Too slow that time.' : mine === game.correct ? 'You got it! 🎉' : 'Not this time.';
}

function renderBattle(game) {
  const team = game.right?.[uid] ? 1 : 0;
  if (tapGame?.id !== game.id) {
    stopTapping();
    tapGame = { id: game.id, taps: 0, sent: 0, busy: false, started: Date.now(), timer: setInterval(sendTaps, 450) };
  }
  const taps = Object.values(game.taps || [0, 0]);
  $('tapButton').disabled = !game.open;
  $('tapButton').className = team ? 'right-team' : 'left-team';
  $('tapButton').textContent = game.open ? `TAP! ${tapGame.taps}` : `${tapGame.taps} taps`;
  const winner = taps[0] === taps[1] ? null : taps[1] > taps[0] ? 1 : 0;
  const names = Object.values(game.teams || {});
  $('verdict').textContent = game.open ? `You're on ${names[team] || `team ${team ? 'RIGHT' : 'LEFT'}`}.`
    : winner === null ? "It's a draw!" : winner === team ? 'Your team won! 🎉' : 'The other side got it.';
}

/** Sends the running count, a few taps at a time: the database refuses impossible jumps. */
async function sendTaps() {
  const battle = tapGame;
  if (!battle || battle.busy || battle.taps === battle.sent || !state.game?.open || state.game.id !== battle.id) return;
  const next = Math.min(battle.taps, battle.sent + 10);
  battle.busy = true;
  try {
    await room(`taps/${battle.id}/${uid}`).set({ n: next, ts: now() });
    battle.sent = next;
  } catch { /* the next tick tries again */ }
  battle.busy = false;
}

function stopTapping() {
  if (tapGame) clearInterval(tapGame.timer);
  tapGame = null;
}

$('tapButton').addEventListener('pointerdown', event => {
  event.preventDefault();
  if (!tapGame || !state.game?.open || Date.now() - tapGame.started > (state.game.seconds || 15) * 1000) return;
  tapGame.taps++;
  $('tapButton').textContent = `TAP! ${tapGame.taps}`;
});

// ---- the souvenir

function renderSouvenir() {
  $('souvenir').hidden = !souvenir || $('join').hidden === false;
}

$('makeTicket').addEventListener('click', () => {
  if (!souvenir) return;
  const url = drawTicket(souvenir, code).toDataURL('image/png');
  $('ticket').src = $('saveTicket').href = url;
  $('ticket').hidden = $('saveTicket').hidden = false;
});

function renderVote() {
  const vote = state.ended ? null : state.vote;
  $('vote').hidden = !vote;
  if (!vote) return;
  $('question').textContent = vote.question;
  $('options').replaceChildren(...Object.values(vote.options || {}).map((label, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.className = myVotes[vote.id] === index ? 'on' : '';
    button.setAttribute('aria-pressed', String(myVotes[vote.id] === index));
    button.addEventListener('click', async () => {
      myVotes[vote.id] = index;
      renderVote();
      try { await room(`votes/${vote.id}/${uid}`).set(index); } catch { delete myVotes[vote.id]; renderVote(); }
    });
    return button;
  }));
}

function renderPick() {
  const pick = state.ended ? null : state.pick;
  $('pick').hidden = !pick;
  if (!pick) return;
  const mine = !!pick.fans?.[uid];
  $('pick').classList.toggle('mine', mine);
  $('pick').classList.toggle('gold', mine && pick.bit === 'crown');
  $('pickWho').textContent = mine ? "It's you!" : 'On the wall';
  $('pickTitle').textContent = mine && pick.bit === 'hotline' && !pick.finished ? '📞 Your phone is ringing' : pick.title;
  $('pickBody').textContent = pick.body;
  $('answerForm').hidden = !(mine && pick.ask && answered !== pick.id);
  $('ask').textContent = pick.ask || '';
  if (mine && lastPick !== pick.id) {
    // Get their attention, and get out of light stick mode so they can see it.
    document.body.classList.remove('stick');
    navigator.vibrate?.(pick.bit === 'hotline' ? [300, 150, 300, 150, 300] : [200]);
    window.scrollTo({ top: 0 });
  }
  if (mine) lastPick = pick.id;
}

$('answerForm').addEventListener('submit', async event => {
  event.preventDefault();
  const text = $('answer').value.trim(), pick = state.pick;
  if (!text || !pick) return;
  try {
    await room('answers/' + uid).set({ pick: pick.id, text, ts: now() });
    answered = pick.id;
    $('answer').value = '';
    renderPick();
  } catch { $('ask').textContent = "That didn't send. Try again."; }
});

// ---- reactions and messages

for (const [key, emoji] of Object.entries(REACTIONS)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = emoji;
  button.setAttribute('aria-label', key);
  button.addEventListener('click', () => {
    if (Date.now() - lastReaction < REACT_GAP_MS) return;
    lastReaction = Date.now();
    room('reactions/' + uid).set({ e: key, ts: now() }).catch(() => {});
  });
  $('reacts').append(button);
}

$('messageForm').addEventListener('submit', async event => {
  event.preventDefault();
  const text = $('message').value.trim();
  if (!text) return;
  if (Date.now() - lastMessage < MESSAGE_GAP_MS) { $('messageNote').textContent = 'Give it a few seconds between messages.'; return; }
  try {
    await room('messages/' + uid).set({ text, ts: now() });
    lastMessage = Date.now();
    $('message').value = '';
    $('messageNote').textContent = 'Sent! The host picks which ones go on the wall.';
  } catch { $('messageNote').textContent = "That didn't send. Try again in a moment."; }
});

$('optInLive').addEventListener('change', () => {
  me.optIn = $('optInLive').checked;
  room('fans/' + uid).set({ ...me, ts: now() }).catch(() => {});
  save();
});
$('calm').addEventListener('change', save);
$('stick').addEventListener('click', event => { event.stopPropagation(); document.body.classList.toggle('stick'); $('stick').textContent = document.body.classList.contains('stick') ? 'Show controls' : 'Light stick mode'; });

// ---- the light stick

function frame(ms) {
  if (code && $('join').hidden) {
    const picked = state.pick?.fans?.[uid] && state.pick.bit === 'crown';
    let [color, level] = state.ended ? [WARM, 0.15] : picked ? [GOLD, 0.8] : light(state, ms / 1000, $('calm').checked, state.seats?.[uid]?.side ?? ['left', 'middle', 'right'].indexOf(me?.side || 'middle'));
    // Behind the controls the glow stays dim enough to read over.
    if (!document.body.classList.contains('stick')) level *= 0.5;
    $('glow').style.background = `rgb(${color.map(v => Math.round(v * level)).join(',')})`;
  } else {
    $('glow').style.background = '';
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---- start

const saved = load();
const asked = new URLSearchParams(location.search).get('room');
$('room').value = (asked || saved.code || '').toUpperCase().slice(0, 4);
$('name').value = saved.name || '';
$('optIn').checked = !!saved.optIn;
$('side').value = saved.side || 'middle';
$('calm').checked = saved.calm ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
$('room').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); });
$('joinForm').addEventListener('submit', join);
