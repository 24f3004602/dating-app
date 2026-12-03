/**
 * LIVE-APP-8..11 (stage 23, D123): the Live screen. The rules come first; what's in the
 * way is said plainly with the way forward (photos, privacy, the plan); Start opens the
 * camera and waits; Stop turns it off; a phone build without WebRTC says where calls work.
 */
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { useEffect } from "react";

import { useAuth } from "@/auth/AuthProvider";
import type { CheckModel } from "@/calls/checkRunner";
import type { IceConfig, LinkState, StreamLike } from "@/calls/peer";
import type { LiveRtc } from "@/calls/session";
import { BRAND } from "@/config";
import { fill, t } from "@/i18n/en";
import { dateForPeople } from "@/i18n/time";
import { clock, LiveScreen } from "@/screens/live";
import { fakeApi, problem } from "@/test/fakeApi";
import { renderWithApp } from "@/test/render";

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock("expo-router", () => {
  const { useEffect: effect } = jest.requireActual<typeof import("react")>("react");
  return {
    ...require("@/test/expoRouter").expoRouterInPlace(),
    useRouter: () => mockRouter,
    // No navigator in screen tests: the screen is focused while mounted.
    useFocusEffect: (run: () => void | (() => void)) => effect(run, [run]),
  };
});
beforeEach(() => jest.clearAllMocks());

function SignedIn({ children }: { children: React.ReactNode }) {
  const { signIn, status } = useAuth();
  useEffect(() => {
    void signIn("member-token");
  }, [signIn]);
  return <>{status === "signedIn" ? children : null}</>;
}

const live = (over: Record<string, unknown> = {}) => ({
  status: 200,
  body: {
    available: true, ready: "ok", rules_version: "2026-11", rules_accepted: true,
    free_calls: 5, free_calls_left: 4, free_call_seconds: 60, plan: false, plan_call_seconds: 600,
    waiting: false, call: null, lgbtq_labels: false, lgbtq_only: false, check_warned_at: null, check_hold: false, check: false,
    ...over,
  },
}); // prettier-ignore

function fakeRtc(): LiveRtc & { stopped: string[] } {
  const stopped: string[] = [];
  const stream: StreamLike = { getTracks: () => [{ kind: "video", enabled: true, stop: () => stopped.push("video") }] };
  return {
    stopped,
    openCamera: jest.fn(async () => stream),
    link: jest.fn((_ice: IceConfig) => {
      throw new Error("not in this test");
    }),
  };
}

test("LIVE-APP-8: the rules come first, then Start", async () => {
  let accepted = false;
  const { api, calls } = fakeApi({
    "GET /v1/live": () => live(accepted ? {} : { ready: "rules", rules_accepted: false }),
    "PUT /v1/live/rules": () => {
      accepted = true;
      return live();
    },
  });
  await renderWithApp(<SignedIn><LiveScreen rtc={fakeRtc()} /></SignedIn>, api);
  expect(await screen.findByRole("heading", { name: t.live.rulesTitle })).toBeTruthy();
  expect(screen.queryByText(`7. ${t.live.checkRule}`)).toBeNull(); // the server doesn't run the check
  for (const rule of t.live.rules) expect(screen.getByText(new RegExp(rule.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))).toBeTruthy();
  expect(screen.queryByRole("button", { name: t.live.start })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: t.live.agree }));
  expect(await screen.findByRole("button", { name: t.live.start })).toBeTruthy();
  expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ version: "2026-11", check_rule: false });
  expect(screen.getByText(fill(t.live.freeLeft, { n: 4, total: 5 }))).toBeTruthy();
  expect(screen.getByText(t.live.relayNote)).toBeTruthy();
});

test("SAFE-GUIDE-APP-4: Live's lobby leads to the safety guide", async () => {
  const { api } = fakeApi({ "GET /v1/live": () => live() });
  await renderWithApp(<SignedIn><LiveScreen rtc={fakeRtc()} /></SignedIn>, api);
  await fireEvent.press(await screen.findByRole("button", { name: t.safetyGuide.open }));
  expect(mockRouter.push).toHaveBeenCalledWith("/safety/guide");
});

test("LIVE-APP-9: what's in the way, with the way forward", async () => {
  const plan = fill(t.plan.name, { brand: BRAND });
  const { api } = fakeApi({ "GET /v1/live": () => live({ ready: "no_calls_left", free_calls_left: 0 }) });
  await renderWithApp(<SignedIn><LiveScreen rtc={fakeRtc()} /></SignedIn>, api);
  expect(await screen.findByText(fill(t.live.freeNone, { total: 5 }))).toBeTruthy();
  expect(screen.getByText(fill(t.live.problems.live_no_calls_left, { plan }))).toBeTruthy();
  expect(screen.queryByRole("button", { name: t.live.start })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: fill(t.live.seePlan, { plan }) }));
  expect(mockRouter.push).toHaveBeenCalledWith("/plan");
});

