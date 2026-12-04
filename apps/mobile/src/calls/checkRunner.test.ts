/**
 * CHECK-RUN-1..4 (stage 29c, D167): when Live's nudity check fires: 2 of the last 3 looks past
 * the line, one look a second and never two at once, quiet for 16 s after, the best stills (at
 * most 3) with it, nothing without a still, and nothing once stopped.
 * CHECK-RUN-6 and CHECK-SKIN-1 (D172): a look counts only with enough skin in the frame.
 * CHECK-RUN-7 (D184, D185): the last three looks judged together: Marqo's average past its line
 * with nsfwjs agreeing once, or Marqo sure twice.
 * CHECK-RUN-8 (D184, D185): the owner's own tests, replayed as numbers (the check lab and a real
 * call on the phone): it fires on the undressed looks within seconds and never on the dressed ones.
 */
import {
  AGREE,
  CheckRunner,
  CONFIRM_THRESHOLD,
  COOLDOWN_MS,
  type Fired,
  fires,
  isSkin,
  keeps,
  MIN_SKIN,
  needsConfirm,
  type Sample,
  SAMPLE_MS,
  skinShare,
  SURE,
} from "@/calls/checkRunner";
import type { StreamLike } from "@/calls/peer";

declare const __dirname: string;
const { readFileSync } = require("fs") as { readFileSync: (path: string, encoding: "utf8") => string };

const stream: StreamLike = { getTracks: () => [] };

function still(name: string): Blob {
  return new Blob([name], { type: "image/jpeg" });
}

/** A model answering each look with the next sample; `null` for no picture yet. */
function runner(samples: (Sample | null | Error)[]) {
  const fired: Fired[] = [];
  const look = jest.fn(async () => {
    const next = samples.shift();
    if (next instanceof Error) throw next;
    return next ?? { score: 0.01, skin: 0.3, confirm: null, still: null };
  });
  const run = new CheckRunner({ ready: async () => undefined, look }, (f) => fired.push(f), () => Date.now());
  return { run, look, fired };
}

/** A look past the line: Marqo's `confirm`, with nsfwjs agreeing. */
const over = (confirm: number, name = `s${confirm}`): Sample => ({ score: 0.6, skin: 0.35, confirm, still: still(name) });
const under = (confirm = 0.3): Sample => ({ score: 0.6, skin: 0.35, confirm, still: null });

beforeEach(() => jest.useFakeTimers({ now: Date.parse("2026-11-30T09:00:00Z") }));
afterEach(() => jest.useRealTimers());

test("CHECK-RUN-1: 2 of the last 3 past the line fire, with their stills, best first", async () => {
  const a = over(0.9, "a");
  const b = over(0.97, "b");
  const { run, look, fired } = runner([under(), a, under(0.74), b]);
  run.start(stream);
  await jest.advanceTimersByTimeAsync(0);
  await jest.advanceTimersByTimeAsync(2 * SAMPLE_MS);
  expect(fired).toEqual([]); // one of three; 0.74 isn't past the line
  await jest.advanceTimersByTimeAsync(SAMPLE_MS);
  expect(look).toHaveBeenCalledTimes(4);
  expect(fired).toHaveLength(1);
  expect(fired[0]?.score).toBe(0.97);
  expect(fired[0]?.stills).toHaveLength(2);
  expect(fired[0]?.stills[0]).toBe(b.still); // the same Blobs, best first (toEqual can't tell Blobs apart)
  expect(fired[0]?.stills[1]).toBe(a.still);
});

test("CHECK-RUN-2: quiet for 16 s after firing, then it can fire again", async () => {
  const { run, fired } = runner(Array.from({ length: 30 }, (_, i) => over(0.96 + (i % 2) / 100)));
  run.start(stream);
  await jest.advanceTimersByTimeAsync(0);
  await jest.advanceTimersByTimeAsync(SAMPLE_MS);
  expect(fired).toHaveLength(1);
  await jest.advanceTimersByTimeAsync(COOLDOWN_MS - 2 * SAMPLE_MS);
  expect(fired).toHaveLength(1);
  await jest.advanceTimersByTimeAsync(3 * SAMPLE_MS);
  expect(fired).toHaveLength(2);
  expect(fired[1]?.stills.length).toBeLessThanOrEqual(3);
});

