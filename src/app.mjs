import { FilesetResolver, HandLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';
import { drawFrame } from './draw.mjs';
import { noteName, SCALES } from './music.mjs';
import { Sound } from './sound.mjs';
import { Strings } from './strings.mjs';

const WIDTH = 1280;
const $ = (id) => document.getElementById(id);
const canvas = $('stage'), ctx = canvas.getContext('2d'), video = $('camera');
const still = matchMedia('(prefers-reduced-motion: reduce)');

const instrument = new Strings(WIDTH, SCALES[Object.keys(SCALES)[0]]);
const hits = new Map();
const lines = [];
let height = 720, sound = null, tracker = null, landmarker = null, showHands = true;
let lastTracked = 0, rate = 0, cost = 0;

async function start() {
  $('start').disabled = true;
  $('problem').textContent = '';
  try {
    sound ??= new Sound();                 // inside the click, or the browser keeps it silent
    sound.context.resume();
    sound.setVolume(Number($('volume').value));
    $('start').textContent = 'Waiting for the camera…';
    video.srcObject ??= await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 }, facingMode: 'user' },
    });
    await video.play();
    $('start').textContent = 'Loading the hand tracker…';
    landmarker = await prepare();
  } catch (error) {
    console.error(error);
    $('problem').textContent = explain(error);
    $('start').textContent = 'Try again';
    $('start').disabled = false;
    return;
  }
  height = Math.round(WIDTH * video.videoHeight / video.videoWidth);
  $('welcome').hidden = true;
  document.body.classList.add('playing');
  fit();
  nextFrame();
  requestAnimationFrame(paint);
}

// Loading starts with the page, so that the button does not have to wait for it.
function prepare() {
  tracker ??= loadTracker().catch((error) => { tracker = null; throw error; });
  return tracker;
}

async function loadTracker() {
  const files = await FilesetResolver.forVisionTasks('vendor/mediapipe');
  const create = (delegate) => HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: 'vendor/mediapipe/hand_landmarker.task', delegate },
    runningMode: 'VIDEO',
    numHands: 2,
    // A flicking hand is blurred: at the default 0.5 it gets lost, at 0.3 faces start to grow hands.
    minHandPresenceConfidence: 0.4,
    minTrackingConfidence: 0.4,
  });
  try {
    return await create('GPU');
  } catch (error) {
    console.warn('No GPU, using the processor', error);
    return create('CPU');
  }
}

function explain(error) {
  switch (error.name) {
    case 'NotAllowedError': return 'The camera is blocked. Allow it for this page in the browser, and for the browser in the system privacy settings.';
    case 'NotFoundError': return 'No camera found.';
    case 'NotReadableError': return 'The camera is in use by another app.';
    default: return navigator.mediaDevices
      ? `It did not start: ${error.message || error}`
      : 'The browser gives the camera only to https or localhost pages. Open this one with ./play';
  }
}

function nextFrame() {
  if (video.requestVideoFrameCallback) {
    video.requestVideoFrameCallback((now, frame) => { track(frame.captureTime ?? now); nextFrame(); });
  } else {
    let shown = -1;
    const poll = (now) => {
      if (video.currentTime !== shown) { shown = video.currentTime; track(now); }
      requestAnimationFrame(poll);
    };
    requestAnimationFrame(poll);
  }
}

function track(time) {
  if (time <= lastTracked) return;
  const began = performance.now();
  const { landmarks } = landmarker.detectForVideo(video, time);
  cost += 0.1 * (performance.now() - began - cost);
  if (lastTracked) rate += 0.1 * (1000 / (time - lastTracked) - rate);
  lastTracked = time;
  // The only place where the picture is mirrored.
  const hands = landmarks.map((hand) => hand.map(({ x, y }) => ({ x: (1 - x) * WIDTH, y: y * height })));
  for (const event of instrument.update(hands, time)) react(event);
}

function react(event) {
  const { type, id, note } = event;
  if (type === 'pull' || type === 'tune') {
    sound.prepare(note);
    sound.slide(id, note);
  } else if (type === 'pluck') {
    const s = instrument.strings.find((x) => x.id === id);
    const strength = Math.min(1, Math.max(0.1, (event.speed / WIDTH - 0.3) / 2.5));
    sound.pluck(id, note, strength, (s.a.x + s.b.x) / WIDTH * 0.7 - 0.7, event.delay);
    hits.set(id, { time: performance.now() + event.delay, strength: 0.35 + 0.65 * strength, along: event.along });
  } else if (type === 'remove') {
    forget(id);
  }
  log(event);
}

function forget(id) {
  sound?.stop(id);
  hits.delete(id);
}

const TELL = {
  pinch: (e) => ['fingers touch', `gap ${e.gap.toFixed(2)}`],
  pull: (e) => ['both hands pinch', `string ${e.id}`],
  grab: (e) => ['end picked up', `string ${e.id}`],
  set: (e) => [`let go, ${Math.round(e.length)} px`, `string ${e.id} is ${noteName(e.note)}`],
  pluck: (e) => [`flick ${Math.round(e.speed)} px/s`, `play ${noteName(e.note)}`],
  remove: (e) => ['string closed', `string ${e.id} gone`],
};

function log(event) {
  if (!TELL[event.type]) return;
  lines.push(TELL[event.type](event));
  if (lines.length > 8) lines.shift();
  $('log').replaceChildren(...lines.map(([cause, effect]) => {
    const row = document.createElement('li');
    for (const text of [cause, effect]) row.append(Object.assign(document.createElement('span'), { textContent: text }));
    return row;
  }));
}

function paint(now) {
  const scale = canvas.width / WIDTH;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  drawFrame(ctx, { width: WIDTH, height, video, strings: instrument.strings, hands: instrument.hands, hits, now, showHands, still: still.matches });
  $('status').textContent = `${Math.round(rate)} fps · ${Math.round(cost)} ms`;
  requestAnimationFrame(paint);
}

function fit() {
  const box = canvas.parentElement.getBoundingClientRect();
  const shown = Math.min(box.width, box.height * WIDTH / height);
  canvas.width = Math.round(Math.min(shown * devicePixelRatio, WIDTH * 2));
  canvas.height = Math.round(canvas.width * height / WIDTH);
}

function clear() {
  for (const s of instrument.strings) forget(s.id);
  instrument.clear();
}

function toggle(button, on) {
  button.setAttribute('aria-pressed', on);
  return on;
}

for (const name of Object.keys(SCALES)) $('scale').add(new Option(name));
$('start').addEventListener('click', start);
$('scale').addEventListener('change', () => {
  instrument.setScale(SCALES[$('scale').value]);
  for (const s of instrument.strings) { sound?.prepare(s.note); sound?.slide(s.id, s.note); }
});
$('volume').addEventListener('input', () => sound?.setVolume(Number($('volume').value)));
$('hands').addEventListener('click', () => { showHands = toggle($('hands'), !showHands); });
$('details').addEventListener('click', () => { $('log').hidden = !toggle($('details'), $('log').hidden); });
$('clear').addEventListener('click', clear);
addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.target.matches('select, input')) return;
  if (event.key.toLowerCase() === 'c') clear();
});
addEventListener('resize', fit);
prepare().catch(() => {});                 // if it fails, the button tries again and says why
