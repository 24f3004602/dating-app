/**
 * The nudity check's second opinion in the web app (stage 29f, D174): Marqo's
 * nsfw-image-detection-384 (Apache-2.0; a ViT-tiny fine-tuned from timm's
 * vit_tiny_patch16_384.augreg_in21k_ft_in1k), run on TensorFlow.js only when nsfwjs's model and
 * the skin rule already say a look may show nudity. A look counts only when both models agree:
 * they were trained apart, on different images, and rarely make the same mistake (D172: nsfwjs
 * alone read a cheap webcam's dressed person as "porn").
 *
 * TensorFlow.js has no loader for this network, so its forward pass is written out here with
 * TensorFlow.js's own operations, exactly as timm computes it: 16 x 16 patches, a class token and
 * learned positions, 12 blocks (layer norm, 3-head self-attention, layer norm, a GELU MLP) and a
 * head on the class token. The weights are served from the app's origin in TensorFlow.js's
 * weights format (float16), written by scripts/confirm_check_model.py (the check-confirm
 * workflow), which checks the same network against timm and records the numbers this code must
 * reproduce (CHECK-CONFIRM-WEB-1).
 */

export const CONFIRM_DIR = "/vendor/nsfw-vit-tiny-384";
export const CONFIRM_SIZE = 384;
const PATCH = 16;
const DIM = 192;
const HEADS = 3;
const DEPTH = 12;
const HEAD_DIM = DIM / HEADS;
const TOKENS = (CONFIRM_SIZE / PATCH) ** 2 + 1;
const EPS = 1e-6;
/** The model's classes: ["NSFW", "SFW"]. */
export const NSFW = 0;

/** The parts of TensorFlow.js's tensors used here. */
export type VitTensor = {
  add(other: VitTensor | number): VitTensor;
  sub(other: VitTensor | number): VitTensor;
  mul(other: VitTensor | number): VitTensor;
  div(other: VitTensor | number): VitTensor;
  reshape(shape: number[]): VitTensor;
  transpose(perm?: number[]): VitTensor;
  slice(begin: number[], size: number[]): VitTensor;
  toFloat(): VitTensor;
  data(): Promise<Float32Array>;
  dispose(): void;
};

/** The parts of TensorFlow.js used here. */
export type VitTf = {
  tidy<T>(fn: () => T): T;
  conv2d(x: VitTensor, filter: VitTensor, strides: number, pad: "valid"): VitTensor;
  concat(tensors: VitTensor[], axis: number): VitTensor;
  moments(x: VitTensor, axis: number, keepDims: boolean): { mean: VitTensor; variance: VitTensor };
  rsqrt(x: VitTensor): VitTensor;
  erf(x: VitTensor): VitTensor;
  softmax(x: VitTensor): VitTensor;
  split(x: VitTensor, parts: number, axis: number): VitTensor[];
  matMul(a: VitTensor, b: VitTensor, transposeA?: boolean, transposeB?: boolean): VitTensor;
  image: { resizeBilinear(t: VitTensor, size: [number, number], alignCorners: boolean): VitTensor };
  io: { loadWeights(manifest: unknown, filePathPrefix: string): Promise<Record<string, VitTensor>> };
};

export type ConfirmWeights = Record<string, VitTensor>;

/** The weights, from the app's own origin. */
export async function loadConfirmWeights(tf: VitTf, fetcher: typeof fetch = fetch): Promise<ConfirmWeights> {
  const response = await fetcher(`${CONFIRM_DIR}/weights.json`);
  if (!response.ok) throw new Error(`the second opinion's weights didn't load (${response.status})`);
  const spec = (await response.json()) as { weightsManifest?: unknown };
  if (!Array.isArray(spec.weightsManifest)) throw new Error("the second opinion's weights are malformed");
  const weights = await tf.io.loadWeights(spec.weightsManifest, CONFIRM_DIR);
  for (const name of weightNames()) {
    if (!weights[name]) throw new Error(`the second opinion's weights lack ${name}`);
  }
  return weights;
}

