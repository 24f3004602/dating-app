/**
 * TWO-STEP-APP-1..6 (stage 30c, D181): setting up two-step sign-in, turning it off and new
 * recovery codes (the password again), and the code a sign-in asks for after the password or Google.
 */
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { useEffect } from "react";
import { Linking } from "react-native";

import { ApiError, unwrap } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { BRAND } from "@/config";
import { fill, t } from "@/i18n/en";
import { SignInScreen } from "@/screens/auth";
import { groupKey, SecondStepScreen, TwoStepScreen } from "@/screens/twoStep";
import { fakeApi, problem } from "@/test/fakeApi";
import { renderWithApp } from "@/test/render";

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  Link: ({ children }: { children: unknown }) => children,
}));
beforeEach(() => jest.clearAllMocks());

const PASSWORD = "violet harbour lantern seventy";
const SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
const URI = `otpauth://totp/${BRAND}:asha%40example.com?secret=${SECRET}&issuer=${BRAND}`;
const CODES = ["k7mq-x2pd-a9hs", "b3cd-efgh-jkmn", "p2qr-stuv-wxyz", "a2b3-c4d5-e6f7", "g8h9-j2k3-m4n5",
  "p6q7-r8s9-t2u3", "v4w5-x6y7-z8a9", "b2c3-d4e5-f6g7", "h8j9-k2m3-n4p5", "q6r7-s8t9-u2v3"]; // prettier-ignore
const TICKET = "t".repeat(43);
/** Both screens show "Sign in" here (one tree for both): the second step's comes last. */
const secondStepSubmit = () => screen.getAllByRole("button", { name: t.twoStep.submit }).at(-1) as NonNullable<ReturnType<typeof screen.getByRole>>;

function SignedIn({ children }: { children: React.ReactNode }) {
  const { signIn, status } = useAuth();
  useEffect(() => {
    void signIn("member-token");
  }, [signIn]);
  return <>{status === "signedIn" ? children : null}</>;
}

const status = (over: Record<string, unknown> = {}) => ({
  status: 200,
  body: { available: true, on: false, on_since: null, recovery_codes_left: 0, ...over },
});

test("TWO-STEP-APP-1: set up with the password, the key handed to the authenticator app, a first code, then the recovery codes once", async () => {
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  let on = false;
  const { api, calls } = fakeApi({
    "GET /v1/me/two-step": () => status(on ? { on: true, on_since: "2026-12-03T09:00:00Z", recovery_codes_left: 10 } : {}),
    "POST /v1/me/two-step/setup": (req) =>
      (req.body as { password: string }).password === PASSWORD
        ? { status: 201, body: { secret: SECRET, otpauth_uri: URI, account: "asha@example.com" } }
        : problem(403, "password_incorrect"),
    "POST /v1/me/two-step/confirm": (req) => {
      if ((req.body as { code: string }).code !== "123456") return problem(400, "code_invalid");
      on = true;
      return { status: 200, body: { recovery_codes: CODES } };
    },
  });
  await renderWithApp(<SignedIn><TwoStepScreen /></SignedIn>, api);
  expect(await screen.findByText(t.twoStep.intro)).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText(t.twoStep.password), "wrong password here");
  await fireEvent.press(screen.getByRole("button", { name: t.twoStep.start }));
  expect(await screen.findByText(t.errors.password_incorrect)).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText(t.twoStep.password), PASSWORD);
  await fireEvent.press(screen.getByRole("button", { name: t.twoStep.start }));

  expect(await screen.findByText(groupKey(SECRET))).toBeTruthy();
  expect(groupKey(SECRET)).toBe("JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP");
  await fireEvent.press(screen.getByRole("button", { name: t.twoStep.openApp }));
  expect(open).toHaveBeenCalledWith(URI);
  await fireEvent.changeText(screen.getByLabelText(t.twoStep.code), "12345");
  await fireEvent.press(screen.getByRole("button", { name: t.twoStep.turnOn }));
  expect(await screen.findByText("Enter the 6-digit code.")).toBeTruthy(); // checked here first
  await fireEvent.changeText(screen.getByLabelText(t.twoStep.code), "654321");
  await fireEvent.press(screen.getByRole("button", { name: t.twoStep.turnOn }));
  expect(await screen.findByText(t.errors.code_invalid)).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText(t.twoStep.code), "123456");
  await fireEvent.press(screen.getByRole("button", { name: t.twoStep.turnOn }));

  expect(await screen.findByText(t.twoStep.codesTitle)).toBeTruthy();
  for (const code of CODES) expect(screen.getByText(code)).toBeTruthy();
  expect(screen.getByText(t.twoStep.othersSignedOut)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: t.twoStep.codesSaved }));
  expect(await screen.findByText(fill(t.twoStep.codesLeft, { n: 10 }))).toBeTruthy();
  expect(screen.queryByText(CODES[0] as string)).toBeNull(); // shown once
  expect(calls.filter((c) => c.path === "/v1/me/two-step/setup").map((c) => c.body)).toEqual([
    { password: "wrong password here" },
    { password: PASSWORD },
  ]);
});

