import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawFrame } from '../src/draw.mjs';

// A canvas that draws nothing and refuses broken numbers.
function canvas() {
  const texts = [];
  const ctx = new Proxy({}, {
    get: (_, name) => (...args) => {
      for (const v of args) if (typeof v === 'number') assert.ok(Number.isFinite(v), `${String(name)}(${args})`);
      if (name === 'fillText') texts.push(args[0]);
    },
    set: () => true,
  });
  return { ctx, texts };
}

const string = { id: 1, a: { x: 300, y: 200 }, b: { x: 800, y: 260 }, held: { a: true, b: false }, note: 60 };
const hand = { points: Array.from({ length: 21 }, (_, i) => ({ x: 400 + i, y: 300 + i })), pinched: true, grip: { x: 400, y: 300 } };
const frame = { width: 1280, height: 720, video: {}, strings: [string], hands: [hand], now: 1000, showHands: true, still: false };
const played = (time) => new Map([[1, { time, strength: 1, along: 0.4 }]]);

test('a string is drawn before, while and long after it is played', () => {
  for (const hits of [new Map(), played(1010), played(1000), played(900), played(-60000)]) {
    for (const still of [false, true]) {
      const { ctx, texts } = canvas();
      drawFrame(ctx, { ...frame, hits, still });
      assert.deepEqual(texts, ['C4']);
    }
  }
});

test('a string with no length does not break the drawing', () => {
  const { ctx } = canvas();
  drawFrame(ctx, { ...frame, strings: [{ ...string, b: string.a }], hits: played(990), video: null });
});
