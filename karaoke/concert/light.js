// The color and brightness a phone or spare screen shows for what the Mac says the show is doing.

export const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const blend = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
export const WARM = [255, 168, 90], GOLD = [255, 194, 31];
const RED = [255, 31, 48], BLUE = [32, 87, 255], PINK = [255, 79, 160], GREEN = [43, 227, 107];

/** The phone's color and brightness for the show's effect at `t` seconds. Matches the room roughly, not frame for frame. */
export function light(state, t, calm, side = 1) {
  const colors = Object.values(state.colors || {}).map(rgb);
  const palette = colors.length ? colors : [PINK];
  // The wave: one slow swell every second and a half, arriving later the further right you sit.
  const age = (Date.now() - state.wave) / 1000;
  if (age >= 0 && age < 12 && state.effect !== 'blackout') {
    const swell = Math.max(Math.sin((age / 1.5 - side / 4) * 2 * Math.PI), 0) ** 2;
    return [palette[Math.floor(age / 1.5) % palette.length], (calm ? 0.3 : 0.08) + (calm ? 0.4 : 0.92) * swell];
  }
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

