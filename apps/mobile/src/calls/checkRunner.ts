/**
 * Live's nudity check on this device (stage 29c, D167): when it fires.
 *
 * It looks at the other person's video, never your own: whoever shows nudity can't switch it
 * off, and nothing leaves this device unless it fires. One look a second (never two at once); it
 * fires when NEEDED of the last WINDOW looks score at least THRESHOLD (the model's "porn" and
 * "hentai" together: undressed or sexual, not swimwear or a bare chest), then stays quiet for
 * COOLDOWN_MS (the server takes a second firing within 15 s as the same one). The stills that go
 * with it are the highest-scoring looks that crossed the line, at most MAX_STILLS.
 *
 * A look crosses the line only if at least MIN_SKIN of its frame is skin-coloured too (D172): the
 * model alone gave an empty, dim room 0.91-0.99 on the owner's webcam, with 3% of it skin. Nudity
 * on camera shows skin; a room, a wall or a covered lens doesn't. The colour test is the YCbCr
 * skin rule (Chai and Ngan), which holds across light and dark skin; it misses skin under strong
 * coloured light or near-darkness, where the check then stays quiet rather than accuse anyone.
 *
 * And it needs a second opinion (D174): a look that passes nsfwjs's model and the skin rule is
 * shown to a second, independently trained model (Marqo's nsfw-image-detection-384), and crosses
 * the line only if that one also says NSFW with at least CONFIRM_THRESHOLD. The device pass found
 * nsfwjs alone reading a cheap webcam's dressed person as "porn" (up to 0.89); two models trained
 * apart rarely make the same mistake. The second runs only when the first already said yes.
 */
import type { StreamLike } from "@/calls/peer";

/** A frame kept as a JPEG: a Blob in the web app, a file in the app's cache on phones. */
export type Still = Blob | { uri: string };

/**
 * One look at the video: nsfwjs's score (0 to 1), the share of the frame that's skin-coloured
 * (0 to 1), the second opinion's NSFW probability (null when it wasn't asked: the first two
 * said no), and the frame as a JPEG if the look crossed the line.
 */
export type Sample = { score: number; skin: number; confirm: number | null; still: Still | null };

/** The model on this device (check.web.ts; check.ts on Android, 29d). */
export type CheckModel = {
  /** Load and warm up, once; later calls share it. Rejects if this device can't run it. */
  ready(): Promise<void>;
  /** Null while the video has no picture yet. */
  look(stream: StreamLike): Promise<Sample | null>;
  /** The call is over: let go of its video (the model stays loaded). */
  release?(): void;
};

export type Fired = { score: number; stills: Still[] };

export const SAMPLE_MS = 1000;
export const THRESHOLD = 0.85;
export const WINDOW = 3;
export const NEEDED = 2;
export const COOLDOWN_MS = 16_000;
export const MAX_STILLS = 3;
export const MIN_SKIN = 0.1;
export const CONFIRM_THRESHOLD = 0.8;

/** Should the second opinion look: nsfwjs's score past the line, with enough skin (D172)? */
export function needsConfirm(score: number, skin: number): boolean {
  return score >= THRESHOLD && skin >= MIN_SKIN;
}

/** Does this look cross the line: both models agree, with enough skin in the frame (D174)? */
export function crosses(score: number, skin: number, confirm: number | null): boolean {
  return needsConfirm(score, skin) && confirm !== null && confirm >= CONFIRM_THRESHOLD;
}

/**
 * Is this colour skin? The YCbCr rule (Chai and Ngan, 1999): chroma in Cb 77-127 and Cr 133-173,
 * whatever the brightness. modules/live-check's LiveCheckModule.kt has the same rule.
 */
export function isSkin(r: number, g: number, b: number): boolean {
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173;
}

/** The share of an RGBA frame's pixels (canvas ImageData order) that are skin-coloured. */
export function skinShare(rgba: ArrayLike<number>): number {
  const pixels = Math.floor(rgba.length / 4);
  if (pixels === 0) return 0;
  let skin = 0;
  for (let i = 0; i < pixels * 4; i += 4) {
    if (isSkin(rgba[i] ?? 0, rgba[i + 1] ?? 0, rgba[i + 2] ?? 0)) skin += 1;
  }
  return skin / pixels;
}

export class CheckRunner {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stream: StreamLike | null = null;
  private recent: Sample[] = [];
  private quietUntil = 0;

  constructor(
    private readonly model: CheckModel,
    private readonly onFire: (fired: Fired) => void,
    private readonly now: () => number = Date.now,
  ) {}

  /** Look at this stream from now on (a new stream starts afresh). */
  start(stream: StreamLike): void {
    if (this.stream === stream) return;
    const looking = this.stream !== null;
    this.stream = stream;
    this.recent = [];
    if (!looking) this.later(0);
  }

  stop(): void {
    const looking = this.stream !== null;
    this.stream = null;
    this.recent = [];
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (looking) this.model.release?.();
  }

  private later(ms: number): void {
    this.timer = setTimeout(() => void this.tick(), ms);
  }

  private async tick(): Promise<void> {
    this.timer = null;
    const stream = this.stream;
    if (!stream) return;
    let sample: Sample | null = null;
    try {
      sample = await this.model.look(stream);
    } catch {
      sample = null; // a frame the model couldn't read: the next look tries again
    }
    if (this.stream === null) return; // stopped meanwhile
    if (sample && this.stream === stream) this.consider(sample);
    this.later(SAMPLE_MS);
  }

  private consider(sample: Sample): void {
    this.recent = [...this.recent, sample].slice(-WINDOW);
    const over = this.recent.filter((s) => crosses(s.score, s.skin, s.confirm));
    if (over.length < NEEDED || this.now() < this.quietUntil) return;
    const stills = over
      .filter((s): s is Sample & { still: Still } => s.still !== null)
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_STILLS)
      .map((s) => s.still);
    if (stills.length === 0) return; // the server needs a frame to go with it
    this.recent = [];
    this.quietUntil = this.now() + COOLDOWN_MS;
    this.onFire({ score: Math.max(...over.map((s) => s.score)), stills });
  }
}
