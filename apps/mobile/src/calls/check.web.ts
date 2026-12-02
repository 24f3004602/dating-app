/**
 * Live's nudity check in the web app (stage 29c, D167, D168): nsfwjs's MobileNetV2 model (MIT,
 * converted from GantMan's nsfw_model) on TensorFlow.js 4.22 (Apache-2.0). Both are served from
 * the app's own origin (`public/vendor`, so the app's CSP holds: no eval, scripts from itself
 * only) and loaded only when Live starts, as a plain script rather than through the bundle.
 *
 * A look draws the other person's video (through a video element of its own, off screen) at most
 * 640 pixels wide, and classifies it as nsfwjs 4.4 does: pixels / 255, bilinear to 224 x 224 with
 * corners aligned, five classes (drawing, hentai, neutral, porn, sexy). The score is porn and
 * hentai together; the same frame's share of skin-coloured pixels goes with it (D172). Only a look
 * that crosses the line keeps its frame, as a JPEG.
 */
import { type CheckModel, crosses, type Sample, skinShare } from "@/calls/checkRunner";
import type { StreamLike } from "@/calls/peer";

export const TF_SRC = "/vendor/tfjs-4.22.0/tf.es2017.min.js";
export const MODEL_URL = "/vendor/nsfw-mobilenet-v2/model.json";
const SIZE = 224;
const HENTAI = 1;
const PORN = 3;
const MAX_WIDTH = 640;
const STILL_QUALITY = 0.85;

/** The few parts of TensorFlow.js used here. */
type Tensor = {
  toFloat(): Tensor;
  div(n: number): Tensor;
  reshape(shape: number[]): Tensor;
  data(): Promise<Float32Array>;
  dispose(): void;
};
type Model = { predict(input: Tensor): Tensor };
export type Tf = {
  ready(): Promise<void>;
  getBackend(): string;
  tidy<T>(fn: () => T): T;
  zeros(shape: number[]): Tensor;
  loadLayersModel(url: string): Promise<Model>;
  browser: { fromPixels(source: HTMLCanvasElement): Tensor };
  image: { resizeBilinear(t: Tensor, size: [number, number], alignCorners: boolean): Tensor };
};

type WithTf = typeof globalThis & { tf?: Tf };

/** The model's score for one frame: undressed or sexual, from its five classes. */
export function scoreOf(probabilities: ArrayLike<number>): number {
  return Math.min(1, (probabilities[PORN] ?? 0) + (probabilities[HENTAI] ?? 0));
}

let script: Promise<Tf> | null = null;

/** TensorFlow.js, added to the page once (a failed load can be tried again). */
export function loadTf(): Promise<Tf> {
  const found = (globalThis as WithTf).tf;
  if (found) return Promise.resolve(found);
  script ??= new Promise<Tf>((resolve, reject) => {
    const tag = document.createElement("script");
    tag.src = TF_SRC;
    tag.async = true;
    tag.onload = () => {
      const tf = (globalThis as WithTf).tf;
      if (tf) resolve(tf);
      else reject(new Error("TensorFlow.js didn't load"));
    };
    tag.onerror = () => {
      script = null;
      tag.remove();
      reject(new Error("TensorFlow.js didn't load"));
    };
    document.head.appendChild(tag);
  });
  return script;
}

function toJpeg(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", STILL_QUALITY));
}

class WebCheck implements CheckModel {
  private loading: Promise<{ tf: Tf; model: Model }> | null = null;
  private video: HTMLVideoElement | null = null;
  private canvas: HTMLCanvasElement | null = null;

  ready(): Promise<void> {
    return this.loaded().then(() => undefined);
  }

  private loaded(): Promise<{ tf: Tf; model: Model }> {
    this.loading ??= (async () => {
      const tf = await loadTf();
      await tf.ready();
      const model = await tf.loadLayersModel(MODEL_URL);
      // The first prediction compiles the GPU's programs: do it now, not in a call.
      const warm = tf.tidy(() => model.predict(tf.zeros([1, SIZE, SIZE, 3])));
      await warm.data();
      warm.dispose();
      return { tf, model };
    })();
    this.loading.catch(() => {
      this.loading = null; // try again next time
    });
    return this.loading;
  }

  /** A video element of the check's own, playing the stream (off screen, silent). */
  private videoFor(stream: StreamLike): HTMLVideoElement {
    let video = this.video;
    if (!video) {
      video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.setAttribute("aria-hidden", "true");
      Object.assign(video.style, { position: "fixed", left: "0", top: "0", width: "1px", height: "1px", opacity: "0", pointerEvents: "none" });
      document.body.appendChild(video);
      this.video = video;
    }
    const media = stream as unknown as MediaStream;
    if (video.srcObject !== media) {
      video.srcObject = media;
      void video.play().catch(() => undefined);
    }
    return video;
  }

  /** The call is over: stop playing its video (the model stays loaded for the next one). */
  release(): void {
    if (!this.video) return;
    this.video.pause();
    this.video.srcObject = null;
  }

  async look(stream: StreamLike): Promise<Sample | null> {
    const { tf, model } = await this.loaded();
    const video = this.videoFor(stream);
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return null;
    const scale = Math.min(1, MAX_WIDTH / video.videoWidth);
    const canvas = (this.canvas ??= document.createElement("canvas"));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const skin = skinShare(context.getImageData(0, 0, canvas.width, canvas.height).data);
    const out = tf.tidy(() => {
      const pixels = tf.browser.fromPixels(canvas).toFloat().div(255);
      return model.predict(tf.image.resizeBilinear(pixels, [SIZE, SIZE], true).reshape([1, SIZE, SIZE, 3]));
    });
    const probabilities = await out.data();
    out.dispose();
    const score = scoreOf(probabilities);
    return { score, skin, still: crosses(score, skin) ? await toJpeg(canvas) : null };
  }
}

let shared: WebCheck | null = null;

/** The page's one check (the model loads once, however many calls). */
export function liveCheck(): CheckModel {
  shared ??= new WebCheck();
  return shared;
}