test.each([
  ["profile_incomplete", t.live.problems.live_profile_incomplete, t.live.toPhotos, "/photos"],
  ["paused", t.live.problems.live_paused, t.live.toPrivacy, "/privacy"],
])("LIVE-APP-9b: %s says so and leads there", async (ready, text, button, path) => {
  const { api } = fakeApi({ "GET /v1/live": () => live({ ready }) });
  await renderWithApp(<SignedIn><LiveScreen rtc={fakeRtc()} /></SignedIn>, api);
  expect(await screen.findByText(text)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: button }));
  expect(mockRouter.push).toHaveBeenCalledWith(path);
});

test("LIVE-APP-10: Start turns the camera on and waits; Stop turns it off and leaves the queue", async () => {
  const rtc = fakeRtc();
  const { api, calls } = fakeApi({
    "GET /v1/live": () => live(),
    "POST /v1/live/queue": () => ({ status: 200, body: { state: "waiting", call: null, retry_after_s: 4 } }),
    "DELETE /v1/live/queue": () => ({ status: 204 }),
  });
  await renderWithApp(<SignedIn><LiveScreen rtc={rtc} /></SignedIn>, api);
  await fireEvent.press(await screen.findByRole("button", { name: t.live.start }));
  expect(await screen.findByText(t.live.searching)).toBeTruthy();
  expect(screen.getByLabelText(t.live.you)).toBeTruthy();
  const joined = calls.find((c) => c.path === "/v1/live/queue" && c.method === "POST");
  expect((joined?.body as { client_id: string }).client_id).toMatch(/^[0-9a-f-]{36}$/);
  await fireEvent.press(screen.getByRole("button", { name: t.live.stop }));
  await waitFor(() => expect(calls.some((c) => c.method === "DELETE" && c.path === "/v1/live/queue")).toBe(true));
  expect(rtc.stopped).toEqual(["video"]);
  expect(await screen.findByRole("button", { name: t.live.start })).toBeTruthy();
});

test("LIVE-LGBTQ-APP-1 (D161): members with a label can choose the LGBTQ+ space, and the server's answer shows", async () => {
  let inSpace = false;
  const { api, calls } = fakeApi({
    "GET /v1/live": () => live({ lgbtq_labels: true, lgbtq_only: inSpace }),
    "PUT /v1/live/settings": (req) => {
      inSpace = (req.body as { lgbtq_only: boolean }).lgbtq_only;
      return live({ lgbtq_labels: true, lgbtq_only: inSpace });
    },
    "POST /v1/live/queue": () => ({ status: 200, body: { state: "waiting", call: null, retry_after_s: 4 } }),
    "DELETE /v1/live/queue": () => ({ status: 204 }),
  });
  await renderWithApp(<SignedIn><LiveScreen rtc={fakeRtc()} /></SignedIn>, api);
  const toggle = await screen.findByRole("switch", { name: t.live.space, checked: false });
  expect(screen.getByText(t.live.spaceHint)).toBeTruthy();
  await fireEvent(toggle, "valueChange", true);
  expect(await screen.findByRole("switch", { name: t.live.space, checked: true })).toBeTruthy();
  expect(calls.filter((c) => c.method === "PUT").map((c) => c.body)).toEqual([{ lgbtq_only: true }]);
  // Waiting in the space says so.
  await fireEvent.press(screen.getByRole("button", { name: t.live.start }));
  expect(await screen.findByText(t.live.searchingSpaceHint)).toBeTruthy();
  expect(screen.queryByText(t.live.searchingHint)).toBeNull();
});

test("LIVE-LGBTQ-APP-2 (D161): without a label there's no switch, and a refusal says why", async () => {
  const { api } = fakeApi({ "GET /v1/live": () => live() });
  await renderWithApp(<SignedIn><LiveScreen rtc={fakeRtc()} /></SignedIn>, api);
  expect(await screen.findByRole("button", { name: t.live.start })).toBeTruthy();
  expect(screen.queryByRole("switch", { name: t.live.space })).toBeNull();
  expect(screen.queryByText(t.live.spaceHint)).toBeNull();
  await screen.unmount();

  // The label was removed on another device: the server refuses, and the screen says why.
  const { api: stale } = fakeApi({
    "GET /v1/live": () => live({ lgbtq_labels: true }),
    "PUT /v1/live/settings": () => problem(409, "live_labels_required"),
  });
  await renderWithApp(<SignedIn><LiveScreen rtc={fakeRtc()} /></SignedIn>, stale);
  await fireEvent(await screen.findByRole("switch", { name: t.live.space }), "valueChange", true);
  expect(await screen.findByText(t.live.problems.live_labels_required)).toBeTruthy();
});

