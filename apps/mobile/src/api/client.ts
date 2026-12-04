import type { components, paths } from "@datingapp/api-types";
import createClient, { type Client } from "openapi-fetch";
import { Platform } from "react-native";

import { COOKIE_SESSIONS, cookieModeFor } from "@/auth/webSession";
import { API_URL } from "@/config";

export type Schemas = components["schemas"];
export type FieldError = Schemas["FieldError"];

/** An RFC 9457 problem from the API, or a local network failure (status 0). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldErrors: FieldError[];
  readonly problems: string[];
  readonly retryAfter: number | null;
  /** `deletion_scheduled`: when the account will be deleted (D083). */
  readonly purgeAfter: string | null;
  /** `consent_required`: the document versions the server asks for now (D159). */
  readonly requiredVersions: DocumentVersions | null;
  /** `second_step_required`: the ticket a code from the authenticator app finishes (D181). */
  readonly secondStep: SecondStepTicket | null;

  constructor(
    status: number,
    code: string,
    detail?: string,
    extra?: {
      errors?: FieldError[];
      problems?: string[];
      retryAfter?: number | null;
      purgeAfter?: string | null;
      requiredVersions?: DocumentVersions | null;
      secondStep?: SecondStepTicket | null;
    },
  ) {
    super(detail ?? code);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fieldErrors = extra?.errors ?? [];
    this.problems = extra?.problems ?? [];
    this.retryAfter = extra?.retryAfter ?? null;
    this.purgeAfter = extra?.purgeAfter ?? null;
    this.requiredVersions = extra?.requiredVersions ?? null;
    this.secondStep = extra?.secondStep ?? null;
  }
}

/** A sign-in waiting for its code: five minutes, five tries (D181). */
export type SecondStepTicket = { ticket: string; expiresAt: string | null };

function secondStepTicket(problem: { code?: string; ticket?: unknown; expires_at?: unknown }): SecondStepTicket | null {
  if (problem.code !== "second_step_required" || typeof problem.ticket !== "string" || problem.ticket.length < 20) return null;
  return { ticket: problem.ticket, expiresAt: typeof problem.expires_at === "string" ? problem.expires_at : null };
}

export type DocumentVersions = { terms: string; privacy: string };
const VERSION = /^[a-z0-9][a-z0-9.-]{0,31}$/;

/** The versions a `consent_required` problem names, if they look like versions (D159). */
function documentVersions(value: unknown): DocumentVersions | null {
  if (!value || typeof value !== "object") return null;
  const { terms, privacy } = value as { terms?: unknown; privacy?: unknown };
  if (typeof terms !== "string" || typeof privacy !== "string") return null;
  return VERSION.test(terms) && VERSION.test(privacy) ? { terms, privacy } : null;
}

export type Api = Client<paths> & {
  /**
   * A multipart POST (D186): a photo, the blue tick's selfie, the check's stills. Resolves to the
   * response's JSON, or throws an ApiError (a failure to send carries the phone's own error).
   */
  upload<T>(path: string, form: FormData): Promise<T>;
};

type Options = {
  getToken: () => string | null;
  /** Whether this app holds a session: the web app's lives in a cookie it can't see (D152). */
  hasSession?: () => boolean;
  onUnauthorized: () => void;
  fetch?: typeof fetch;
  baseUrl?: string;
  /** The web app: the session travels in the API's HttpOnly cookie (D152). */
  cookies?: boolean;
};