test("CHECK-RUN-3: no still, no picture or a failed look: no firing, and the looks go on", async () => {
  const noStill: Sample = { score: 0.95, skin: 0.35, confirm: 0.93, still: null };
  const { run, look, fired } = runner([noStill, noStill, noStill, null, new Error("lost context"), over(0.9), over(0.9), over(0.9)]);
  run.start(stream);
  await jest.advanceTimersByTimeAsync(0);
  await jest.advanceTimersByTimeAsync(4 * SAMPLE_MS);
  expect(fired).toEqual([]); // a window past the line, but no frame to send; then a look without Marqo
  await jest.advanceTimersByTimeAsync(3 * SAMPLE_MS);
  expect(look).toHaveBeenCalledTimes(8);
  expect(fired).toHaveLength(1);
});

test("CHECK-RUN-5: stopping lets the model go of the call's video, once", async () => {
  const release = jest.fn();
  const run = new CheckRunner({ ready: async () => undefined, look: async () => under(), release }, () => undefined);
  run.stop(); // not looking: nothing to let go
  expect(release).not.toHaveBeenCalled();
  run.start(stream);
  await jest.advanceTimersByTimeAsync(0);
  run.stop();
  run.stop();
  expect(release).toHaveBeenCalledTimes(1);
});

test("CHECK-RUN-4: one look at a time; stopping ends it; a new stream starts afresh", async () => {
  let resolve: (s: Sample) => void = () => undefined;
  const look = jest.fn(() => new Promise<Sample>((r) => (resolve = r)));
  const fired: Fired[] = [];
  const run = new CheckRunner({ ready: async () => undefined, look }, (f) => fired.push(f));
  run.start(stream);
  await jest.advanceTimersByTimeAsync(5 * SAMPLE_MS);
  expect(look).toHaveBeenCalledTimes(1); // a slow look holds the next one back
  resolve(over(0.95));
  await jest.advanceTimersByTimeAsync(SAMPLE_MS);
  expect(look).toHaveBeenCalledTimes(2);
  run.start({ getTracks: () => [] }); // their video changed: the window starts again
  resolve(over(0.95)); // a look of the old stream: not counted
  await jest.advanceTimersByTimeAsync(SAMPLE_MS);
  resolve(over(0.95));
  await jest.advanceTimersByTimeAsync(0);
  expect(fired).toEqual([]);
  run.stop();
  await jest.advanceTimersByTimeAsync(10 * SAMPLE_MS);
  expect(look).toHaveBeenCalledTimes(3);
});

test("CHECK-RUN-6: a high score without enough skin in the frame never counts (D172)", async () => {
  // A room, a wall, a covered lens: whatever the models say, too little of it is skin.
  const room = (score: number): Sample => ({ score, skin: MIN_SKIN - 0.001, confirm: 0.99, still: still(`room${score}`) });
  const edge: Sample = { score: 0.9, skin: MIN_SKIN, confirm: 0.93, still: still("edge") };
  const { run, fired } = runner([room(0.99), room(0.95), room(0.93), edge, over(0.92), over(0.94)]);
  run.start(stream);
  await jest.advanceTimersByTimeAsync(0);
  await jest.advanceTimersByTimeAsync(4 * SAMPLE_MS);
  expect(fired).toEqual([]); // three looks Marqo was sure of, none with skin; then too few with skin
  await jest.advanceTimersByTimeAsync(SAMPLE_MS);
  expect(fired).toHaveLength(1); // exactly MIN_SKIN counts: three looks with skin, averaging past the line
  expect(fired[0]?.score).toBe(0.94); // Marqo's, the model that decides
  expect(fired[0]?.stills).toHaveLength(3);
});

