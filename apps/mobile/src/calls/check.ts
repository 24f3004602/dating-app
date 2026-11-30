/**
 * Live's nudity check on phones (stage 29c, D167): not yet. The web app runs it (check.web.ts);
 * the Android app gets it with stage 29d. Until then a call viewed in the Android app isn't
 * checked, and the Live rules say the check "may" run.
 */
import type { CheckModel } from "@/calls/checkRunner";

export function liveCheck(): CheckModel | undefined {
  return undefined;
}