test("TWO-STEP-APP-2: an account that signs in only with Google is pointed to Google's own", async () => {
  const { api } = fakeApi({ "GET /v1/me/two-step": () => status({ available: false }) });
  await renderWithApp(<SignedIn><TwoStepScreen /></SignedIn>, api);
  expect(await screen.findByText(t.twoStep.googleOnly)).toBeTruthy();
  expect(screen.queryByLabelText(t.twoStep.password)).toBeNull();
  expect(screen.queryByRole("button", { name: t.twoStep.start })).toBeNull();
});

test("TWO-STEP-APP-3: when it's on, new recovery codes and turning it off ask for the password", async () => {
  let on = true;
  const { api, calls } = fakeApi({
    "GET /v1/me/two-step": () => status(on ? { on: true, on_since: "2026-12-03T09:00:00Z", recovery_codes_left: 2 } : {}),
    "POST /v1/me/two-step/recovery-codes": () => ({ status: 200, body: { recovery_codes: CODES } }),
    "POST /v1/me/two-step/off": () => {
      on = false;
      return { status: 204 };
    },
  });
  await renderWithApp(<SignedIn><TwoStepScreen /></SignedIn>, api);
  expect(await screen.findByText(fill(t.twoStep.codesLeft, { n: 2 }))).toBeTruthy();
  expect(screen.getByText(t.twoStep.codesLow)).toBeTruthy();
  expect(screen.getByText(t.twoStep.lost)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: t.twoStep.newCodes }));
  expect(await screen.findByText("Enter your password.")).toBeTruthy();
  expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
  await fireEvent.changeText(screen.getByLabelText(t.twoStep.password), PASSWORD);
  await fireEvent.press(screen.getByRole("button", { name: t.twoStep.newCodes }));
  expect(await screen.findByText(CODES[9] as string)).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: t.twoStep.codesSaved }));
  await fireEvent.changeText(await screen.findByLabelText(t.twoStep.password), PASSWORD);
  await fireEvent.press(screen.getByRole("button", { name: t.twoStep.turnOff }));
  expect(await screen.findByText(t.twoStep.off)).toBeTruthy();
  expect(calls.find((c) => c.path === "/v1/me/two-step/off")?.body).toEqual({ password: PASSWORD });
});

