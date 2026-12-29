# Air Strings

Pull strings out of thin air in front of a webcam, and play them.

![Four strings hanging between two hands, two of them ringing](docs/air-strings.png)

```bash
git clone https://github.com/GiuseppeSavoia/air-strings
cd air-strings
./play
```

`./play` serves the page to your computer only and opens it. It needs Python 3 and a recent browser, and there is nothing to
install. It was tested in Chrome on macOS.

## How to play

| | |
|---|---|
| **Pull** | Pinch thumb and index with both hands, then move them apart. |
| **Let go** | Open your fingers and the string stays there. The shorter it is, the higher it sounds. |
| **Play** | Flick a finger across it. The faster, the louder. |
| **Retune** | Pinch one end and move it, even while the other hand plays. |
| **Remove** | Bring the two ends together and let go, or press `C` to clear everything. |

Good light helps more than anything else: a quick hand in the dark is a blur, and a blur has no fingers.

## How it works

- **Hands.** [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) finds 21 points on each hand,
  in every frame. A pinch is a gap between thumb and index smaller than a quarter of the palm, so it does not depend on how far
  you sit.
- **Plucking.** At 30 frames a second a flicking finger moves about 100 pixels between frames and jumps right over the string.
  So the test is not "is the finger close?" but "did it change side, and at what point along the string?". When it
  crosses several strings in one frame, they sound in the order it met them.
- **Pitch.** As in a real string, frequency is inversely proportional to length: half the string, one octave up. The result snaps
  to the nearest note of the scale you choose.
- **Sound.** Karplus-Strong, written from scratch: a burst of noise goes round a loop as long as one period and loses a little of
  its high end at every lap. A plain loop can only last a whole number of samples, which puts high notes out of tune, so
  a small filter adds the missing fraction. A test checks notes from E2 to G6 and allows an error of 3 cents.

The thresholds that decide how it feels are together at the top of [`src/strings.mjs`](src/strings.mjs).

## Privacy

The video never leaves your computer. MediaPipe and its model are in this repository, so nothing is downloaded from elsewhere.

By default MediaPipe also [sends usage metrics to Google](https://www.npmjs.com/package/@mediapipe/tasks-vision). Here it
cannot: the page's security policy forbids any connection to other sites. You will see the blocked attempt in the browser
console after about a minute.

## Tests

```bash
node --test
```

They cover the gestures, with made-up hands, the tuning and the drawing. They need Node 22 and no packages.

## Credits

The idea comes from [a reel by Yurii Kulyzhskyi](https://www.facebook.com/reel/4204601033010176). This is an independent version:
none of the code is his.

The code is under the [MIT license](LICENSE). MediaPipe, in [`vendor/mediapipe`](vendor/mediapipe), is by Google and under the
Apache 2.0 license.
