/**
 * Live's calls kept out of screenshots and screen recordings in the Android app (T38, D179).
 *
 * While the other person's video is on screen, the app's window carries Android's FLAG_SECURE
 * (modules/live-check's `protectScreen`): screenshots and screen recordings of the app come out
 * black, and the recent-apps preview is blank. It can't stop another camera, and the web app has
 * no such switch (browsers don't offer one), so the Live rules still say the other person could
 * record. Expo Go and builds from before the switch have none: then calls go on as before.
 */
import { requireOptionalNativeModule } from "expo";
import { useEffect } from "react";

export type ProtectScreen = (on: boolean) => Promise<unknown>;

/** The part of modules/live-check/android/.../LiveCheckModule.kt this needs. */
type NativeGuard = { protectScreen?: ProtectScreen };

/** The Android module's switch, or none (the web app, Expo Go, builds from before it). */
export function nativeProtectScreen(): ProtectScreen | undefined {
  const native = requireOptionalNativeModule<NativeGuard>("LiveCheck");
  return native?.protectScreen?.bind(native);
}

/** The window protected while `on` is true, and released when it turns false or the screen goes. */
export function useScreenGuard(on: boolean, protect: ProtectScreen | undefined): void {
  useEffect(() => {
    if (!on || !protect) return;
    void protect(true).catch(() => undefined);
    return () => void protect(false).catch(() => undefined);
  }, [on, protect]);
}