export function createApi({
  getToken, hasSession, onUnauthorized, fetch: fetchImpl, baseUrl, cookies = COOKIE_SESSIONS,
}: Options): Api {
  const client = createClient<paths>({
    baseUrl: baseUrl ?? API_URL,
    fetch: fetchImpl,
    ...(cookies ? { credentials: "include" as const } : {}),
  });
  client.use({
    onRequest({ request }) {
      const token = getToken();
      if (token) request.headers.set("Authorization", `Bearer ${token}`);
      const mode = cookieModeFor(request.method, request.url, cookies);
      if (mode) request.headers.set("X-Session-Cookie", mode);
      return request;
    },
    onResponse({ response }) {
      // A revoked or expired session: forget it so the app returns to sign-in.
      if (response.status === 401 && (getToken() || hasSession?.())) onUnauthorized();
      // Return nothing: the response is unchanged. openapi-fetch requires anything returned
      // here to be `instanceof Response`, which React Native's fetch responses are not, so
      // returning it failed every call on Android (BUG-004).
    },
  });
  // Phones send files through XMLHttpRequest itself (D186): through React Native's fetch polyfill
  // (the Request openapi-fetch builds) every file upload from the Android app failed before leaving
  // the phone, photos and the check's stills alike, with nothing to read but "Network request failed".
  const nativeUploads = !fetchImpl && Platform.OS !== "web";
  const upload = async <T,>(path: string, form: FormData): Promise<T> => {
    const url = `${(baseUrl ?? API_URL).replace(/\/$/, "")}${path}`;
    const headers: Record<string, string> = {};
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const sent = nativeUploads
      ? await xhrPost(url, headers, form)
      : await fetchPost(fetchImpl ?? fetch, url, headers, form, cookies);
    if (sent.status === 0) {
      // The phone's own words, in its log (logcat, ReactNativeJS): an upload that can't be sent says why.
      console.warn(`upload failed: ${sent.error ?? "unknown"}`);
      throw new ApiError(0, "network_error", sent.error);
    }
    if (sent.status === 401 && (getToken() || hasSession?.())) onUnauthorized();
    if (sent.status >= 400) throw problemError(sent.status, sent.retryAfter, sent.body);
    return sent.body as T;
  };
  return Object.assign(client, { upload });
}

/** What came back from an upload; status 0 when it never got an answer (`error` says why). */
type Posted = { status: number; body: unknown; retryAfter: string | null; error?: string };

function parseJson(text: string): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/** React Native's XMLHttpRequest, which sends a FormData's files from their addresses itself. */
function xhrPost(url: string, headers: Record<string, string>, form: FormData): Promise<Posted> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.onload = () =>
      resolve({ status: xhr.status, body: parseJson(xhr.responseText), retryAfter: xhr.getResponseHeader("retry-after") });
    // On a failure React Native leaves the native error's own words where the response would be.
    xhr.onerror = () =>
      resolve({ status: 0, body: null, retryAfter: null, error: String(xhr.responseText || "the upload failed").slice(0, 200) });
    xhr.ontimeout = () => resolve({ status: 0, body: null, retryAfter: null, error: "the upload timed out" });
    xhr.send(form);
  });
}

/** The browser's fetch (the web app) or a test's. */
async function fetchPost(
  fetchImpl: typeof fetch,
  url: string,
  headers: Record<string, string>,
  form: FormData,
  cookies: boolean,
): Promise<Posted> {
  try {
    const request = new Request(url, { method: "POST", headers, body: form, ...(cookies ? { credentials: "include" as const } : {}) });
    const response = await fetchImpl(request);
    return { status: response.status, body: parseJson(await response.text()), retryAfter: response.headers.get("retry-after") };
  } catch (err) {
    return { status: 0, body: null, retryAfter: null, error: err instanceof Error ? err.message : String(err) };
  }
}

type Result<T> = { data?: T; error?: unknown; response: Response };

function toApiError(response: Response, body: unknown): ApiError {
  return problemError(response.status, response.headers.get("retry-after"), body);
}

function problemError(status: number, retryAfter: string | null, body: unknown): ApiError {
  const problem = (body ?? {}) as {
    code?: string;
    detail?: string;
    errors?: FieldError[];
    problems?: string[];
    purge_after?: string;
    required?: unknown;
    ticket?: unknown;
    expires_at?: unknown;
  };
  const retry = Number(retryAfter);
  return new ApiError(status, problem.code ?? "error", problem.detail, {
    errors: problem.errors,
    problems: problem.problems,
    retryAfter: Number.isFinite(retry) && retry > 0 ? retry : null,
    purgeAfter: typeof problem.purge_after === "string" ? problem.purge_after : null,
    requiredVersions: problem.code === "consent_required" ? documentVersions(problem.required) : null,
    secondStep: secondStepTicket(problem),
  });
}

/** Resolve an openapi-fetch call to its data, or throw an ApiError. */
export async function unwrap<T>(call: Promise<Result<T>>): Promise<T> {
  let result: Result<T>;
  try {
    result = await call;
  } catch {
    throw new ApiError(0, "network_error");
  }
  if (!result.response.ok) throw toApiError(result.response, result.error);
  return result.data as T;
}
