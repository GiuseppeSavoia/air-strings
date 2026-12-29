import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SCALES } from '../src/music.mjs';
import { crossing, Strings } from '../src/strings.mjs';

const FRAME = 1000 / 30;

// A made-up upright hand, palm 100 px long, whose thumb and index meet around (x, y).
function hand(x, y, gap = 1) {
  const points = Array.from({ length: 21 }, (_, i) => ({ x: x + 40 + (i % 4) * 12, y: y + 60 - (i % 4) * 10 }));
  points[0] = { x: x + 40, y: y + 150 };
  points[5] = { x: x + 10, y: y + 55 };
  points[9] = { x: x + 40, y: y + 50 };
  points[17] = { x: x + 80, y: y + 60 };
  points[4] = { x: x - gap * 50, y };
  points[8] = { x: x + gap * 50, y };
  for (const [tip, dx] of [[12, 60], [16, 75], [20, 90]]) points[tip] = { x: x + dx, y: y - 10 };
  return points;
}
const pinched = (x, y) => hand(x, y, 0.1);
const open = (x, y) => hand(x, y, 0.9);

function player() {
  const strings = new Strings(1280, SCALES.Chromatic);
  const log = [];
  let time = 0;
  const show = (hands, frames = 1) => {
    for (let i = 0; i < frames; i++) log.push(...strings.update(hands, time += FRAME));
  };
  return { strings, log, show, of: (type) => log.filter((e) => e.type === type) };
}

// One string from (300, y) to (800, y), hands gone.
function withString(y = 300) {
  const p = player();
  p.show([pinched(500, y), pinched(600, y)], 4);
  for (let i = 1; i <= 10; i++) p.show([pinched(500 - 20 * i, y), pinched(600 + 20 * i, y)]);
  p.show([pinched(300, y), pinched(800, y)], 10);
  p.show([open(300, y), open(800, y)], 3);
  p.show([], 20);
  return p;
}

test('two pinches pull a string, opening the fingers leaves it there', () => {
  const { strings, of } = withString();
  assert.equal(of('pull').length, 1);
  assert.equal(of('set').length, 1);
  assert.equal(strings.strings.length, 1);
  const [s] = strings.strings;
  const [left, right] = [s.a, s.b].sort((p, q) => p.x - q.x);
  assert.ok(Math.abs(left.x - 300) < 3 && Math.abs(right.x - 800) < 3, 'opening the fingers must not move the ends');
  assert.equal(of('pluck').length, 0, 'letting go must not play');
});

test('one pinch pulls nothing', () => {
  const { strings, show } = player();
  show([pinched(400, 300), open(800, 300)], 20);
  assert.equal(strings.strings.length, 0);
});

test('a flick that jumps right over the string plays it once, and faster is louder', () => {
  for (const jump of [60, 160]) {
    const { show, of } = withString();
    show([open(550, 300 - jump / 2)], 3);
    show([open(550, 300 + jump / 2)], 3);
    assert.equal(of('pluck').length, 1);
    assert.ok(Math.abs(of('pluck')[0].speed - jump * 30) < 1);
  }
});

test('a finger resting or trembling on the string is silent', () => {
  const { show, of } = withString();
  for (let i = 0; i < 30; i++) show([open(550, 300 + (i % 2 ? 3 : -3))]);
  assert.equal(of('pluck').length, 0);
});

test('a flick beyond the end of the string is silent', () => {
  const { show, of } = withString();
  show([open(1000, 250)], 3);
  show([open(1000, 350)], 3);
  assert.equal(of('pluck').length, 0);
});

test('back and forth plays every time', () => {
  const { show, of } = withString();
  for (let i = 0; i < 6; i++) show([open(550, i % 2 ? 370 : 230)], 4);
  assert.equal(of('pluck').length, 5);
});

test('hands reported in another order are still the same hands', () => {
  const { show, of } = withString();
  const above = open(400, 180), below = open(700, 420);
  for (let i = 0; i < 20; i++) show(i % 2 ? [above, below] : [below, above]);
  assert.equal(of('pluck').length, 0);
});

