// The instrument: hand landmarks and a timestamp go in, events come out.
// Nothing here touches the browser. Points are in pixels of a picture `width` wide,
// already mirrored; times are in milliseconds.

import { noteFor } from './music.mjs';

// Everything worth tuning by hand. Distances are fractions of the picture's width,
// speeds are widths per second, gaps are fractions of the palm.
export const FEEL = {
  pinchOn: 0.25,       // thumb and index this close: pinched
  pinchOff: 0.42,      // this far apart: open again
  pinchReach: 0.95,    // index tip at least this far from the wrist, or it is a fist
  pinchCalm: 0.8,      // a hand faster than this cannot start a pinch
  looseFrames: 2,      // open frames in a row before a string is let go
  bothFor: 120,        // ms both hands must stay pinched to pull a new string
  grab: 0.045,         // a pinch this close to an end picks it up
  shortest: 0.035,     // a string let go shorter than this disappears
  pluckSlow: 0.3,      // a finger slower than this does not pluck
  pluckFast: 9,        // faster than this is a tracking error, not a finger
  pluckAgain: 90,      // ms before the same hand can pluck the same string again
  afterRelease: 260,   // ms before a hand can pluck the string it has just let go
  bridge: 120,         // ms a hand can vanish and still be followed across the gap
  lost: 260,           // ms after which a missing hand is gone
  wristFast: 2.5,      // a wrist faster than this is another hand…
  wristSlack: 0.08,    // …give or take this much
  most: 8,             // strings at once; the oldest goes first
};

const WRIST = 0, THUMB = 4, INDEX = 8, KNUCKLE = 9;
const TIPS = [4, 8, 12, 16, 20];

const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
const mix = (p, q, k) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });

// Seen edge-on a palm looks narrow and seen from the fingertips it looks short: take the longer side.
const palmOf = (hand) => Math.max(dist(hand[WRIST], hand[KNUCKLE]), 1.2 * dist(hand[5], hand[17]), 1);

// Where a point sits on the line a→b: `along` is 0 at a and 1 at b, `side` is its signed distance.
function place(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy) || 1;
  return {
    along: ((p.x - a.x) * dx + (p.y - a.y) * dy) / (length * length),
    side: ((p.x - a.x) * dy - (p.y - a.y) * dx) / length,
  };
}

// Did the finger cross the string between two frames? At 30 frames a second a quick finger
// jumps right over it, so what counts is changing side, not being close.
export function crossing(before, after, wasA, wasB, a, b) {
  const p = place(before, wasA, wasB), q = place(after, a, b);
  if (p.side === 0 || (p.side > 0) === (q.side > 0)) return null;
  const when = p.side / (p.side - q.side);
  const along = p.along + (q.along - p.along) * when;
  return along > 0.02 && along < 0.98 ? { when, along } : null;
}

export class Strings {
  constructor(width, scale, feel = FEEL) {
    this.width = width;
    this.scale = scale;
    this.feel = feel;
    this.strings = [];
    this.hands = [];
    this.nextId = 1;
    this.time = -Infinity;
  }

  update(seen, time) {
    if (time <= this.time) return [];
    this.time = time;
    const events = [];
    this.#follow(this.#distinct(seen), time, events);
    for (const s of this.strings) { s.wasA = s.a; s.wasB = s.b; }
    for (const hand of this.hands) if (hand.seen === time) this.#pinch(hand, time, events);
    this.#pull(time, events);
    this.#stretch(events);
    this.#pluck(time, events);
    return events;
  }

  setScale(scale) {
    this.scale = scale;
    for (const s of this.strings) s.note = this.#note(s);
  }

  remove(id) {
    this.strings = this.strings.filter((s) => s.id !== id);
    // A hand still closed must open before it can pull another string.
    for (const hand of this.hands) if (hand.holds?.id === id) { hand.holds = null; hand.spent = true; }
  }

  clear() {
    for (const s of [...this.strings]) this.remove(s.id);
    for (const hand of this.hands) hand.spent = true;
  }

  length(s) { return dist(s.a, s.b); }

  #note(s, previous = s.note) { return noteFor(this.length(s), this.width, this.scale, previous); }

