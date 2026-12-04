/**
 * Live's nudity check on this device (stage 29c, D167): when it fires.
 *
 * It looks at the other person's video, never your own: whoever shows nudity can't switch it
 * off, and nothing leaves this device unless it fires. One look a second (never two at once); it
 * judges the last WINDOW looks together, then stays quiet for COOLDOWN_MS after firing (the server
 * takes a second firing within 15 s as the same one). The stills that go with it are the window's
 * looks Marqo rated highest, at most MAX_STILLS.
 *
 * The line (D184, D185; after D172 and D174): two models trained apart look at each frame. Marqo's
 * nsfw-image-detection-384 (a ViT) decides, on the whole frame and on its centre square (the shape
 * it was trained on; the whole frame is squashed), taking the higher. It fires when, over the last
 * WINDOW looks, Marqo's average reaches CONFIRM_THRESHOLD and nsfwjs's model (porn and hentai
 * together) AGREEs on at least one of them; or when NEEDED of them have Marqo SURE. Marqo looks only
 * at frames with at least MIN_SKIN of skin-coloured pixels (the YCbCr rule of Chai and Ngan, light
 * to dark skin): a room, a wall or a covered lens never counts.
 *
 * Why the window (D185): in the owner's real call (2026-12-04, the phone's check on the laptop
 * webcam), Marqo said 0.72-0.86 on every undressed look but nsfwjs swung 0.35-0.66 from frame to
 * frame, so "both past their lines on the same frame, twice in three looks" never happened.
 * Judging three looks together fires three seconds in, and changes nothing for a still picture.
 *
 * Why (D184): the owner's own test on 2026-12-03 found D174's rule never firing on real nudity.
 * On the laptop webcam nsfwjs couldn't tell a dressed person (median 0.81) from an undressed one
 * (0.73), so its old gate of 0.85 blocked every look Marqo had right (0.77-0.90 when exposed,
 * never above 0.48 dressed); and Marqo never looked unless nsfwjs said yes first. Now Marqo looks
 * at every frame with skin, and nsfwjs only has to agree.
 */
import type { StreamLike } from "@/calls/peer";

/** A frame kept as a JPEG: a Blob in the web app, a file in the app's cache on phones. */
export type Still = Blob | { uri: string };

/**
 * One look at the video: nsfwjs's score (0 to 1), the share of the frame that's skin-coloured
 * (0 to 1), Marqo's NSFW probability (the higher of the whole frame and its centre square; null
 * when the frame had too little skin to ask), and the frame as a JPEG if the look crossed the line.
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
  /** A line in this device's own log, for device passes (D185): numbers and codes only. */
  note?(line: string): void;
};

export type Fired = { score: number; stills: Still[] };

export const SAMPLE_MS = 1000;
export const WINDOW = 3;
export const NEEDED = 2;
export const COOLDOWN_MS = 16_000;
export const MAX_STILLS = 3;
/** The share of the frame that must be skin-coloured before Marqo looks (D172, D184). */
export const MIN_SKIN = 0.05;
/** Marqo's NSFW probability that counts when nsfwjs agrees (D184). */
export const CONFIRM_THRESHOLD = 0.75;
/** nsfwjs's score (porn and hentai) that agrees with Marqo (D184). */
export const AGREE = 0.5;
/** Marqo's NSFW probability that counts on its own (D184): no false alarm on the COCO people photos. */
export const SURE = 0.95;

/** Should Marqo look at this frame: is enough of it skin-coloured? */
export function needsConfirm(skin: number): boolean {
  return skin >= MIN_SKIN;
}

/** Marqo's answer for a look, 0 where it didn't look (too little skin). */
function marqo(s: Sample): number {
  return s.confirm !== null && needsConfirm(s.skin) ? s.confirm : 0;
}

/** Is this look's frame worth keeping as a still: Marqo past its line? Only a firing sends it. */
export function keeps(skin: number, confirm: number | null): boolean {
  return confirm !== null && needsConfirm(skin) && confirm >= CONFIRM_THRESHOLD;
}

/**
 * Do these looks (the last WINDOW, oldest first) fire (D185)? Marqo's average over a full window
 * reaches CONFIRM_THRESHOLD with nsfwjs agreeing on at least one look with skin; or NEEDED of them
 * have Marqo SURE.
 */
export function fires(looks: readonly Sample[]): boolean {
  const sure = looks.filter((s) => marqo(s) >= SURE).length >= NEEDED;
  if (sure) return true;
  if (looks.length < WINDOW) return false;
  const average = looks.reduce((sum, s) => sum + marqo(s), 0) / looks.length;
  return average >= CONFIRM_THRESHOLD && looks.some((s) => needsConfirm(s.skin) && s.score >= AGREE);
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
    this.model.note?.(`start looking=${looking}`);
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
    if (!fires(this.recent) || this.now() < this.quietUntil) return;
    const kept = this.recent
      .filter((s): s is Sample & { still: Still } => s.still !== null)
      .sort((a, b) => marqo(b) - marqo(a))
      .slice(0, MAX_STILLS);
    this.model.note?.(`fires kept=${kept.length}`);
    if (kept.length === 0) return; // the server needs a frame to go with it
    this.recent = [];
    this.quietUntil = this.now() + COOLDOWN_MS;
    // The score the server keeps is Marqo's, the model that decides (D184).
    this.onFire({ score: marqo(kept[0]!), stills: kept.map((s) => s.still) });
  }
}
