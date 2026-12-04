// The souvenir ticket a fan takes home, drawn on a canvas so it can be saved as a picture.

const list = value => Object.values(value || {});

function fit(ctx, text, width) {
  if (ctx.measureText(text).width <= width) return text;
  while (text.length > 1 && ctx.measureText(text + '…').width > width) text = text.slice(0, -1);
  return text + '…';
}

export function drawTicket(souvenir, code) {
  const honors = list(souvenir.honors).slice(0, 8), setlist = list(souvenir.setlist).slice(0, 16);
  const width = 900, inner = width - 140;
  const height = 520 + honors.length * 48 + setlist.length * 40 + (souvenir.score ? 70 : 0);
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  const back = ctx.createLinearGradient(0, 0, width, height);
  back.addColorStop(0, '#2a0a4a'); back.addColorStop(1, '#070816');
  ctx.fillStyle = back; ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 4; ctx.setLineDash([14, 10]); ctx.strokeRect(30, 30, width - 60, height - 60); ctx.setLineDash([]);
  ctx.textAlign = 'center';
  let y = 110;
  const line = (text, size, color, weight = 700, gap = size * 1.5) => {
    ctx.font = `${weight} ${size}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillStyle = color;
    ctx.fillText(fit(ctx, text, inner), width / 2, y);
    y += gap;
  };
  line('ADMIT ONE · I WAS THERE', 26, '#ffd23f', 800, 70);
  line(souvenir.show || 'BeatsWall Concert', 54, '#fff0f7', 900, 62);
  line(`${new Date().toLocaleDateString()} · room ${code}`, 24, '#b9b2d6', 500, 90);
  line(souvenir.name, 66, '#ff2e97', 900, 80);
  if (souvenir.score) line(`${souvenir.score} points${souvenir.rank ? ` · #${souvenir.rank} in the room` : ''}`, 30, '#2fd8ff', 800, 70);
  for (const honor of honors) line(honor, 30, '#ffd23f', 700, 48);
  if (setlist.length) {
    y += 30;
    line('THE SETLIST', 24, '#b9b2d6', 800, 48);
    for (const song of setlist) line(song, 26, '#fff0f7', 500, 40);
  }
  y = height - 62;
  line('Smell like the champ.', 20, '#b9b2d6', 500);
  return canvas;
}
