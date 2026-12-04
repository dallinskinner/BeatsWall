// A spare laptop, iPad or TV as a side tower. It only listens to what the Mac says the show is
// doing; it never joins as a fan or writes anything.

import { light, WARM } from './light.js';
import { connect } from './room.js';

const $ = id => document.getElementById(id);
let state = {}, side = 'left', joined = false, calm = false;

$('setup').addEventListener('submit', async event => {
  event.preventDefault();
  const code = $('room').value.trim().toUpperCase();
  side = event.submitter?.value || 'left';
  calm = $('calm').checked;
  $('error').textContent = '';
  try {
    const { db } = await connect();
    if (code.length !== 4 || !(await db.ref(`shows/${code}/host`).get()).exists()) throw new Error("I can't find that show.");
    db.ref(`shows/${code}/state`).on('value', snapshot => { state = snapshot.val() || {}; render(); },
      () => { $('big').textContent = 'Lost the show'; });
  } catch (error) {
    $('error').textContent = error.message;
    return;
  }
  joined = true;
  $('setup').hidden = true;
  $('full').hidden = !document.documentElement.requestFullscreen;
  navigator.wakeLock?.request('screen').catch(() => {});
});

$('full').addEventListener('click', () => {
  document.documentElement.requestFullscreen?.().catch(() => {});
  $('full').hidden = true;
});

function render() {
  const game = state.ended ? null : state.game;
  const pick = state.ended ? null : state.pick;
  $('act').textContent = state.ended ? '' : state.title || '';
  let big = state.headline || '', small = state.detail || '';
  if (state.chant) [big, small] = [state.chant, ''];
  if (state.result) small = state.result;
  if (state.vote) [big, small] = [state.vote.question, 'Vote on your phone'];
  if (game) [big, small] = [game.prompt, game.open ? 'Play on your phone' : game.correct === undefined ? '' : Object.values(game.options || {})[game.correct] || ''];
  // A fan bit fired during a game takes the screen.
  if (pick) [big, small] = [pick.title, pick.body];
  if (state.ended) [big, small] = ['Goodnight!', ''];
  $('big').textContent = big;
  $('small').textContent = small;
  const taps = !pick && game?.kind === 'tapBattle' ? Object.values(game.taps || [0, 0]) : null;
  $('meter').hidden = !taps;
  if (taps) $('meter').firstElementChild.style.width = `${taps[0] + taps[1] ? 100 * taps[1] / (taps[0] + taps[1]) : 50}%`;
}

// ---- the glow, with beams and confetti that match the effect

const canvas = $('glow'), ctx = canvas.getContext('2d');
const seed = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };

function frame(ms) {
  requestAnimationFrame(frame);
  const w = canvas.width = innerWidth, h = canvas.height = innerHeight;
  if (!joined) return;
  const t = ms / 1000 + (side === 'right' ? 0.5 : 0);
  const [color, level] = state.ended ? [WARM, 0.15] : light(state, t, calm);
  const paint = (alpha, tint = color) => `rgba(${tint.map(Math.round).join(',')},${alpha})`;
  const wash = ctx.createLinearGradient(0, h, 0, 0);
  wash.addColorStop(0, paint(level)); wash.addColorStop(1, paint(level * 0.15));
  ctx.fillStyle = wash; ctx.fillRect(0, 0, w, h);
  if (calm || state.ended || state.effect === 'blackout' || state.effect === 'freeze') return;
  const lively = ['chase', 'sweep', 'everything', 'rainbow', 'dance', 'chantFill'].includes(state.effect);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < (lively ? 5 : 2); i++) {
    const swing = Math.sin(t * (0.5 + seed(i, 1)) + i * 2) * (lively ? 0.5 : 0.15);
    const x = side === 'left' ? 0 : w;
    const to = (side === 'left' ? 1 : -1) * (0.5 + swing) * w + x;
    const beam = ctx.createLinearGradient(x, h, to, 0);
    beam.addColorStop(0, paint(0.35 * level)); beam.addColorStop(1, paint(0));
    ctx.fillStyle = beam;
    ctx.beginPath(); ctx.moveTo(x, h); ctx.lineTo(to - w * 0.08, 0); ctx.lineTo(to + w * 0.08, 0); ctx.fill();
  }
  if (['everything', 'rainbow', 'gold', 'wedding'].includes(state.effect)) {
    for (let i = 0; i < 70; i++) {
      const fall = (seed(i, 2) + t * (0.05 + 0.09 * seed(i, 3))) % 1;
      ctx.fillStyle = `hsl(${seed(i, 4) * 360} 90% 65%)`;
      ctx.fillRect(seed(i, 5) * w, fall * h, 6, 10 * Math.abs(Math.sin(t * 4 + i)) + 2);
    }
  }
  ctx.globalCompositeOperation = 'source-over';
}
requestAnimationFrame(frame);

$('room').value = (new URLSearchParams(location.search).get('room') || '').toUpperCase().slice(0, 4);
$('calm').checked = matchMedia('(prefers-reduced-motion: reduce)').matches;
