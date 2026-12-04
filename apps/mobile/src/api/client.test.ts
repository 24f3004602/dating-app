import { ApiError, createApi, unwrap } from "@/api/client";
import { messageFor } from "@/api/messages";
import { t } from "@/i18n/en";
import { fakeApi, problem } from "@/test/fakeApi";

test("sends the session token and returns data", async () => {
  const { api, calls } = fakeApi({ "GET /v1/me": () => ({ status: 200, body: { id: "u1" } }) }, { value: "tok123" });
  const me = await unwrap(api.GET("/v1/me"));
  expect(me).toEqual({ id: "u1" });
  expect(calls[0]?.headers.get("authorization")).toBe("Bearer tok123");
});

test("no token, no authorization header", async () => {
  const { api, calls } = fakeApi({ "GET /v1/areas": () => ({ status: 200, body: [] }) });
  await unwrap(api.GET("/v1/areas"));
  expect(calls[0]?.headers.get("authorization")).toBeNull();
});

test("problem documents become typed ApiErrors", async () => {
  const { api } = fakeApi({
    "POST /v1/auth/login": () => ({ ...problem(429, "rate_limited"), headers: { "retry-after": "42" } }),
    "POST /v1/auth/register": () =>
      problem(422, "validation_error", { errors: [{ field: "body.email", type: "value_error", message: "bad" }] }),
  });
  const limited = await unwrap(api.POST("/v1/auth/login", { body: { email: "a@b.co", password: "x" } })).catch((e) => e);
  expect(limited).toBeInstanceOf(ApiError);
  expect(limited.status).toBe(429);
  expect(limited.retryAfter).toBe(42);
  expect(messageFor(limited)).toBe(t.common.tooMany);

  const invalid = await unwrap(
    api.POST("/v1/auth/register", {
      body: { email: "x", password: "y", birthdate: "1990-01-01", consents: { terms: "a", privacy: "b" } },
    }),
  ).catch((e) => e);
  expect(invalid.code).toBe("validation_error");
  expect(invalid.fieldErrors[0].field).toBe("body.email");
});

test("DOC-VER-APP-1: consent_required carries the server's current versions, if they look like versions", async () => {
  const body = { email: "a@b.co", password: "x", birthdate: "1990-01-01", consents: { terms: "old", privacy: "old" } };
  const now = { terms: "beta-2026-11-25", privacy: "beta-2026-11-25" };
  const cases: [string, unknown, unknown][] = [
    ["consent_required", now, now],
    ["consent_required", { terms: "beta-2026-11-25" }, null], // half a pair
    ["consent_required", { terms: "<b>x</b>", privacy: "beta-2026-11-25" }, null], // not a version
    ["consent_required", "beta-2026-11-25", null],
    ["validation_error", now, null], // another code's field means nothing here
  ];
  for (const [code, required, expected] of cases) {
    const { api } = fakeApi({ "POST /v1/auth/register": () => problem(422, code, { required }) });
    const err = await unwrap(api.POST("/v1/auth/register", { body })).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.requiredVersions).toEqual(expected);
  }
});

test("a 401 with a session forgets it", async () => {
  const token = { value: "expired" };
  const { api, onUnauthorized } = fakeApi({ "GET /v1/me": () => problem(401, "unauthenticated") }, token);
  await expect(unwrap(api.GET("/v1/me"))).rejects.toMatchObject({ status: 401 });
  expect(onUnauthorized).toHaveBeenCalledTimes(1);
});

