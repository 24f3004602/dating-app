/**
 * expo-image-manipulator for Jest (D189): no native module, so a stand-in that records each photo's
 * decode box, save options and releases. A photo whose address has "broken" in it fails to load, as a
 * file Android can't decode would. jest.setup.ts installs it; tests read `manipulations`.
 */
export type Manipulation = {
  uri: string;
  options?: { maxWidth?: number; maxHeight?: number };
  saved?: { compress?: number; format?: string };
  released: number;
};

export const manipulations: Manipulation[] = [];

export function fakeImageManipulator() {
  return {
    SaveFormat: { JPEG: "jpeg", PNG: "png", WEBP: "webp" },
    ImageManipulator: {
      manipulate(uri: string, options?: { maxWidth?: number; maxHeight?: number }) {
        const m: Manipulation = { uri, options, released: 0 };
        manipulations.push(m);
        const n = manipulations.length;
        return {
          async renderAsync() {
            if (uri.includes("broken")) throw new Error("Loading bitmap failed");
            return {
              width: options?.maxWidth ?? 1600,
              height: Math.round((options?.maxHeight ?? 1600) * 0.75),
              async saveAsync(saved: { compress?: number; format?: string }) {
                m.saved = saved;
                return { uri: `file:///cache/ImageManipulator/${n}.jpg`, width: options?.maxWidth ?? 1600, height: 1200 };
              },
              release() {
                m.released += 1;
              },
            };
          },
          release() {
            m.released += 1;
          },
        };
      },
    },
  };
}
