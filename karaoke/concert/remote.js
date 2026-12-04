// The host's pocket remote. It can do nothing until the Mac allows this phone: both show the
// same four digits, and the database only takes commands from the phone the host approved.

import { connect } from './room.js';

const $ = id => document.getElementById(id);
const BITS = { police: 'Beat Police', crown: 'Main Character', woofie: 'Woofie adopts', tooBright: 'Too Bright', wedding: 'Wall Wedding', hotline: 'Hotline call', freeze: 'Freeze dance', secretOutro: 'Secret outro', bestieCam: 'Bestie Cam', news: 'Breaking News', court: 'Fan Court', superlative: 'Superlatives' };
const SOUNDS = { drumroll: 'Drumroll', roar: 'Crowd roar', applause: 'Applause', siren: 'Siren', ring: 'Phone ring', scratch: 'Record scratch', airhorn: 'Airhorn', gavel: 'Gavel', sting: 'News sting', fanfare: 'Fanfare' };
// The Mac reads the room once a second, so presses closer together than that could be lost.
const GAP_MS = 1200;

let db, uid, code, view = null, watching = false;
const room = path => db.ref(`shows/${code}/${path}`);
const now = () => firebase.database.ServerValue.TIMESTAMP;

$('join').addEventListener('submit', async event => {
  event.preventDefault();
  const wanted = $('room').value.trim().toUpperCase();
  $('note').textContent = '';
  try {
    ({ db, uid } = await connect());
    if (wanted.length !== 4 || !(await db.ref(`shows/${wanted}/host`).get()).exists()) throw new Error("I can't find that show. Check the code.");
    if (code) room('remote/status/' + uid).off();
    code = wanted;
    const status = (await room('remote/status/' + uid).get()).val();
    if (status !== 'allowed') {
      const pin = String(1000 + (crypto.getRandomValues(new Uint16Array(1))[0] % 9000));
      await room('remote/requests/' + uid).set({ code: pin, ts: now() });
      $('pin').textContent = pin;
      $('ask').hidden = false;
    }
    $('join').hidden = true;
    // A "denied" left from before is replaced once the host answers this request.
    let first = status === 'denied';
    room('remote/status/' + uid).on('value', snapshot => {
      if (first) { first = false; return; }
      answered(snapshot.val());
    });
  } catch (error) {
    $('note').textContent = /permission/i.test(error.message) ? "Couldn't ask. Is the fan room open?" : error.message;
  }
});

function answered(status) {
  if (status === 'allowed') {
    $('ask').hidden = true;
    $('controls').hidden = false;
    $('note').textContent = '';
    if (watching) return;
    watching = true;
    room('remote/view').on('value', snapshot => { view = snapshot.val(); render(); }, () => { watching = false; });
    navigator.wakeLock?.request('screen').catch(() => {});
  } else if (status === 'denied') {
    room('remote/view').off();
    watching = false;
    $('controls').hidden = $('ask').hidden = true;
    $('join').hidden = false;
    $('note').textContent = 'The Mac turned this remote away.';
  }
}

function render() {
  const running = !!view?.running;
  $('name').textContent = view?.title || 'BeatsWall Concert';
  $('part').textContent = running ? view.part : 'Ready when you are';
  $('script').textContent = running ? view.script || '' : '';
  $('next').textContent = running && view.next ? 'Next: ' + view.next : '';
  $('start').hidden = running;
  $('live').hidden = !running;
  $('blackout').textContent = view?.blackout ? 'Lights up' : 'Blackout';
  $('step').hidden = !view?.step;
  $('step').textContent = view?.step || '';
  $('bitCard').hidden = !view?.bit;
  $('bitName').textContent = view?.bit || '';
}

for (const [list, cmd, id] of [[BITS, 'bit', 'bits'], [SOUNDS, 'sound', 'sounds']]) {
  for (const [key, label] of Object.entries(list)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn ghost cmd';
    button.textContent = label;
    button.dataset.cmd = cmd;
    button.dataset.arg = key;
    $(id).append(button);
  }
}

$('controls').addEventListener('click', async event => {
  const button = event.target.closest('[data-cmd]');
  if (!button || document.body.classList.contains('waiting')) return;
  document.body.classList.add('waiting');
  setTimeout(() => document.body.classList.remove('waiting'), GAP_MS);
  try {
    await room('remote/command').set({ cmd: button.dataset.cmd, arg: button.dataset.arg || '', ts: now() });
    navigator.vibrate?.(30);
    $('note').textContent = '';
  } catch { $('note').textContent = "That didn't send."; }
});

$('room').value = (new URLSearchParams(location.search).get('room') || '').toUpperCase().slice(0, 4);
$('room').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); });