test("WEB-SESS-APP-2: the web app's client sends the cookie, asks for it at sign-in, and never a token", async () => {
  let signedIn = true;
  const { api, calls, onUnauthorized } = fakeApi(
    {
      "POST /v1/auth/login": () => ({ status: 200, body: { token: null } }),
      "GET /v1/me": () => problem(401, "unauthenticated"),
    },
    { value: null },
    { cookies: true, hasSession: () => signedIn },
  );
  await unwrap(api.POST("/v1/auth/login", { body: { email: "a@b.co", password: "x" } }));
  expect(calls[0]?.credentials).toBe("include");
  expect(calls[0]?.headers.get("x-session-cookie")).toBe("persistent");
  expect(calls[0]?.headers.get("authorization")).toBeNull();
  await expect(unwrap(api.GET("/v1/me"))).rejects.toMatchObject({ status: 401 });
  expect(calls[1]?.credentials).toBe("include");
  expect(calls[1]?.headers.get("x-session-cookie")).toBeNull();
  expect(onUnauthorized).toHaveBeenCalledTimes(1); // the cookie's session ended: back to sign-in
  signedIn = false;
  await expect(unwrap(api.GET("/v1/me"))).rejects.toMatchObject({ status: 401 });
  expect(onUnauthorized).toHaveBeenCalledTimes(1); // already signed out: nothing to forget
});

test("the phone app's client sends no cookies and never asks for one", async () => {
  const { api, calls } = fakeApi({ "POST /v1/auth/login": () => ({ status: 200, body: { token: "t" } }) });
  await unwrap(api.POST("/v1/auth/login", { body: { email: "a@b.co", password: "x" } }));
  expect(calls[0]?.credentials).not.toBe("include");
  expect(calls[0]?.headers.get("x-session-cookie")).toBeNull();
});

