/**
 * CHECK-RUN-1..4 (stage 29c, D167): when Live's nudity check fires: 2 of the last 3 looks past
 * the line, one look a second and never two at once, quiet for 16 s after, the best stills (at
 * most 3) with it, nothing without a still, and nothing once stopped.
 * CHECK-RUN-6 and CHECK-SKIN-1 (D172): a look counts only with enough skin in the frame.
 * CHECK-RUN-7 (D174): and only when the second opinion agrees.
 */
import {
  CheckRunner,
  CONFIRM_THRESHOLD,
  COOLDOWN_MS,
  crosses,
  type Fired,
  isSkin,
  MIN_SKIN,
  needsConfirm,
  type Sample,
  SAMPLE_MS,
  skinShare,
  THRESHOLD,
} from "@/calls/checkRunner";
import type { StreamLike } from "@/calls/peer";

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

const over = (score: number, name = `s${score}`): Sample => ({ score, skin: 0.35, confirm: 0.93, still: still(name) });
const under = (score = 0.1): Sample => ({ score, skin: 0.35, confirm: null, still: null });

beforeEach(() => jest.useFakeTimers({ now: Date.parse("2026-11-30T09:00:00Z") }));
afterEach(() => jest.useRealTimers());

test("CHECK-RUN-1: 2 of the last 3 past the line fire, with their stills, best first", async () => {
  const a = over(0.9, "a");
  const b = over(0.97, "b");
  const { run, look, fired } = runner([under(), a, under(0.84), b]);
  run.start(stream);
  await jest.advanceTimersByTimeAsync(0);
  await jest.advanceTimersByTimeAsync(2 * SAMPLE_MS);
  expect(fired).toEqual([]); // one of three; 0.84 isn't past the line
  await jest.advanceTimersByTimeAsync(SAMPLE_MS);
  expect(look).toHaveBeenCalledTimes(4);
  expect(fired).toHaveLength(1);
  expect(fired[0]?.score).toBe(0.97);
  expect(fired[0]?.stills).toHaveLength(2);
  expect(fired[0]?.stills[0]).toBe(b.still); // the same Blobs, best first (toEqual can't tell Blobs apart)
  expect(fired[0]?.stills[1]).toBe(a.still);
});

test("CHECK-RUN-2: quiet for 16 s after firing, then it can fire again", async () => {
  const { run, fired } = runner(Array.from({ length: 30 }, (_, i) => over(0.9 + (i % 2) / 100)));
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
  const { run, look, fired } = runner([
    { score: 0.95, skin: 0.35, confirm: 0.93, still: null },
    { score: 0.95, skin: 0.35, confirm: 0.93, still: null },
    null,
    new Error("lost context"),
    over(0.9),
    over(0.9),
  ]);
  run.start(stream);
  await jest.advanceTimersByTimeAsync(0);
  await jest.advanceTimersByTimeAsync(3 * SAMPLE_MS);
  expect(fired).toEqual([]);
  await jest.advanceTimersByTimeAsync(2 * SAMPLE_MS);
  expect(look).toHaveBeenCalledTimes(6);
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
  // The owner's empty, dim room: the model said 0.91-0.99 with 3% of the frame skin-coloured.
  const room = (score: number): Sample => ({ score, skin: 0.028, confirm: 0.93, still: still(`room${score}`) });
  const edge: Sample = { score: 0.9, skin: MIN_SKIN, confirm: 0.93, still: still("edge") };
  const { run, fired } = runner([room(0.99), room(0.95), room(0.93), edge, over(0.92)]);
  run.start(stream);
  await jest.advanceTimersByTimeAsync(0);
  await jest.advanceTimersByTimeAsync(2 * SAMPLE_MS);
  expect(fired).toEqual([]); // three looks past the score, none with skin
  await jest.advanceTimersByTimeAsync(2 * SAMPLE_MS);
  expect(fired).toHaveLength(1); // exactly MIN_SKIN counts; with the next one, 2 of 3
  expect(fired[0]?.score).toBe(0.92);
  expect(fired[0]?.stills).toHaveLength(2);
});

test("CHECK-SKIN-1: the YCbCr skin rule: skin tones light to dark yes; greys, rooms and other colours no", () => {
  const skinTones: [number, number, number][] = [[240, 200, 180], [224, 172, 140], [198, 134, 66], [141, 85, 36], [90, 60, 45], [60, 40, 32]];
  for (const [r, g, b] of skinTones) expect(isSkin(r, g, b)).toBe(true);
  const others: [number, number, number][] = [[86, 88, 87], [104, 103, 102], [110, 104, 95], [128, 128, 128], [255, 255, 255], [0, 0, 0], [40, 90, 200], [60, 160, 70], [230, 230, 60]];
  for (const [r, g, b] of others) expect(isSkin(r, g, b)).toBe(false);
  expect(crosses(THRESHOLD, MIN_SKIN, CONFIRM_THRESHOLD)).toBe(true);
  expect(crosses(THRESHOLD - 0.001, 1, 1)).toBe(false);
  expect(crosses(1, MIN_SKIN - 0.001, 1)).toBe(false);
}); // prettier-ignore

test("CHECK-SKIN-1: the share of an RGBA frame's pixels that are skin-coloured", () => {
  const px = (rgb: number[], n: number) => Array.from({ length: n }, () => [...rgb, 255]).flat();
  expect(skinShare(new Uint8ClampedArray([...px([224, 172, 140], 1), ...px([86, 88, 87], 3)]))).toBe(0.25);
  expect(skinShare(new Uint8ClampedArray(px([128, 128, 128], 10)))).toBe(0);
  expect(skinShare(new Uint8ClampedArray(px([90, 60, 45], 4)))).toBe(1);
  expect(skinShare(new Uint8ClampedArray([]))).toBe(0);
});

test("CHECK-RUN-7: a look counts only when the second opinion agrees (D174)", async () => {
  // The owner dressed at the laptop webcam: nsfwjs 0.88-0.89 with 29% skin, which the second opinion must clear.
  const dressed = (score: number, confirm: number | null): Sample => ({ score, skin: 0.29, confirm, still: null });
  const edge: Sample = { score: 0.9, skin: 0.3, confirm: CONFIRM_THRESHOLD, still: still("edge") };
  const { run, fired } = runner([dressed(0.88, 0.04), dressed(0.89, 0.79), dressed(0.9, null), edge, over(0.92)]);
  run.start(stream);
  await jest.advanceTimersByTimeAsync(0);
  await jest.advanceTimersByTimeAsync(2 * SAMPLE_MS);
  expect(fired).toEqual([]); // past nsfwjs and the skin rule, but the second opinion said no (or nothing)
  await jest.advanceTimersByTimeAsync(2 * SAMPLE_MS);
  expect(fired).toHaveLength(1); // exactly CONFIRM_THRESHOLD counts; with the next one, 2 of 3
  expect(fired[0]?.stills).toHaveLength(2);
});

test("CHECK-RUN-7: the second opinion is asked only past nsfwjs's line with enough skin", () => {
  expect(needsConfirm(THRESHOLD, MIN_SKIN)).toBe(true);
  expect(needsConfirm(THRESHOLD - 0.001, 1)).toBe(false);
  expect(needsConfirm(1, MIN_SKIN - 0.001)).toBe(false);
  expect(crosses(1, 1, null)).toBe(false);
  expect(crosses(1, 1, CONFIRM_THRESHOLD - 0.001)).toBe(false);
});
