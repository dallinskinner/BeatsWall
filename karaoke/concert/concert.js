// The fan's phone at a BeatsWall Concert: a light stick in the show's colors, votes, reactions,
// messages and the fan bits. The Mac app hosts the room (BeatsWall/Show/FanRoom.swift).
//
// shows/CODE: { host, createdAt,
//   state: { title, headline, detail, colors:['#rrggbb'], effect, bpm, chant?, result?, cheer?, ended,
//            vote?: { id, question, options }, pick?: { id, bit, fans:{uid:true}, title, body, ask?, finished } },
//   fans/uid: { name, optIn, ts }, votes/voteId/uid: index, reactions/uid: { e, ts },
//   messages/uid: { text, ts }, answers/uid: { pick, text, ts } }

const $ = id => document.getElementById(id);
const REACTIONS = { heart: '❤️', fire: '🔥', clap: '👏', star: '⭐' };
const REACT_GAP_MS = 800, MESSAGE_GAP_MS = 5500;
const SAVE_KEY = 'concert:me';

let db, uid, code, state = {}, me = null, stopWatching = null;
let myVotes = {}, answered = null, lastReaction = 0, lastMessage = 0, lastPick = null, wakeLock = null;

const load = () => { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; } };
const save = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify({ code, ...me, calm: $('calm').checked })); } catch { /* private mode */ } };
const room = path => db.ref(`shows/${code}/${path}`);
const now = () => firebase.database.ServerValue.TIMESTAMP;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('Could not load ' + src));
    document.head.appendChild(s);
  });
}

async function connect() {
  const config = window.KARAOKE_CONFIG?.firebase;
  if (!config) throw new Error('This site has no Firebase settings yet.');
  const base = 'https://www.gstatic.com/firebasejs/10.12.2/';
  await loadScript(base + 'firebase-app-compat.js');
  await Promise.all([loadScript(base + 'firebase-auth-compat.js'), loadScript(base + 'firebase-database-compat.js')]);
  firebase.initializeApp(config);
  // ?emulator on a local server talks to the Firebase emulators instead of the live project.
  if (['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('emulator')) {
    firebase.auth().useEmulator('http://127.0.0.1:9099');
    firebase.database().useEmulator('127.0.0.1', 9000);
  }
  uid = (await firebase.auth().signInAnonymously()).user.uid;
  db = firebase.database();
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
    me = { name, optIn: $('optIn').checked };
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
  // The host can remove a fan; stop acting like one if that happens.
  room('fans/' + uid).on('value', snapshot => { if (!snapshot.exists()) leave(); });
  keepAwake();
}

function leave() {
  stopWatching?.();
  room('fans/' + uid).off();
  state = {};
  document.body.classList.remove('stick');
  for (const id of ['now', 'crowd', 'stickBar', 'chant', 'pick', 'vote', 'result']) $(id).hidden = true;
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
}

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

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const blend = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const RED = [255, 31, 48], BLUE = [32, 87, 255], GOLD = [255, 194, 31], WARM = [255, 168, 90], PINK = [255, 79, 160], GREEN = [43, 227, 107];

/** The phone's color and brightness for the show's effect at `t` seconds. Matches the room roughly, not frame for frame. */
function light(t, calm) {
  const colors = Object.values(state.colors || {}).map(rgb);
  const palette = colors.length ? colors : [PINK];
  let bpm = state.bpm || 120;
  while (bpm > 150) bpm /= 2; // never more than a few pulses a second
  const beats = t * bpm / 60;
  const pulse = calm ? 0.35 : Math.exp(-(beats % 1) * 3.5);
  const wave = period => calm ? 0.5 : 0.5 + 0.5 * Math.sin(t * 2 * Math.PI / period);
  const turn = every => palette[Math.floor(beats / every) % palette.length];
  const glide = speed => { const p = t * speed; return blend(palette[Math.floor(p) % palette.length], palette[(Math.floor(p) + 1) % palette.length], p % 1); };
  switch (state.effect) {
    case 'blackout': case 'overload': return [palette[0], 0];
    case 'police': {
      const swing = calm ? 0.5 : Math.max(-1, Math.min(1, Math.sin(t * 2 * Math.PI * 0.9) * 2.5)) * 0.5 + 0.5;
      return [blend(RED, BLUE, swing), 0.85];
    }
    case 'breathe': return [glide(1 / 12), 0.12 + 0.3 * wave(7)];
    case 'vcr': return [palette[0], 0.06];
    case 'chase': case 'everything': return [turn(4), 0.35 + 0.6 * pulse];
    case 'sweep': return [glide(0.25), 0.45 + 0.4 * pulse];
    case 'candle': return [WARM, calm ? 0.35 : 0.32 + 0.05 * Math.sin(t * 2.3) + 0.04 * Math.sin(t * 5.1)];
    case 'chant': return [palette[0], 0.35 + 0.45 * pulse];
    case 'chantFill': return [turn(2), 0.1 + 0.8 * (state.cheer || 0) / 100];
    case 'rainbow': case 'dance': return [glide(0.6), 0.55 + 0.35 * pulse];
    case 'gold': case 'roulette': return [GOLD, 0.6 + 0.25 * wave(1.7)];
    case 'hops': return [turn(1), 0.3 + 0.5 * pulse];
    case 'wedding': return [PINK, 0.55 + 0.35 * wave(2)];
    case 'ringing': return [GREEN, t % 2.4 < 1.2 ? 0.25 + 0.5 * wave(0.6) : 0.1];
    case 'freeze': return [RED, 0.95];
    default: return [WARM, 0.4];
  }
}

function frame(ms) {
  if (code && $('join').hidden) {
    const picked = state.pick?.fans?.[uid] && state.pick.bit === 'crown';
    let [color, level] = state.ended ? [WARM, 0.15] : picked ? [GOLD, 0.8] : light(ms / 1000, $('calm').checked);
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
$('calm').checked = saved.calm ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
$('room').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); });
$('joinForm').addEventListener('submit', join);