test("network failures are reported as such", async () => {
  const offline = createApi({
    getToken: () => null,
    onUnauthorized: jest.fn(),
    baseUrl: "http://api.test",
    fetch: (async () => {
      throw new TypeError("Network request failed");
    }) as unknown as typeof fetch,
  });
  const error = await unwrap(offline.GET("/v1/areas")).catch((e) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect(error.code).toBe("network_error");
  expect(messageFor(error)).toBe(t.common.networkError);
});

test("works with a native fetch whose responses aren't the global Response (BUG-004, found on a device)", async () => {
  // React Native's fetch on Android returns its own response objects; openapi-fetch rejects
  // any middleware result that isn't `instanceof Response`, so the app reported a network error.
  const nativeLike = (status: number, body: unknown): unknown => {
    const text = JSON.stringify(body);
    return {
      status,
      ok: status >= 200 && status < 300,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => JSON.parse(text),
      text: async () => text,
      clone: () => nativeLike(status, body),
    };
  };
  expect(nativeLike(200, {})).not.toBeInstanceOf(Response);
  const onUnauthorized = jest.fn();
  const api = createApi({
    getToken: () => "tok",
    onUnauthorized,
    baseUrl: "http://api.test",
    fetch: (async (req: Request) =>
      req.url.endsWith("/v1/me") ? nativeLike(200, { id: "u1" }) : nativeLike(401, { code: "unauthenticated" })) as unknown as typeof fetch,
  });
  await expect(unwrap(api.GET("/v1/me"))).resolves.toEqual({ id: "u1" });
  await expect(unwrap(api.GET("/v1/areas"))).rejects.toMatchObject({ status: 401, code: "unauthenticated" });
  expect(onUnauthorized).toHaveBeenCalledTimes(1); // the 401 handling still runs
});

test("server text is never shown: codes map to the app's own words", () => {
  expect(messageFor(new ApiError(422, "weak_password", "server wording"))).toBe(t.errors.weak_password);
  expect(messageFor(new ApiError(403, "account_banned"))).toBe(t.signIn.blocked);
  expect(messageFor(new ApiError(500, "something_new"))).toBe(t.common.unknownError);
});

test("APP-UPDATE-1: a code this version doesn't know but that asks for the newer app says so (D176)", () => {
  expect(messageFor(new ApiError(409, "chat_app_update"))).toBe(t.common.updateApp);
  expect(messageFor(new ApiError(409, "app_update"))).toBe(t.common.updateApp);
  expect(messageFor(new ApiError(409, "live_app_update"))).toBe(t.errors.live_app_update); // its own words first
  expect(messageFor(new ApiError(409, "app_updated_elsewhere"))).toBe(t.common.unknownError);
});

// --- Uploads on phones (D186) ------------------------------------------------------------------

/** React Native's XMLHttpRequest, as far as uploads use it. */
class FakeXhr {
  static made: FakeXhr[] = [];
  static answer: (xhr: FakeXhr) => void = () => undefined;
  method = "";
  url = "";
  headers: Record<string, string> = {};
  body: unknown = undefined;
  status = 0;
  responseText = "";
  responseHeaders: Record<string, string> = {};
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  constructor() {
    FakeXhr.made.push(this);
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  getResponseHeader(name: string) {
    return this.responseHeaders[name.toLowerCase()] ?? null;
  }
  send(body: unknown) {
    this.body = body;
    queueMicrotask(() => FakeXhr.answer(this));
  }
}

const realXhr = globalThis.XMLHttpRequest;
beforeEach(() => {
  FakeXhr.made = [];
  (globalThis as unknown as { XMLHttpRequest: unknown }).XMLHttpRequest = FakeXhr;
});
afterEach(() => {
  globalThis.XMLHttpRequest = realXhr;
});

test("CLIENT-UPLOAD-1 (D186): on a phone a file goes through XMLHttpRequest itself, with the session's token", async () => {
  FakeXhr.answer = (xhr) => {
    xhr.status = 201;
    xhr.responseText = JSON.stringify({ id: "p1" });
    xhr.onload?.();
  };
  const api = createApi({ getToken: () => "tok123", onUnauthorized: jest.fn(), baseUrl: "https://api.test/", cookies: false });
  const form = new FormData();
  const out = await api.upload<{ id: string }>("/v1/me/photos", form);
  expect(out).toEqual({ id: "p1" });
  const [xhr] = FakeXhr.made;
  expect([xhr?.method, xhr?.url]).toEqual(["POST", "https://api.test/v1/me/photos"]);
  expect(xhr?.headers).toEqual({ Authorization: "Bearer tok123" }); // and no content type: the form sets its own
  expect(xhr?.body).toBe(form);
});

test("CLIENT-UPLOAD-2 (D186): the server's problem comes back typed; a 401 with a session forgets it", async () => {
  FakeXhr.answer = (xhr) => {
    xhr.status = 422;
    xhr.responseText = JSON.stringify({ status: 422, code: "unreadable_image" });
    xhr.onload?.();
  };
  const onUnauthorized = jest.fn();
  const api = createApi({ getToken: () => "tok", onUnauthorized, baseUrl: "https://api.test", cookies: false });
  const refused = (await api.upload("/v1/me/photos", new FormData()).catch((e: unknown) => e)) as ApiError;
  expect([refused.status, refused.code]).toEqual([422, "unreadable_image"]);
  FakeXhr.answer = (xhr) => {
    xhr.status = 401;
    xhr.responseText = JSON.stringify({ status: 401, code: "unauthenticated" });
    xhr.onload?.();
  };
  await api.upload("/v1/me/photos", new FormData()).catch(() => undefined);
  expect(onUnauthorized).toHaveBeenCalledTimes(1);
});

test("CLIENT-UPLOAD-3 (D186): when it can't be sent, the phone's own words come back for the log", async () => {
  FakeXhr.answer = (xhr) => {
    xhr.responseText = "Could not retrieve file for uri file:///x.jpg";
    xhr.onerror?.();
  };
  const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
  const api = createApi({ getToken: () => "tok", onUnauthorized: jest.fn(), baseUrl: "https://api.test", cookies: false });
  const failed = (await api.upload("/v1/me/photos", new FormData()).catch((e: unknown) => e)) as ApiError;
  expect(warn).toHaveBeenCalledWith("upload failed: Could not retrieve file for uri file:///x.jpg"); // in the phone's log
  warn.mockRestore();
  expect([failed.status, failed.code, failed.message]).toEqual([0, "network_error", "Could not retrieve file for uri file:///x.jpg"]);
  expect(messageFor(failed)).toBe(t.common.networkError);
});