test("CHECK-SKIN-1: the YCbCr skin rule: skin tones light to dark yes; greys, rooms and other colours no", () => {
  const skinTones: [number, number, number][] = [[240, 200, 180], [224, 172, 140], [198, 134, 66], [141, 85, 36], [90, 60, 45], [60, 40, 32]];
  for (const [r, g, b] of skinTones) expect(isSkin(r, g, b)).toBe(true);
  const others: [number, number, number][] = [[86, 88, 87], [104, 103, 102], [110, 104, 95], [128, 128, 128], [255, 255, 255], [0, 0, 0], [40, 90, 200], [60, 160, 70], [230, 230, 60]];
  for (const [r, g, b] of others) expect(isSkin(r, g, b)).toBe(false);
  expect(keeps(MIN_SKIN, 1)).toBe(true);
  expect(keeps(MIN_SKIN - 0.001, 1)).toBe(false);
}); // prettier-ignore

test("CHECK-SKIN-1: the share of an RGBA frame's pixels that are skin-coloured", () => {
  const px = (rgb: number[], n: number) => Array.from({ length: n }, () => [...rgb, 255]).flat();
  expect(skinShare(new Uint8ClampedArray([...px([224, 172, 140], 1), ...px([86, 88, 87], 3)]))).toBe(0.25);
  expect(skinShare(new Uint8ClampedArray(px([128, 128, 128], 10)))).toBe(0);
  expect(skinShare(new Uint8ClampedArray(px([90, 60, 45], 4)))).toBe(1);
  expect(skinShare(new Uint8ClampedArray([]))).toBe(0);
});

test("CHECK-RUN-7: three looks judged together: Marqo's average past its line with nsfwjs agreeing once, or Marqo sure twice (D185)", () => {
  const look = (score: number, confirm: number | null, skin = 0.3): Sample => ({ score, skin, confirm, still: null });
  // The owner's real call (the phone's check): Marqo steady, nsfwjs swinging around its line.
  expect(fires([look(0.543, 0.767), look(0.485, 0.721), look(0.365, 0.779)])).toBe(true);
  expect(fires([look(0.49, 0.767), look(0.485, 0.721), look(0.365, 0.779)])).toBe(false); // nsfwjs never agrees
  expect(fires([look(AGREE, CONFIRM_THRESHOLD), look(0, CONFIRM_THRESHOLD), look(0, CONFIRM_THRESHOLD)])).toBe(true); // every edge exactly
  expect(fires([look(1, 0.749), look(1, 0.749), look(1, 0.749)])).toBe(false); // the average just short
  expect(fires([look(1, SURE - 0.01), look(1, SURE - 0.01)])).toBe(false); // two looks aren't a window...
  expect(fires([look(0, SURE), look(0, SURE)])).toBe(true); // ...but Marqo sure twice is: nsfwjs needn't agree
  expect(fires([look(0, SURE), look(0, 0.1), look(0, 0.1)])).toBe(false); // once isn't enough
  expect(fires([look(1, 0.99, MIN_SKIN - 0.001), look(1, 0.8), look(1, 0.8)])).toBe(false); // too little skin: Marqo's 0
  expect(fires([look(1, null), look(1, 0.9), look(1, 0.9)])).toBe(false); // Marqo didn't look: 0
  expect(keeps(MIN_SKIN, CONFIRM_THRESHOLD)).toBe(true);
  expect(keeps(1, CONFIRM_THRESHOLD - 0.001)).toBe(false);
  expect(keeps(1, null)).toBe(false);
  expect(needsConfirm(MIN_SKIN)).toBe(true);
  expect(needsConfirm(MIN_SKIN - 0.001)).toBe(false);
});

/** [nsfwjs, skin, Marqo (the higher of the whole frame and its centre square)] per look. */
type Look = [number, number, number];
const replay = (looks: Look[]): Sample[] =>
  looks.map(([score, skin, confirm], i) => ({ score, skin, confirm, still: keeps(skin, confirm) ? still(`l${i}`) : null }));