test("TWO-STEP-APP-4: the right password asks for the code, which signs in with the ticket", async () => {
  const { api, calls } = fakeApi({
    "POST /v1/auth/login": () => problem(401, "second_step_required", { ticket: TICKET, expires_at: "2026-12-03T09:05:00Z" }),
    "POST /v1/auth/second-step": (req) =>
      (req.body as { code: string }).code === "123456"
        ? { status: 200, body: { token: "session-token", token_type: "bearer", expires_at: "2027-01-01T00:00:00Z", user: {} } }
        : problem(400, "code_invalid"),
  });
  await renderWithApp(<><SignInScreen /><SecondStepScreen /></>, api);
  expect(screen.getByText(t.twoStep.expired)).toBeTruthy(); // no ticket yet
  await fireEvent.changeText(screen.getByLabelText(t.signUp.email), "asha@example.com");
  await fireEvent.changeText(screen.getByLabelText(t.signUp.password), PASSWORD);
  await fireEvent.press(screen.getByRole("button", { name: t.signIn.submit }));
  await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/second-step"));
  expect(screen.queryByText(t.signIn.invalid)).toBeNull();
  expect(await screen.findByText(fill(t.twoStep.enterBody, { brand: BRAND }))).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText(t.twoStep.code), "999999");
  await fireEvent.press(secondStepSubmit());
  expect(await screen.findByText(t.errors.code_invalid)).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText(t.twoStep.code), "123456");
  await fireEvent.press(secondStepSubmit());
  await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/profile"));
  expect(calls.filter((c) => c.path === "/v1/auth/second-step").map((c) => c.body)).toEqual([
    { ticket: TICKET, code: "999999" },
    { ticket: TICKET, code: "123456" },
  ]);
});

test("TWO-STEP-APP-5: a recovery code instead; an expired sign-in goes back to the password", async () => {
  const { api, calls } = fakeApi({
    "POST /v1/auth/login": () => problem(401, "second_step_required", { ticket: TICKET }),
    "POST /v1/auth/second-step": () => problem(400, "ticket_invalid"),
  });
  await renderWithApp(<><SignInScreen /><SecondStepScreen /></>, api);
  await fireEvent.changeText(screen.getByLabelText(t.signUp.email), "asha@example.com");
  await fireEvent.changeText(screen.getByLabelText(t.signUp.password), PASSWORD);
  await fireEvent.press(screen.getByRole("button", { name: t.signIn.submit }));
  await fireEvent.press(await screen.findByRole("button", { name: t.twoStep.useRecovery }));
  expect(screen.getByText(t.twoStep.recoveryBody)).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText(t.twoStep.recovery), " K7MQ X2PD A9HS ");
  await fireEvent.press(secondStepSubmit());
  expect(await screen.findByText(t.twoStep.expired)).toBeTruthy();
  expect(calls.find((c) => c.path === "/v1/auth/second-step")?.body).toEqual({ ticket: TICKET, code: "K7MQ X2PD A9HS" });
  await fireEvent.press(screen.getByRole("button", { name: t.twoStep.back }));
  expect(mockRouter.replace).toHaveBeenCalledWith("/sign-in");
});

test("TWO-STEP-APP-6: the problem carries its ticket only for the second step, and only a real one", async () => {
  const { api } = fakeApi({
    "POST /v1/auth/login": () => problem(401, "second_step_required", { ticket: TICKET, expires_at: "2026-12-03T09:05:00Z" }),
    "POST /v1/auth/restore": () => problem(401, "invalid_credentials", { ticket: TICKET }),
    "POST /v1/auth/google": () => problem(401, "second_step_required", { ticket: "short" }),
  });
  const body = { email: "asha@example.com", password: PASSWORD };
  const caught = async (call: Promise<unknown>) => {
    try {
      await call;
    } catch (err) {
      return err as ApiError;
    }
    throw new Error("expected a problem");
  };
  const first = await caught(unwrap(api.POST("/v1/auth/login", { body })));
  expect(first.secondStep).toEqual({ ticket: TICKET, expiresAt: "2026-12-03T09:05:00Z" });
  expect((await caught(unwrap(api.POST("/v1/auth/restore", { body })))).secondStep).toBeNull();
  expect((await caught(unwrap(api.POST("/v1/auth/google", { body: { id_token: "x".repeat(40), restore: false } })))).secondStep).toBeNull();
});
