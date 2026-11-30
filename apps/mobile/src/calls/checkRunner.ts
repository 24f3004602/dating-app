/**
 * Live's nudity check on this device (stage 29c, D167): when it fires.
 *
 * It looks at the other person's video, never your own: whoever shows nudity can't switch it
 * off, and nothing leaves this device unless it fires. One look a second (never two at once); it
 * fires when NEEDED of the last WINDOW looks score at least THRESHOLD (the model's "porn" and
 * "hentai" together: undressed or sexual, not swimwear or a bare chest), then stays quiet for
 * COOLDOWN_MS (the server takes a second firing within 15 s as the same one). The stills that go
 * with it are the highest-scoring looks that crossed the line, at most MAX_STILLS.
 */
import type { StreamLike } from "@/calls/peer";

/** A frame kept as a JPEG: a Blob in the web app, a file in the app's cache on phones. */
export type Still = Blob | { uri: string };

/** One look at the video: the score (0 to 1), and the frame as a JPEG if it crossed the line. */
export type Sample = { score: number; still: Still | null };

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
    const over = this.recent.filter((s) => s.score >= THRESHOLD);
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