test("LIVE-APP-11: a phone build without WebRTC says calls work in the web app", async () => {
  const { api } = fakeApi({ "GET /v1/live": () => live() });
  await renderWithApp(<SignedIn><LiveScreen /></SignedIn>, api);
  expect(await screen.findByText(t.live.webOnly)).toBeTruthy();
  expect(screen.queryByRole("button", { name: t.live.start })).toBeNull();
});

test("the time left reads as minutes and seconds, never below zero", () => {
  expect(clock(60_000)).toBe("1:00");
  expect(clock(41_200)).toBe("0:42");
  expect(clock(-5)).toBe("0:00");
});

test("LIVE-APP-15: mute and camera off while waiting; after a free call's minute runs out, the plan is offered", async () => {
  const plan = fill(t.plan.name, { brand: BRAND });
  const link = { state: "new", remote: null, offer: jest.fn(), answer: jest.fn(), accept: jest.fn(), onChange: () => () => undefined, close: jest.fn() };
  const rtc: LiveRtc = { ...fakeRtc(), link: jest.fn(() => link as never) };
  const call = {
    id: "c1", role: "answerer", client_id: "", state: "connecting", peer: { user_id: "u2", display_name: "Rohan", age: 27 },
    limit_s: 60, free: true, offer_sdp: null, answer_sdp: null, connected_at: null, ends_at: null, ended_at: null,
    end_reason: null, server_now: new Date().toISOString(), checked: true, warned: false,
  }; // prettier-ignore
  let paired = false;
  const { api } = fakeApi({
    "GET /v1/live": () => live(),
    "POST /v1/live/queue": (req) =>
      paired
        ? { status: 200, body: { state: "paired", call: { ...call, client_id: (req.body as { client_id: string }).client_id }, retry_after_s: 0 } }
        : { status: 200, body: { state: "waiting", call: null, retry_after_s: 4 } },
    "POST /v1/calls/c1/ice": () => ({ status: 200, body: { policy: "all", servers: [], ttl_s: 150 } }),
    "GET /v1/calls/c1": () => ({
      status: 200,
      body: { ...call, state: "ended", end_reason: "limit", connected_at: call.server_now, ended_at: call.server_now },
    }),
  });
  await renderWithApp(<SignedIn><LiveScreen rtc={rtc} /></SignedIn>, api);
  await fireEvent.press(await screen.findByRole("button", { name: t.live.start }));
  expect(await screen.findByText(t.live.searching)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: t.live.mute }));
  expect(screen.getByRole("button", { name: t.live.unmute })).toBeTruthy();
  expect(screen.getByText(t.live.yourMicOff)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: t.live.cameraOff }));
  expect(screen.getByText(t.live.yourCameraOff)).toBeTruthy();

  paired = true;
  await fireEvent.press(screen.getByRole("button", { name: t.live.stop }));
  await fireEvent.press(await screen.findByRole("button", { name: t.live.start }));
  expect(await screen.findByText(fill(t.live.longer, { plan, minutes: 10 }))).toBeTruthy();
  expect(screen.getByText(new RegExp(t.live.timeUp))).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: fill(t.live.seePlan, { plan }) }));
  expect(mockRouter.push).toHaveBeenCalledWith("/plan");
});

// --- Live's nudity check (stage 29c, D167) ---------------------------------------------------

test("LIVE-CHECK-APP-5: while the server runs the check, the rules say so and its version is accepted", async () => {
  let accepted = false;
  const checked = { check: true, rules_version: "2026-12" };
  const { api, calls } = fakeApi({
    "GET /v1/live": () => live(accepted ? checked : { ...checked, ready: "rules", rules_accepted: false }),
    "PUT /v1/live/rules": () => {
      accepted = true;
      return live(checked);
    },
  });
  await renderWithApp(<SignedIn><LiveScreen rtc={fakeRtc()} /></SignedIn>, api);
  expect(await screen.findByText(`${t.live.rules.length + 1}. ${t.live.checkRule}`)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: t.live.agree }));
  expect(await screen.findByRole("button", { name: t.live.start })).toBeTruthy();
  expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ version: "2026-12", check_rule: true }); // it showed the rule
});

const WARNED_AT = "2026-11-30T09:00:00Z";

