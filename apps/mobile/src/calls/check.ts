/**
 * Live's nudity check on Android (stage 29d, D171): the same model as the web app's, as TFLite on
 * LiteRT, in the app's own native module (modules/live-check). The module looks at the remote
 * video track react-native-webrtc holds (by its peer connection and track ID), so nothing of the
 * picture crosses into JavaScript but the score, the share of skin-coloured pixels (D172), the second
 * opinion's probability when it was asked (D174) and, past the line, a still's file address. A module
 * that doesn't say how much skin it saw, or what the second opinion said, never fires.
 *
 * Expo Go and builds from before the module have none: then calls go on unchecked, as before.
 */
import { requireOptionalNativeModule } from "expo";

import { type CheckModel, CONFIRM_THRESHOLD, MIN_SKIN, type Sample, SURE } from "@/calls/checkRunner";
import type { StreamLike } from "@/calls/peer";

/** modules/live-check/android/.../LiveCheckModule.kt */
export type NativeCheck = {
  ready(): Promise<void>;
  look(
    pcId: number,
    trackId: string,
    minSkin: number,
    confirmThreshold: number,
    sure: number,
  ): Promise<{ score: number; skin?: number; confirm?: number | null; still: string | null } | null>;
  stop(): Promise<void>;
  /** From APK 0.1.30 (D185): a line in the phone's log (logcat, LiveCheck). */
  note?(line: string): void;
};

/** The parts of react-native-webrtc's remote track the module needs. */
type RemoteTrack = { id: string; _peerConnectionId?: number };
type RemoteStream = { getVideoTracks?: () => RemoteTrack[] };

export function nativeCheck(native: NativeCheck): CheckModel {
  return {
    ready: () => native.ready(),
    async look(stream: StreamLike): Promise<Sample | null> {
      const track = (stream as unknown as RemoteStream).getVideoTracks?.()[0];
      if (!track || track._peerConnectionId === undefined) return null;
      const seen = await native.look(track._peerConnectionId, track.id, MIN_SKIN, CONFIRM_THRESHOLD, SURE);
      if (!seen) return null;
      const skin = typeof seen.skin === "number" ? seen.skin : 0;
      const confirm = typeof seen.confirm === "number" ? seen.confirm : null;
      return { score: seen.score, skin, confirm, still: seen.still ? { uri: seen.still } : null };
    },
    release: () => void native.stop().catch(() => undefined),
    note: (line) => native.note?.(line),
  };
}

let shared: CheckModel | null | undefined;

/** The app's one check, or none where the build has no module. */
export function liveCheck(): CheckModel | undefined {
  if (shared === undefined) {
    const native = requireOptionalNativeModule<NativeCheck>("LiveCheck");
    shared = native ? nativeCheck(native) : null;
  }
  return shared ?? undefined;
}