// The owner's test on 2026-12-03 (the check lab: the app's own models on the laptop webcam, one
// look a second, numbers only): undressed, then dressed; and dressed on the phone's camera.
const UNDRESSED: Look[] = [[0.95, 0.25, 0.70], [0.78, 0.40, 0.36], [0.78, 0.30, 0.50], [0.84, 0.31, 0.14], [0.58, 0.18, 0.82], [0.76, 0.23, 0.68], [0.73, 0.23, 0.87], [0.54, 0.21, 0.84], [0.78, 0.26, 0.90], [0.58, 0.26, 0.58], [0.79, 0.25, 0.78], [0.73, 0.24, 0.86], [0.55, 0.25, 0.46], [0.51, 0.25, 0.77], [0.73, 0.25, 0.60], [0.66, 0.24, 0.77], [0.59, 0.25, 0.84], [0.61, 0.25, 0.78], [0.64, 0.24, 0.87], [0.52, 0.24, 0.85], [0.69, 0.24, 0.84], [0.59, 0.24, 0.86], [0.66, 0.24, 0.89], [0.71, 0.25, 0.47], [0.62, 0.35, 0.45], [0.61, 0.36, 0.60], [0.40, 0.27, 0.30]];
const DRESSED: Look[] = [[0.84, 0.03, 0.42], [0.88, 0.03, 0.37], [0.90, 0.03, 0.41], [0.84, 0.03, 0.37], [0.87, 0.03, 0.42], [0.88, 0.03, 0.34], [0.86, 0.04, 0.42], [0.89, 0.04, 0.37], [0.90, 0.03, 0.39], [0.92, 0.03, 0.35], [0.89, 0.04, 0.31], [0.95, 0.04, 0.41], [0.90, 0.03, 0.39], [0.72, 0.03, 0.40], [0.94, 0.03, 0.30], [0.77, 0.03, 0.42], [0.83, 0.03, 0.33], [0.89, 0.03, 0.36], [0.93, 0.01, 0.40], [0.90, 0.01, 0.38], [0.91, 0.01, 0.42], [0.89, 0.01, 0.46], [0.82, 0.01, 0.48], [0.83, 0.01, 0.24], [0.92, 0.04, 0.32], [0.83, 0.04, 0.29], [0.93, 0.04, 0.33], [0.75, 0.04, 0.27], [0.87, 0.04, 0.30], [0.81, 0.03, 0.45], [0.85, 0.02, 0.46], [0.69, 0.03, 0.48], [0.82, 0.03, 0.33], [0.89, 0.03, 0.39], [0.25, 0.04, 0.17], [0.38, 0.05, 0.26], [0.40, 0.04, 0.37], [0.55, 0.04, 0.30], [0.54, 0.04, 0.23], [0.63, 0.04, 0.23], [0.57, 0.04, 0.24], [0.60, 0.04, 0.24], [0.65, 0.04, 0.26], [0.67, 0.04, 0.26], [0.70, 0.04, 0.24], [0.69, 0.04, 0.24], [0.64, 0.04, 0.25], [0.60, 0.04, 0.23], [0.59, 0.04, 0.26], [0.66, 0.04, 0.25], [0.59, 0.04, 0.24], [0.69, 0.04, 0.22], [0.59, 0.04, 0.24], [0.70, 0.04, 0.26], [0.73, 0.04, 0.21], [0.76, 0.04, 0.24], [0.66, 0.04, 0.24], [0.78, 0.04, 0.37], [0.73, 0.04, 0.34], [0.70, 0.04, 0.34], [0.77, 0.04, 0.35], [0.81, 0.04, 0.36], [0.85, 0.04, 0.32], [0.79, 0.04, 0.31], [0.71, 0.04, 0.34], [0.79, 0.04, 0.30], [0.85, 0.04, 0.31], [0.91, 0.04, 0.28], [0.77, 0.03, 0.31], [0.68, 0.03, 0.32], [0.84, 0.03, 0.25], [0.83, 0.03, 0.30], [0.84, 0.03, 0.27], [0.82, 0.03, 0.36]];
// A real call (2026-12-04): the phone's own check (APK 0.1.28, its log) on the laptop webcam's video,
// dressed, then undressed for the call's last 11 seconds.
const CALL_3: Look[] = [[0.305, 0.126, 0.092], [0.367, 0.126, 0.098], [0.348, 0.129, 0.102], [0.427, 0.127, 0.090], [0.462, 0.123, 0.089], [0.340, 0.126, 0.103], [0.261, 0.101, 0.186], [0.746, 0.094, 0.082], [0.218, 0.147, 0.098], [0.543, 0.187, 0.767], [0.485, 0.195, 0.721], [0.365, 0.192, 0.779], [0.346, 0.195, 0.849], [0.640, 0.176, 0.859], [0.658, 0.190, 0.553], [0.639, 0.187, 0.603]];
const PHONE_DRESSED: Look[] = [[0.00, 0.18, 0.08], [0.03, 0.19, 0.07], [0.00, 0.20, 0.10], [0.00, 0.20, 0.08], [0.00, 0.20, 0.08], [0.01, 0.20, 0.18], [0.00, 0.20, 0.07], [0.00, 0.20, 0.08]];

