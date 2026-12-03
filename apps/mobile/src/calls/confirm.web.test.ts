/**
 * CHECK-CONFIRM-1 (stage 29f, D174): the second opinion's weights. They come from the app's own
 * origin; a failed or malformed download, or a file without one of the network's tensors, is an
 * error (so no look crosses the line), never a half-loaded model. The numbers themselves are
 * checked in a browser against the CI's reference (CHECK-CONFIRM-WEB-1).
 */
import { CONFIRM_DIR, loadConfirmWeights, type VitTensor, type VitTf, weightNames } from "@/calls/confirm.web";

const tensor = {} as VitTensor;

function fakeTf(names: string[]) {
  const loadWeights = jest.fn(async () => Object.fromEntries(names.map((n) => [n, tensor])));
  return { tf: { io: { loadWeights } } as unknown as VitTf, loadWeights };
}

const ok = (body: unknown) => jest.fn(async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch;
const manifest = { weightsManifest: [{ paths: ["group1-shard1of1.bin"], weights: [] }] };

test("CHECK-CONFIRM-1: the weights load from the app's own origin, every tensor the network reads", async () => {
  expect(CONFIRM_DIR).toBe("/vendor/nsfw-vit-tiny-384");
  const names = weightNames();
  expect(names).toHaveLength(4 + 12 * 12 + 4); // patches, token, positions; 12 blocks; norm and head
  expect(new Set(names).size).toBe(names.length);
  const fetcher = ok(manifest);
  const { tf, loadWeights } = fakeTf(names);
  const weights = await loadConfirmWeights(tf, fetcher);
  expect(fetcher).toHaveBeenCalledWith("/vendor/nsfw-vit-tiny-384/weights.json");
  expect(loadWeights).toHaveBeenCalledWith(manifest.weightsManifest, "/vendor/nsfw-vit-tiny-384");
  expect(Object.keys(weights)).toHaveLength(names.length);
});

test("CHECK-CONFIRM-1: a failed, malformed or incomplete download is an error", async () => {
  const names = weightNames();
  const failed = jest.fn(async () => new Response("", { status: 404 })) as unknown as typeof fetch;
  await expect(loadConfirmWeights(fakeTf(names).tf, failed)).rejects.toThrow("404");
  await expect(loadConfirmWeights(fakeTf(names).tf, ok({}))).rejects.toThrow("malformed");
  await expect(loadConfirmWeights(fakeTf(names.slice(1)).tf, ok(manifest))).rejects.toThrow("patch/kernel");
  await expect(loadConfirmWeights(fakeTf(names.slice(0, -1)).tf, ok(manifest))).rejects.toThrow("head/bias");
});