test("LIVE-CHECK-APP-6: Live's screen says why it's paused after the check fired again", async () => {
  const { api } = fakeApi({ "GET /v1/live": () => live({ ready: "on_hold", check_hold: true, check_warned_at: WARNED_AT }) });
  await renderWithApp(<SignedIn><LiveScreen rtc={fakeRtc()} /></SignedIn>, api);
  expect(await screen.findByText(t.live.problems.check_hold)).toBeTruthy();
  expect(screen.queryByText(t.live.problems.live_on_hold)).toBeNull();
  expect(screen.queryByText(fill(t.live.checkWarned, { date: dateForPeople(WARNED_AT) }))).toBeNull(); // the hold says it all
  expect(screen.queryByRole("button", { name: t.live.start })).toBeNull();
});

test("LIVE-CHECK-APP-6b: Live's screen says when the check last warned you", async () => {
  const { api } = fakeApi({ "GET /v1/live": () => live({ check_warned_at: WARNED_AT }) });
  await renderWithApp(<SignedIn><LiveScreen rtc={fakeRtc()} /></SignedIn>, api);
  expect(await screen.findByText(fill(t.live.checkWarned, { date: dateForPeople(WARNED_AT) }))).toBeTruthy();
  expect(screen.getByRole("button", { name: t.live.start })).toBeTruthy();
});

const CALL = {
  id: "c1", role: "answerer", client_id: "", state: "connecting", peer: { user_id: "u2", display_name: "Rohan", age: 27 },
  limit_s: 60, free: true, offer_sdp: "v=0 offer", answer_sdp: null, connected_at: null, ends_at: null, ended_at: null,
  end_reason: null, server_now: new Date().toISOString(), checked: true, warned: false,
}; // prettier-ignore

/** A link that connects at once, showing their video. */
function connectingRtc(check?: CheckModel): LiveRtc {
  return {
    ...fakeRtc(),
    check,
    link: jest.fn(() => {
      const listeners = new Set<() => void>();
      const link = {
        state: "new" as LinkState, remote: null as StreamLike | null, offer: jest.fn(), accept: jest.fn(),
        answer: jest.fn(async () => "v=0 answer"), close: jest.fn(),
        onChange: (l: () => void) => {
          listeners.add(l);
          return () => listeners.delete(l);
        },
      }; // prettier-ignore
      setTimeout(() => {
        link.state = "connected";
        link.remote = { getTracks: () => [] };
        listeners.forEach((l) => l());
      }, 0);
      return link as never;
    }),
  };
}

/** One call that connects; `over` is how the server sends the call once it's live. */
function oneCall(over: Record<string, unknown>, routes: Parameters<typeof fakeApi>[0] = {}) {
  const liveCall = { ...CALL, state: "live", connected_at: CALL.server_now, ends_at: new Date(Date.now() + 60_000).toISOString(), ...over };
  let connected = false;
  return fakeApi({
    "GET /v1/live": () => live({ check: true, rules_version: "2026-12" }),
    "POST /v1/live/queue": (req) => ({
      status: 200,
      body: { state: "paired", call: { ...CALL, client_id: (req.body as { client_id: string }).client_id }, retry_after_s: 0 },
    }),
    "POST /v1/calls/c1/ice": () => ({ status: 200, body: { policy: "all", servers: [], ttl_s: 150 } }),
    "GET /v1/calls/c1": () => ({ status: 200, body: connected ? liveCall : CALL }),
    "PUT /v1/calls/c1/answer": () => ({ status: 200, body: CALL }),
    "POST /v1/calls/c1/connected": () => {
      connected = true;
      return { status: 200, body: liveCall };
    },
    "POST /v1/calls/c1/end": () => ({ status: 200, body: { ...liveCall, state: "ended", end_reason: "hangup", ended_at: CALL.server_now } }),
    ...routes,
  });
}

