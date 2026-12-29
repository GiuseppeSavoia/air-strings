import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hertz, midiOf, noteFor, noteName, pitchOf, SCALES } from '../src/music.mjs';
import { renderPluck } from '../src/sound.mjs';

const RATE = 48000;

// How strongly `hz` is present in the samples.
function strength(samples, hz) {
  let re = 0, im = 0;
  for (let i = 0; i < samples.length; i++) {
    const window = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / samples.length);
    re += window * samples[i] * Math.cos(2 * Math.PI * hz * i / RATE);
    im += window * samples[i] * Math.sin(2 * Math.PI * hz * i / RATE);
  }
  return Math.hypot(re, im);
}

test('every note is in tune within 3 cents', () => {
  for (const midi of [40, 48, 55, 60, 67, 72, 79, 84, 91]) {
    for (const bright of [0.25, 0.9]) {
      const samples = renderPluck(RATE, hertz(midi), bright, 1).subarray(2400, 38400);
      let best = 0, found = 0;
      for (let cents = -40; cents <= 40; cents++) {
        const s = strength(samples, hertz(midi + cents / 100));
        if (s > best) { best = s; found = cents; }
      }
      assert.ok(Math.abs(found) <= 3, `${noteName(midi)}, bright ${bright}: ${found} cents off`);
    }
  }
});

test('a pluck is loud at once, dies away and never clips', () => {
  for (const midi of [40, 67, 91]) {
    const samples = renderPluck(RATE, hertz(midi), 0.6);
    const level = (from, to) => Math.sqrt(samples.subarray(from * RATE, to * RATE).reduce((sum, v) => sum + v * v, 0) / ((to - from) * RATE));
    assert.ok(samples.every((v) => Math.abs(v) <= 0.9001));
    assert.ok(level(0, 0.1) > 0.05, `${noteName(midi)} is too quiet`);
    assert.ok(level(2, 2.5) < level(0, 0.1) / 4);
    assert.ok(Math.abs(samples.at(-1)) < 0.001, 'it must not end with a click');
  }
});

test('half the length is one octave higher', () => {
  assert.ok(Math.abs(midiOf(pitchOf(200, 1280)) - midiOf(pitchOf(400, 1280)) - 12) < 1e-9);
  assert.equal(noteName(noteFor(0.45 * 1280, 1280, SCALES.Chromatic)), 'G3');
});

test('only notes of the scale come out, whatever the length', () => {
  for (const scale of Object.values(SCALES)) {
    for (let length = 1; length < 1600; length += 7) assert.ok(scale.includes(noteFor(length, 1280, scale) % 12));
  }
});

test('a trembling hand does not make the note flutter', () => {
  const border = 1280 * 0.45 * 2 ** (-0.5 / 12);
  let note = noteFor(border, 1280, SCALES.Chromatic);
  const first = note;
  for (let i = 0; i < 50; i++) note = noteFor(border + (i % 2 ? 4 : -4), 1280, SCALES.Chromatic, note);
  assert.equal(note, first);
});
