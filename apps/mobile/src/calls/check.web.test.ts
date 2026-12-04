/**
 * CHECK-WEB-1 (stage 29c, D167): the web check's score is the model's "porn" and "hentai" together
 * (undressed or sexual), never "sexy" (swimwear, a bare chest) or the rest; at most 1. The model
 * and its scripts are its own origin's (the paths the vendored files sit under).
 */
import { bothViews, MODEL_URL, scoreOf, TF_SRC } from "@/calls/check.web";
import { SURE } from "@/calls/checkRunner";

// nsfwjs's classes, in the model's order.
const probabilities = (p: { drawing?: number; hentai?: number; neutral?: number; porn?: number; sexy?: number }) => [
  p.drawing ?? 0, p.hentai ?? 0, p.neutral ?? 0, p.porn ?? 0, p.sexy ?? 0,
]; // prettier-ignore

test("CHECK-WEB-1: the score is porn and hentai together, at most 1; never sexy", () => {
  expect(scoreOf(probabilities({ porn: 0.6, hentai: 0.3, neutral: 0.1 }))).toBeCloseTo(0.9);
  expect(scoreOf(probabilities({ sexy: 0.99, neutral: 0.01 }))).toBeCloseTo(0);
  expect(scoreOf(probabilities({ drawing: 0.7, neutral: 0.3 }))).toBe(0);
  expect(scoreOf([0, 0.7, 0, 0.7, 0])).toBe(1);
  expect(scoreOf([])).toBe(0);
});

test("the scripts and the model come from the app's own origin", () => {
  expect(TF_SRC).toBe("/vendor/tfjs-4.22.0/tf.es2017.min.js");
  expect(MODEL_URL).toBe("/vendor/nsfw-mobilenet-v2/model.json");
});

test("CHECK-WEB-2 (D184): Marqo's answer is the whole frame's when sure, else the higher of it and the centre square", async () => {
  const centre = jest.fn(async () => 0.86);
  expect(await bothViews(SURE, centre)).toBe(SURE);
  expect(centre).not.toHaveBeenCalled(); // sure already: no second look
  expect(await bothViews(0.33, centre)).toBe(0.86); // the owner's test: 0.33 whole, 0.77-0.86 centre
  expect(await bothViews(0.9, async () => 0.2)).toBe(0.9);
  expect(centre).toHaveBeenCalledTimes(1);
});