test("LIVE-CHECK-APP-7: when the check fires their video is covered with its own words, even once shown; you can still choose to see it", async () => {
  let nude = false;
  const check: CheckModel = {
    ready: jest.fn(async () => undefined),
    look: jest.fn(async () => (nude ? { score: 0.95, skin: 0.4, confirm: 0.93, still: new Blob(["still"], { type: "image/jpeg" }) } : { score: 0.01, skin: 0.4, confirm: null, still: null })),
  };
  const liveCall = { ...CALL, state: "live", connected_at: CALL.server_now, ends_at: new Date(Date.now() + 60_000).toISOString() };
  const { api, calls } = oneCall({}, {
    "POST /v1/calls/c1/flag": () => ({ status: 200, body: { outcome: "warned", call: liveCall } }),
  });
  await renderWithApp(<SignedIn><LiveScreen rtc={connectingRtc(check)} /></SignedIn>, api);
  await fireEvent.press(await screen.findByRole("button", { name: t.live.start }));
  expect(check.ready).toHaveBeenCalled(); // loaded while waiting: the server runs the check
  await fireEvent.press(await screen.findByRole("button", { name: t.live.show }, { timeout: 5000 }));
  expect(screen.queryByText(fill(t.live.hidden, { name: "Rohan" }))).toBeNull(); // you chose to see it
  nude = true;
  expect(await screen.findByText(fill(t.live.checkCovered, { name: "Rohan" }), undefined, { timeout: 5000 })).toBeTruthy();
  expect(screen.queryByText(fill(t.live.hidden, { name: "Rohan" }))).toBeNull();
  expect(await screen.findByText(fill(t.live.checkToldThem, { name: "Rohan" }))).toBeTruthy();
  expect(calls.filter((c) => c.path === "/v1/calls/c1/flag")).toHaveLength(1);
  await fireEvent.press(screen.getByRole("button", { name: t.live.showAnyway }));
  expect(screen.queryByText(fill(t.live.checkCovered, { name: "Rohan" }))).toBeNull();
  expect(screen.queryByText(fill(t.live.hidden, { name: "Rohan" }))).toBeNull(); // shown: you chose
  await fireEvent.press(screen.getByRole("button", { name: t.live.end }));
});

test("LIVE-CHECK-APP-8: the person the check fired on is told on their own stage", async () => {
  const { api } = oneCall({ warned: true });
  await renderWithApp(<SignedIn><LiveScreen rtc={connectingRtc()} /></SignedIn>, api);
  await fireEvent.press(await screen.findByRole("button", { name: t.live.start }));
  expect(await screen.findByText(fill(t.live.youWereWarned, { name: "Rohan" }), undefined, { timeout: 5000 })).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: t.live.end }));
});

// --- Screenshots and screen recordings (T38, D179) -------------------------------------------

test("LIVE-GUARD-1: the window is protected while their video is on screen, and only then", async () => {
  const protectScreen = jest.fn(async (_on: boolean) => true);
  const { api } = oneCall({});
  await renderWithApp(<SignedIn><LiveScreen rtc={{ ...connectingRtc(), protectScreen }} /></SignedIn>, api);
  await fireEvent.press(await screen.findByRole("button", { name: t.live.start }));
  await screen.findByRole("button", { name: t.live.show }, { timeout: 5000 }); // their video, covered
  expect(protectScreen.mock.calls).toEqual([[true]]); // not in the lobby or while waiting
  await fireEvent.press(screen.getByRole("button", { name: t.live.end }));
  await waitFor(() => expect(protectScreen.mock.calls).toEqual([[true], [false]]));
});

test("LIVE-GUARD-1b: protected while connecting too: their video can arrive before the call counts as live", async () => {
  const protectScreen = jest.fn(async (_on: boolean) => true);
  const link = { state: "new", remote: null, offer: jest.fn(), answer: jest.fn(async () => "v=0 answer"), accept: jest.fn(), onChange: () => () => undefined, close: jest.fn() };
  const { api } = oneCall({});
  await renderWithApp(<SignedIn><LiveScreen rtc={{ ...fakeRtc(), link: jest.fn(() => link as never), protectScreen }} /></SignedIn>, api);
  await fireEvent.press(await screen.findByRole("button", { name: t.live.start }));
  expect(await screen.findByText(fill(t.live.connecting, { name: "Rohan" }), undefined, { timeout: 5000 })).toBeTruthy();
  expect(protectScreen.mock.calls).toEqual([[true]]);
  await fireEvent.press(screen.getByRole("button", { name: t.live.end }));
  await waitFor(() => expect(protectScreen.mock.calls).toEqual([[true], [false]]));
});

test("LIVE-GUARD-2: a switch that fails never stops the call", async () => {
  const protectScreen = jest.fn(async (_on: boolean) => {
    throw new Error("no window");
  });
  const { api } = oneCall({});
  await renderWithApp(<SignedIn><LiveScreen rtc={{ ...connectingRtc(), protectScreen }} /></SignedIn>, api);
  await fireEvent.press(await screen.findByRole("button", { name: t.live.start }));
  await fireEvent.press(await screen.findByRole("button", { name: t.live.show }, { timeout: 5000 }));
  expect(screen.queryByText(fill(t.live.hidden, { name: "Rohan" }))).toBeNull();
  expect(protectScreen).toHaveBeenCalledWith(true);
  await fireEvent.press(screen.getByRole("button", { name: t.live.end }));
});
