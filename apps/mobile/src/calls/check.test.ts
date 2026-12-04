/**
 * CHECK-NATIVE-1..3 (stage 29d, D171): the Android check's JavaScript side. The native module looks
 * at react-native-webrtc's remote track by its peer connection and ID; a still comes back as a file
 * address; a build without the module has no check; the call's end lets go of the track. The
 * look asks for the skin rule and the second opinion's line too; a module that doesn't report skin
 * (D172) or the second opinion (D174) never crosses them.
 */
import { AGREE, CONFIRM_THRESHOLD, MIN_SKIN, SURE } from "@/calls/checkRunner";
import { liveCheck, type NativeCheck, nativeCheck } from "@/calls/check";
import type { StreamLike } from "@/calls/peer";

jest.mock("expo", () => ({ requireOptionalNativeModule: jest.fn(() => null) }));

function native(seen: Awaited<ReturnType<NativeCheck["look"]>>): NativeCheck & { look: jest.Mock; stop: jest.Mock } {
  return { ready: jest.fn(async () => undefined), look: jest.fn(async () => seen), stop: jest.fn(async () => undefined) };
}

const remote = (tracks: { id: string; _peerConnectionId?: number }[]): StreamLike =>
  ({ getTracks: () => [], getVideoTracks: () => tracks }) as unknown as StreamLike;

test("CHECK-NATIVE-1: a look names the remote track; a still comes back as a file", async () => {
  const module = native({ score: 0.91, skin: 0.4, confirm: 0.92, still: "file:///data/cache/live-check/still-1.jpg" });
  const check = nativeCheck(module);
  const sample = await check.look(remote([{ id: "track-7", _peerConnectionId: 3 }]));
  expect(module.look).toHaveBeenCalledWith(3, "track-7", AGREE, MIN_SKIN, CONFIRM_THRESHOLD, SURE);
  expect(sample).toEqual({ score: 0.91, skin: 0.4, confirm: 0.92, still: { uri: "file:///data/cache/live-check/still-1.jpg" } });

  const plain = nativeCheck(native({ score: 0.02, skin: 0.03, confirm: null, still: null }));
  expect(await plain.look(remote([{ id: "t", _peerConnectionId: 1 }]))).toEqual({ score: 0.02, skin: 0.03, confirm: null, still: null });
  const silent = nativeCheck(native({ score: 0.97, still: null })); // an older module: no skin, no second opinion
  expect(await silent.look(remote([{ id: "t", _peerConnectionId: 1 }]))).toEqual({ score: 0.97, skin: 0, confirm: null, still: null });
  const nothing = nativeCheck(native(null)); // no picture yet
  expect(await nothing.look(remote([{ id: "t", _peerConnectionId: 1 }]))).toBeNull();
});

test("CHECK-NATIVE-2: no video track, or not a remote one, is no look; the call's end lets go", async () => {
  const module = native({ score: 0.5, still: null });
  const check = nativeCheck(module);
  expect(await check.look(remote([]))).toBeNull();
  expect(await check.look(remote([{ id: "local" }]))).toBeNull(); // a local track has no peer connection
  expect(await check.look({ getTracks: () => [] })).toBeNull();
  expect(module.look).not.toHaveBeenCalled();
  module.stop.mockRejectedValueOnce(new Error("gone"));
  check.release?.(); // a failure to let go is no error for the call
  expect(module.stop).toHaveBeenCalledTimes(1);
});

test("CHECK-NATIVE-3: a build without the module has no check", () => {
  expect(liveCheck()).toBeUndefined();
});
