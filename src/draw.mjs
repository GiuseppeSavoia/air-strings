// Paints one frame: camera, hands, strings. Coordinates are those of the picture, already mirrored.

import { noteName } from './music.mjs';

const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11],
  [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]];
const BRASS = '232, 184, 106';
const IVORY = '244, 240, 232';
const RING = 900;

export function drawFrame(ctx, { width, height, video, strings, hands, hits, now, showHands, still }) {
  if (video) {
    ctx.save();
    ctx.scale(-1, 1);
    ctx.drawImage(video, -width, 0, width, height);
    ctx.restore();
    ctx.fillStyle = 'rgba(8, 9, 11, 0.38)';
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.fillStyle = '#0c0d10';
    ctx.fillRect(0, 0, width, height);
  }
  if (showHands) for (const hand of hands) drawHand(ctx, hand);
  for (const s of strings) drawString(ctx, s, hits.get(s.id), now, still);
}

function drawHand(ctx, { points, pinched, grip }) {
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = `rgba(${IVORY}, 0.4)`;
  ctx.beginPath();
  for (const [from, to] of BONES) {
    ctx.moveTo(points[from].x, points[from].y);
    ctx.lineTo(points[to].x, points[to].y);
  }
  ctx.stroke();
  ctx.fillStyle = `rgba(${IVORY}, 0.85)`;
  ctx.beginPath();
  for (const { x, y } of points) {
    ctx.moveTo(x + 2.4, y);
    ctx.arc(x, y, 2.4, 0, 2 * Math.PI);
  }
  ctx.fill();
  if (pinched) {
    ctx.strokeStyle = `rgb(${BRASS})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(grip.x, grip.y, 13, 0, 2 * Math.PI);
    ctx.stroke();
  }
}

function drawString(ctx, s, hit, now, still) {
  const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, length = Math.hypot(dx, dy) || 1;
  const nx = dy / length, ny = -dx / length;
  const age = hit ? now - hit.time : -1;                 // negative: not played, or not yet
  const energy = age >= 0 ? hit.strength * Math.exp(-age / RING) : 0;
  const swing = still ? 0 : energy * Math.min(26, length * 0.07);

  const trace = (offset) => {
    ctx.beginPath();
    ctx.moveTo(s.a.x, s.a.y);
    for (let i = 1; i <= 32; i++) {
      const u = i / 32, away = offset(u);
      ctx.lineTo(s.a.x + dx * u + nx * away, s.a.y + dy * u + ny * away);
    }
    ctx.stroke();
  };
  // Each harmonic is as strong as plucking the string at that point makes it.
  const shape = (u, phase) => [1, 2, 3].reduce((sum, n) =>
    sum + Math.sin(n * Math.PI * hit.along) / n * Math.sin(n * Math.PI * u) * Math.cos(n * phase), 0);

  const bend = swing > 0.4 ? (u) => swing * shape(u, age * 0.09) : () => 0;

  ctx.lineCap = 'round';
  if (energy > 0.01) {
    ctx.lineWidth = 9;
    ctx.strokeStyle = `rgba(${BRASS}, ${0.3 * energy})`;
    trace(bend);
  }
  if (swing > 0.4) {
    // The eye sees a plucked string in many places at once.
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = `rgba(${BRASS}, 0.45)`;
    for (let i = 0; i < 6; i++) trace((u) => swing * shape(u, age * 0.09 + i * Math.PI / 6));
  }
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = energy > 0.05 ? `rgb(${BRASS})` : `rgba(${IVORY}, 0.92)`;
  trace(bend);

  ctx.fillStyle = `rgb(${IVORY})`;
  for (const end of ['a', 'b']) {
    ctx.beginPath();
    ctx.arc(s[end].x, s[end].y, s.held[end] ? 5.5 : 4, 0, 2 * Math.PI);
    ctx.fill();
  }

  const up = ny < 0 ? 1 : -1;
  ctx.font = '600 19px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(8, 9, 11, 0.7)';
  const x = (s.a.x + s.b.x) / 2 + nx * up * 24, y = (s.a.y + s.b.y) / 2 + ny * up * 24;
  ctx.strokeText(noteName(s.note), x, y);
  ctx.fillText(noteName(s.note), x, y);
}
