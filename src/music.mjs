// From the length of a string to the note it plays.

export const SCALES = {
  'Minor pentatonic': [0, 3, 5, 7, 10],
  'Major pentatonic': [0, 2, 4, 7, 9],
  'Minor': [0, 2, 3, 5, 7, 8, 10],
  'Major': [0, 2, 4, 5, 7, 9, 11],
  'Chromatic': [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const LOWEST = 40;
const HIGHEST = 91;
// A string 45% as wide as the picture plays G3. Half of it plays an octave higher.
const G3_WIDTH = 0.45;
// How much closer, in semitones, another note must be before a string changes note.
const STICKY = 0.35;

export const hertz = (midi) => 440 * 2 ** ((midi - 69) / 12);
export const midiOf = (hz) => 69 + 12 * Math.log2(hz / 440);
export const noteName = (midi) => NAMES[midi % 12] + (Math.floor(midi / 12) - 1);

// As in a real string, frequency is inversely proportional to length.
export const pitchOf = (length, width) => hertz(55) * (G3_WIDTH * width) / Math.max(length, 1);

export function noteFor(length, width, scale, previous = null) {
  const exact = Math.min(HIGHEST, Math.max(LOWEST, midiOf(pitchOf(length, width))));
  const inScale = (midi) => scale.includes(midi % 12);
  let best = null;
  for (let midi = LOWEST; midi <= HIGHEST; midi++) {
    if (inScale(midi) && (best === null || Math.abs(midi - exact) < Math.abs(best - exact))) best = midi;
  }
  if (previous !== null && inScale(previous)
      && Math.abs(previous - exact) - Math.abs(best - exact) < STICKY) return previous;
  return best;
}