  // The tracker sometimes reports one hand twice.
  #distinct(seen) {
    return seen.filter((hand, i) => !seen.slice(0, i).some((other) =>
      dist(hand[WRIST], other[WRIST]) < 0.35 * palmOf(other)
      && dist(hand[KNUCKLE], other[KNUCKLE]) < 0.35 * palmOf(other)));
  }

  // The tracker does not say which hand is which from one frame to the next: the nearest one is.
  #follow(seen, time, events) {
    const pairs = [];
    for (const hand of this.hands) {
      const reach = this.feel.wristSlack + this.feel.wristFast * (time - hand.seen) / 1000;
      seen.forEach((points, i) => {
        const d = dist(hand.points[WRIST], points[WRIST]);
        if (d < reach * this.width) pairs.push({ hand, i, d });
      });
    }
    pairs.sort((p, q) => p.d - q.d);
    const taken = new Set(), found = new Set();
    for (const { hand, i } of pairs) {
      if (taken.has(i) || found.has(hand)) continue;
      taken.add(i);
      found.add(hand);
      const gone = time - hand.seen;
      hand.before = gone <= this.feel.bridge ? hand.points : null;
      hand.elapsed = gone;
      hand.points = seen[i];
      hand.seen = time;
    }
    for (const hand of this.hands) {
      if (time - hand.seen > this.feel.lost && hand.holds) this.#release(hand, time, events);
    }
    this.hands = this.hands.filter((hand) => time - hand.seen <= this.feel.lost);
    seen.forEach((points, i) => {
      if (!taken.has(i)) {
        this.hands.push({
          points, before: null, elapsed: 0, seen: time,
          pinched: false, since: 0, loose: 0, gap: 1, grip: null, spent: false, holds: null, quiet: new Map(),
        });
      }
    });
  }

  #pinch(hand, time, events) {
    const { feel, width } = this, p = hand.points, palm = palmOf(p);
    const at = mix(p[THUMB], p[INDEX], 0.5);
    hand.gap = dist(p[THUMB], p[INDEX]) / palm;

    if (!hand.pinched) {
      if (hand.gap > feel.pinchOff) hand.spent = false;
      const speed = hand.before
        ? dist(at, mix(hand.before[THUMB], hand.before[INDEX], 0.5)) / hand.elapsed * 1000 : 0;
      if (hand.gap < feel.pinchOn && speed < feel.pinchCalm * width
          && dist(p[INDEX], p[WRIST]) > feel.pinchReach * palm) {
        hand.pinched = true;
        hand.since = time;
        hand.loose = 0;
        hand.grip = at;
        events.push({ type: 'pinch', gap: hand.gap });
        this.#grab(hand, events);
      }
      return;
    }

    if (hand.gap > feel.pinchOff) {
      // The end stays where it was last held, not where the opening fingers drag it.
      if (++hand.loose >= feel.looseFrames) {
        hand.pinched = false;
        hand.spent = false;
        if (hand.holds) this.#release(hand, time, events);
      }
      return;
    }
    hand.loose = 0;
    // Steady when the hand is still, immediate when it moves.
    const moved = dist(hand.grip, at) / width;
    hand.grip = mix(hand.grip, at, Math.min(1, 0.3 + moved * 40));
  }

  #grab(hand, events) {
    let best = null;
    for (const s of this.strings) {
      for (const end of ['a', 'b']) {
        const d = dist(s[end], hand.grip);
        if (s.held[end] || d > this.feel.grab * this.width) continue;
        if (!best || d < best.d) best = { s, end, d };
      }
    }
    if (!best) return;
    best.s.held[best.end] = true;
    hand.holds = { id: best.s.id, end: best.end };
    events.push({ type: 'grab', id: best.s.id, note: best.s.note });
  }

  #pull(time, events) {
    const ready = this.hands.filter((h) => h.pinched && !h.holds && !h.spent && !h.loose
      && h.seen === time && time - h.since >= this.feel.bothFor);
    if (ready.length < 2) return;
    const [one, two] = ready;
    const s = { id: this.nextId++, a: one.grip, b: two.grip, wasA: one.grip, wasB: two.grip,
      held: { a: true, b: true }, note: null };
    s.note = this.#note(s);
    one.holds = { id: s.id, end: 'a' };
    two.holds = { id: s.id, end: 'b' };
    this.strings.push(s);
    events.push({ type: 'pull', id: s.id, note: s.note });
    if (this.strings.length > this.feel.most) {
      const oldest = this.strings[0].id;
      this.remove(oldest);
      events.push({ type: 'remove', id: oldest });
    }
  }

  #release(hand, time, events) {
    const s = this.strings.find((x) => x.id === hand.holds.id);
    s.held[hand.holds.end] = false;
    hand.quiet.set(s.id, time + this.feel.afterRelease);
    hand.holds = null;
    if (s.held.a || s.held.b) return;
    const length = this.length(s);
    if (length < this.feel.shortest * this.width) {
      this.remove(s.id);
      events.push({ type: 'remove', id: s.id });
    } else {
      events.push({ type: 'set', id: s.id, note: s.note, length });
    }
  }

  #stretch(events) {
    for (const hand of this.hands) {
      if (!hand.holds) continue;
      this.strings.find((s) => s.id === hand.holds.id)[hand.holds.end] = hand.grip;
    }
    for (const s of this.strings) {
      if (!s.held.a && !s.held.b) continue;
      const note = this.#note(s);
      if (note === s.note) continue;
      s.note = note;
      events.push({ type: 'tune', id: s.id, note });
    }
  }

  #pluck(time, events) {
    const { feel, width } = this, plucks = [];
    for (const hand of this.hands) {
      if (hand.seen !== time || !hand.before || hand.holds) continue;
      for (const s of this.strings) {
        if (time < (hand.quiet.get(s.id) ?? 0)) continue;
        let first = null;
        for (const tip of TIPS) {
          const speed = dist(hand.before[tip], hand.points[tip]) / hand.elapsed * 1000;
          if (speed < feel.pluckSlow * width || speed > feel.pluckFast * width) continue;
          const hit = crossing(hand.before[tip], hand.points[tip], s.wasA, s.wasB, s.a, s.b);
          if (!hit) continue;
          // How long ago, within this frame, the finger went through.
          const ago = (1 - hit.when) * hand.elapsed;
          if (!first || ago > first.ago) first = { ago, speed, along: hit.along };
        }
        if (!first) continue;
        hand.quiet.set(s.id, time + feel.pluckAgain);
        plucks.push({ type: 'pluck', id: s.id, note: s.note, ...first });
      }
    }
    // Strings crossed in the same frame keep the order and the spacing of the finger.
    plucks.sort((p, q) => q.ago - p.ago);
    for (const { ago, ...pluck } of plucks) events.push({ ...pluck, delay: plucks[0].ago - ago });
  }
}