/** Every tensor the forward pass reads, in the file's order. */
export function weightNames(): string[] {
  const names = ["patch/kernel", "patch/bias", "cls", "pos"];
  for (let i = 0; i < DEPTH; i++) {
    for (const part of ["ln1/gamma", "ln1/beta", "qkv/kernel", "qkv/bias", "proj/kernel", "proj/bias"]) names.push(`b${i}/${part}`);
    for (const part of ["ln2/gamma", "ln2/beta", "fc1/kernel", "fc1/bias", "fc2/kernel", "fc2/bias"]) names.push(`b${i}/${part}`);
  }
  return [...names, "norm/gamma", "norm/beta", "head/kernel", "head/bias"];
}

function layerNorm(tf: VitTf, x: VitTensor, gamma: VitTensor, beta: VitTensor): VitTensor {
  const { mean, variance } = tf.moments(x, 1, true);
  return x.sub(mean).mul(tf.rsqrt(variance.add(EPS))).mul(gamma).add(beta);
}

function dense(tf: VitTf, x: VitTensor, kernel: VitTensor, bias: VitTensor): VitTensor {
  return tf.matMul(x, kernel).add(bias);
}

/** GELU, exact (timm's nn.GELU): x / 2 * (1 + erf(x / sqrt 2)). */
function gelu(tf: VitTf, x: VitTensor): VitTensor {
  return x.mul(0.5).mul(tf.erf(x.mul(Math.SQRT1_2)).add(1));
}

function w(weights: ConfirmWeights, name: string): VitTensor {
  const t = weights[name];
  if (!t) throw new Error(`no ${name}`);
  return t;
}

function attention(tf: VitTf, weights: ConfirmWeights, i: number, x: VitTensor): VitTensor {
  const qkv = dense(tf, x, w(weights, `b${i}/qkv/kernel`), w(weights, `b${i}/qkv/bias`)); // tokens x 3 * DIM
  // timm's layout: (3, heads, head_dim) along the features; heads become the batch.
  const [q, k, v] = tf.split(qkv, 3, 1).map((t) => t.reshape([TOKENS, HEADS, HEAD_DIM]).transpose([1, 0, 2]));
  if (!q || !k || !v) throw new Error("qkv didn't split in three");
  const scores = tf.softmax(tf.matMul(q.mul(HEAD_DIM ** -0.5), k, false, true));
  const out = tf.matMul(scores, v).transpose([1, 0, 2]).reshape([TOKENS, DIM]);
  return dense(tf, out, w(weights, `b${i}/proj/kernel`), w(weights, `b${i}/proj/bias`));
}

/**
 * The model's two probabilities, [NSFW, SFW], for one frame: pixels (height x width x 3, 0 to
 * 255) resized to 384 x 384 (bilinear), scaled to -1..1 as timm's config says (mean 0.5, std 0.5).
 */
export function confirmProbabilities(tf: VitTf, weights: ConfirmWeights, pixels: VitTensor): VitTensor {
  return tf.tidy(() => {
    const frame = tf.image.resizeBilinear(pixels.toFloat(), [CONFIRM_SIZE, CONFIRM_SIZE], false).div(127.5).sub(1);
    const patches = tf
      .conv2d(frame.reshape([1, CONFIRM_SIZE, CONFIRM_SIZE, 3]), w(weights, "patch/kernel"), PATCH, "valid")
      .add(w(weights, "patch/bias"))
      .reshape([TOKENS - 1, DIM]);
    let x = tf.concat([w(weights, "cls").reshape([1, DIM]), patches], 0).add(w(weights, "pos").reshape([TOKENS, DIM]));
    for (let i = 0; i < DEPTH; i++) {
      x = x.add(attention(tf, weights, i, layerNorm(tf, x, w(weights, `b${i}/ln1/gamma`), w(weights, `b${i}/ln1/beta`))));
      const hidden = dense(tf, layerNorm(tf, x, w(weights, `b${i}/ln2/gamma`), w(weights, `b${i}/ln2/beta`)), w(weights, `b${i}/fc1/kernel`), w(weights, `b${i}/fc1/bias`));
      x = x.add(dense(tf, gelu(tf, hidden), w(weights, `b${i}/fc2/kernel`), w(weights, `b${i}/fc2/bias`)));
    }
    const token = layerNorm(tf, x, w(weights, "norm/gamma"), w(weights, "norm/beta")).slice([0, 0], [1, DIM]);
    return tf.softmax(dense(tf, token, w(weights, "head/kernel"), w(weights, "head/bias"))).reshape([2]);
  });
}
