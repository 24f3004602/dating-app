/**
 * CHECK-RUN-1..4 (stage 29c, D167): when Live's nudity check fires: 2 of the last 3 looks past
 * the line, one look a second and never two at once, quiet for 16 s after, the best stills (at
 * most 3) with it, nothing without a still, and nothing once stopped.
 */
import { CheckRunner, COOLDOWN_MS, type Fired, type Sample, SAMPLE_MS } from "@/calls/checkRunner";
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
    return next ?? { score: 0.01, still: null };
  });
  const run = new CheckRunner({ ready: async () => undefined, look }, (f) => fired.push(f), () => Date.now());
  return { run, look, fired };
}

const over = (score: number, name = `s${score}`): Sample => ({ score, still: still(name) });
const under = (score = 0.1): Sample => ({ score, still: null });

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
    { score: 0.95, still: null },
    { score: 0.95, still: null },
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