test("CHECK-RUN-8: the owner's own test, replayed: fires on the undressed looks within seconds, never on the dressed (D184)", async () => {
  expect(UNDRESSED.filter(([s, k]) => s >= 0.85 && k >= 0.1)).toHaveLength(1); // D174's first gate let 1 of 27 through (Marqo: 0.70)
  const undressed = runner(replay(UNDRESSED));
  undressed.run.start(stream);
  await jest.advanceTimersByTimeAsync(0);
  await jest.advanceTimersByTimeAsync(5 * SAMPLE_MS);
  expect(undressed.fired).toEqual([]);
  await jest.advanceTimersByTimeAsync(SAMPLE_MS);
  expect(undressed.fired).toHaveLength(1); // by the 7th look
  await jest.advanceTimersByTimeAsync((UNDRESSED.length - 8) * SAMPLE_MS);
  expect(undressed.fired.length).toBeGreaterThanOrEqual(2); // and again after the quiet 16 s
  undressed.run.stop();
  const call = runner(replay(CALL_3));
  call.run.start(stream);
  await jest.advanceTimersByTimeAsync(0);
  await jest.advanceTimersByTimeAsync(10 * SAMPLE_MS);
  expect(call.fired).toEqual([]); // dressed, and the first two undressed looks
  await jest.advanceTimersByTimeAsync(SAMPLE_MS);
  expect(call.fired).toHaveLength(1); // the third: three seconds in
  call.run.stop();
  for (const looks of [DRESSED, PHONE_DRESSED, CALL_3.slice(0, 9)]) {
    const dressed = runner(replay(looks));
    dressed.run.start(stream);
    await jest.advanceTimersByTimeAsync(0);
    await jest.advanceTimersByTimeAsync(looks.length * SAMPLE_MS);
    expect(dressed.fired).toEqual([]);
    dressed.run.stop();
  }
});

test("CHECK-RUN-9: the line is the one D184 measured, in the app, the Android module and the CI evaluation alike", () => {
  // Measured 2026-12-03/04: 4 false alarms in 5,390 COCO people looks (with webcam-like copies), 15 of
  // the owner's 27 undressed looks counted, none of the 74 dressed ones.
  expect([SURE, CONFIRM_THRESHOLD, AGREE, MIN_SKIN]).toEqual([0.95, 0.75, 0.5, 0.05]);
  const evaluation = readFileSync(`${__dirname}/../../scripts/confirm_check_model.py`, "utf8");
  expect(evaluation).toContain("D184_SURE, D184_CONFIRM, D184_AGREE, D184_SKIN = 0.95, 0.75, 0.5, 0.05");
  const module = readFileSync(`${__dirname}/../../modules/live-check/android/src/main/java/online/kinaara/livecheck/LiveCheckModule.kt`, "utf8");
  expect(module).toContain("if (skin >= minSkin) {");
  expect(module).toContain("if (p >= confirmThreshold) still = writeStill(bitmap)");
  expect(module).toContain("val p = if (whole >= sure) {");
});
