/** LIVE-GUARD-3 (D179): the Android module's switch, where the build has one. */
import { requireOptionalNativeModule } from "expo";

import { nativeProtectScreen } from "@/calls/screenGuard";

jest.mock("expo", () => ({ requireOptionalNativeModule: jest.fn(() => null) }));
const mockedRequire = requireOptionalNativeModule as jest.Mock;

test("LIVE-GUARD-3: none without the module or on a build from before the switch; the module's own otherwise", async () => {
  expect(nativeProtectScreen()).toBeUndefined(); // the web app, Expo Go
  mockedRequire.mockReturnValueOnce({ ready: jest.fn() });
  expect(nativeProtectScreen()).toBeUndefined(); // APK 0.1.24 and older
  const native: { protectScreen: jest.Mock<Promise<boolean>, [boolean]> } = {
    protectScreen: jest.fn(async function (this: unknown, _on: boolean): Promise<boolean> {
      return this === native;
    }),
  };
  mockedRequire.mockReturnValueOnce(native);
  const protect = nativeProtectScreen();
  expect(await protect?.(true)).toBe(true); // called on the module itself
  expect(native.protectScreen).toHaveBeenCalledWith(true);
  expect(mockedRequire).toHaveBeenLastCalledWith("LiveCheck");
});

test("LIVE-GUARD-4: the app's Live uses the module's switch", () => {
  const native = { protectScreen: jest.fn(async () => true) };
  mockedRequire.mockReturnValue(native);
  jest.isolateModules(() => {
    const { platformRtc } = require("@/calls/useLiveSession") as typeof import("@/calls/useLiveSession");
    void platformRtc.protectScreen?.(true);
  });
  mockedRequire.mockReturnValue(null);
  expect(native.protectScreen).toHaveBeenCalledWith(true);
});
