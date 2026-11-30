/**
 * CHECK-UPLOAD-1 (stage 29c-29d, D168, D171): the check's flag sends its score and stills as a
 * form: the web app's stills as files from Blobs, a phone's from their addresses in the cache.
 */
import type { Api } from "@/api/client";
import { liveApi } from "@/api/live";

type Part = [string, unknown, string | undefined];

class RecordingForm {
  parts: Part[] = [];
  append(name: string, value: unknown, filename?: string) {
    this.parts.push([name, value, filename]);
  }
}

const realFormData = globalThis.FormData;
beforeEach(() => {
  (globalThis as unknown as { FormData: unknown }).FormData = RecordingForm;
});
afterEach(() => {
  globalThis.FormData = realFormData;
});

test("CHECK-UPLOAD-1: the score and each still, web or phone", async () => {
  let sent: { body?: unknown; bodySerializer?: (b: unknown) => unknown; params?: unknown } = {};
  const api = {
    POST: jest.fn(async (_path: string, options: typeof sent) => {
      sent = options;
      return { data: { outcome: "warned" }, error: undefined, response: { ok: true } };
    }),
  } as unknown as Api;
  const blob = new Blob(["web still"], { type: "image/jpeg" });
  const out = await liveApi(api).flag("call-1", 0.93, [blob, { uri: "file:///cache/live-check/still-2.jpg" }]);
  expect(out).toEqual({ outcome: "warned" });
  expect((api.POST as jest.Mock).mock.calls[0]?.[0]).toBe("/v1/calls/{call_id}/flag");
  expect(sent.params).toEqual({ path: { call_id: "call-1" } });
  const form = sent.body as RecordingForm;
  expect(form).toBeInstanceOf(RecordingForm);
  expect(sent.bodySerializer?.(form)).toBe(form); // sent as the form itself (multipart)
  expect(form.parts).toEqual([
    ["score", "0.93", undefined],
    ["frames", blob, "frame-1.jpg"],
    ["frames", { uri: "file:///cache/live-check/still-2.jpg", name: "frame-2.jpg", type: "image/jpeg" }, undefined],
  ]);
  expect(form.parts[1]?.[1]).toBe(blob); // the very Blob (toEqual can't tell Blobs apart)
});
