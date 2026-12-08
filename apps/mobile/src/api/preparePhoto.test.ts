/**
 * PHOTO-PREP-1..5 (D189): photos shrink on the device before they're sent. expo-image-manipulator is the
 * recording stand-in from jest.setup.ts (src/test/imageManipulator.ts); the real decoding is checked in
 * a browser and on the phone (test-plan.md).
 */
import { boundFor, JPEG_QUALITY, jpegName, LONG_EDGE, MIN_SHORT_SIDE, preparePhoto } from "@/api/preparePhoto";
import { manipulations } from "@/test/imageManipulator";

declare const __dirname: string;
const { readFileSync } = require("fs") as { readFileSync: (path: string, encoding: "utf8") => string };

beforeEach(() => {
  manipulations.length = 0;
});

test("PHOTO-PREP-1: the box is 1600 on the long side, more only to keep a very wide photo 320 high", () => {
  expect(boundFor(4080, 3072)).toBe(1600); // a Pixel's 12.5 MP photo, either way round
  expect(boundFor(3072, 4080)).toBe(1600);
  expect(boundFor(8160, 6144)).toBe(1600); // 50 MP
  expect(boundFor(undefined, undefined)).toBe(1600); // the picker didn't say
  expect(boundFor(0, 0)).toBe(1600);
  expect(boundFor(800, 600)).toBe(1600); // smaller already: the loader never enlarges
  expect(boundFor(5000, 1000)).toBe(1600); // exactly 320 high at 1600
  expect(boundFor(12000, 2000)).toBe(1920); // a panorama keeps 320 px of height
  expect(boundFor(2000, 12000)).toBe(1920);
  expect(boundFor(20000, 300)).toBe(20000); // under 320 high already: not shrunk at all
});

test("PHOTO-PREP-2: a picked photo is decoded into the box, saved as a JPEG and let go", async () => {
  const out = await preparePhoto({ uri: "file:///DCIM/PXL_1.jpg", mimeType: "image/jpeg", fileName: "PXL_1.jpg", width: 8160, height: 6144 });
  expect(manipulations).toHaveLength(1);
  expect(manipulations[0]).toMatchObject({
    uri: "file:///DCIM/PXL_1.jpg",
    options: { maxWidth: 1600, maxHeight: 1600 },
    saved: { compress: 0.85, format: "jpeg" },
    released: 2, // the rendered image and the context
  });
  expect(out).toMatchObject({ uri: "file:///cache/ImageManipulator/1.jpg", mimeType: "image/jpeg", fileName: "PXL_1.jpg" });
  // A HEIC photo (iPhones, some Android phones; the server takes JPEG, PNG and WebP) leaves as a JPEG too.
  const heic = await preparePhoto({ uri: "file:///DCIM/IMG_2.heic", mimeType: "image/heic", fileName: "IMG_2.heic" });
  expect(heic).toMatchObject({ uri: "file:///cache/ImageManipulator/2.jpg", mimeType: "image/jpeg", fileName: "IMG_2.jpg" });
  expect(manipulations[1]?.options).toEqual({ maxWidth: 1600, maxHeight: 1600 }); // no size from the picker
});

test("PHOTO-PREP-3: whatever was picked, the name ends in .jpg", () => {
  expect(jpegName("PXL_1.heic")).toBe("PXL_1.jpg");
  expect(jpegName("photo.PNG")).toBe("photo.jpg");
  expect(jpegName("my.holiday.webp")).toBe("my.holiday.jpg");
  expect(jpegName("noext")).toBe("noext.jpg");
  expect(jpegName(null)).toBe("photo.jpg");
  expect(jpegName("")).toBe("photo.jpg");
  expect(jpegName(".jpg")).toBe("photo.jpg");
});

test("PHOTO-PREP-4: a photo that can't be decoded goes as picked (the server still checks it), and is let go", async () => {
  const picked = { uri: "file:///DCIM/broken.heic", mimeType: "image/heic", fileName: "broken.heic", width: 4000, height: 3000 };
  expect(await preparePhoto(picked)).toBe(picked);
  expect(manipulations).toHaveLength(1);
  expect(manipulations[0]?.saved).toBeUndefined();
  expect(manipulations[0]?.released).toBe(1); // the context
});

test("PHOTO-PREP-5: the numbers stay tied to the server's (images.py, config.py)", () => {
  const app = `${__dirname}/../../../api/app`;
  const images = readFileSync(`${app}/modules/media/images.py`, "utf8");
  const config = readFileSync(`${app}/config.py`, "utf8");
  const large = Number(/"large": (\d+)/.exec(images)?.[1]);
  const minSide = Number(/photo_min_side: int = Field\(default=(\d+)/.exec(config)?.[1]);
  expect(large).toBe(1080);
  expect(minSide).toBe(300);
  expect(LONG_EDGE).toBeGreaterThanOrEqual(large * 1.25); // room for the server's own resampling
  expect(LONG_EDGE).toBeLessThanOrEqual(large * 2); // and not much more than it keeps
  expect(MIN_SHORT_SIDE).toBeGreaterThan(minSide);
  expect(JPEG_QUALITY).toBeGreaterThanOrEqual(0.8);
});