test('a hand that leaves above the string and comes back below does not play it', () => {
  const { show, of } = withString();
  show([open(550, 200)], 3);
  show([], 6);
  show([open(550, 400)], 3);
  assert.equal(of('pluck').length, 0);
});

test('a hand lost for a couple of frames in mid flick still plays', () => {
  const { show, of } = withString();
  show([open(550, 200)], 3);
  show([], 2);
  show([open(550, 400)], 3);
  assert.equal(of('pluck').length, 1);
});

test('a hand lost while it holds an end lets it go', () => {
  const { strings, show, of } = player();
  show([pinched(400, 300), pinched(800, 300)], 6);
  show([], 12);
  assert.equal(of('set').length, 1);
  assert.deepEqual(strings.strings[0].held, { a: false, b: false });
});

test('one end held, the other hand plays, and moving the end changes the note', () => {
  const { strings, show, of } = player();
  show([pinched(400, 300), pinched(800, 300)], 6);
  show([open(400, 300), pinched(800, 300)], 12);
  const before = strings.strings[0].note;
  show([open(500, 200), pinched(800, 300)], 2);
  show([open(500, 400), pinched(800, 300)], 6);
  assert.equal(of('pluck').length, 1);
  for (let x = 800; x >= 600; x -= 20) show([open(500, 420), pinched(x, 300)]);
  show([open(500, 420), pinched(600, 300)], 6);
  assert.equal(strings.strings[0].note, before + 12, 'half the length, one octave up');
  assert.equal(of('pluck').length, 1, 'the hand that holds the string must not play it');
});

test('a free end can be picked up again, and a closed string disappears', () => {
  const { strings, show, of } = withString();
  show([pinched(800, 300)], 3);
  assert.equal(of('grab').length, 1);
  for (let x = 800; x >= 310; x -= 35) show([pinched(x, 300)]);
  show([pinched(305, 300)], 8);
  show([open(305, 300)], 3);
  assert.equal(of('remove').length, 1);
  assert.equal(strings.strings.length, 0);
});

test('a fist is not a pinch', () => {
  const { strings, show } = player();
  const fist = (x) => {
    const points = pinched(x, 300);
    for (const tip of [4, 8]) points[tip] = { x: x + 40, y: 380 };
    return points;
  };
  show([fist(300), fist(800)], 20);
  assert.equal(strings.strings.length, 0);
});

test('the same hand seen twice does not pull a string', () => {
  const { strings, show } = player();
  show([pinched(400, 300), pinched(408, 304)], 20);
  assert.equal(strings.strings.length, 0);
});

test('after clearing, closed hands must open before they pull again', () => {
  const { strings, show } = player();
  show([pinched(400, 300), pinched(800, 300)], 6);
  strings.clear();
  show([pinched(400, 300), pinched(800, 300)], 20);
  assert.equal(strings.strings.length, 0);
  show([open(400, 300), open(800, 300)], 4);
  show([pinched(400, 300), pinched(800, 300)], 6);
  assert.equal(strings.strings.length, 1);
});

test('a strum plays the strings in the order the finger meets them', () => {
  const p = withString(300);
  p.show([pinched(300, 380), pinched(800, 380)], 6);
  p.show([open(300, 380), open(800, 380)], 3);
  p.show([], 20);
  p.show([open(550, 280)], 3);
  p.show([open(550, 420)], 2);
  const plucks = p.of('pluck');
  assert.deepEqual(plucks.map((e) => e.id), [1, 2]);
  assert.equal(plucks[0].delay, 0);
  assert.ok(Math.abs(plucks[1].delay - FRAME * 80 / 140) < 0.5);
});

test('a string that sweeps over a finger counts as crossed', () => {
  const at = (y) => [{ x: 0, y }, { x: 100, y }];
  assert.ok(crossing({ x: 50, y: 50 }, { x: 50, y: 50 }, ...at(40), ...at(60)));
  assert.equal(crossing({ x: 50, y: 50 }, { x: 50, y: 70 }, ...at(40), ...at(60)), null);
});
