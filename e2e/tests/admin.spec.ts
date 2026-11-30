/**
 * The Next.js site (stage 14): the landing page, and the staff console with
 * two-factor sign-in against the real API. The console is protected on the
 * server: no cookie, a forged cookie or a signed-out session all land on the
 * sign-in page. Cookie flags, security headers and axe on every screen.
 */
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

import { expect, test } from "@playwright/test";

import { apiEnv, CONSOLE_URL, WEB_URL } from "../env";
import { checkA11y, PASSWORD, totp, watchErrors } from "./helpers";

type Fixture = {
  email: string;
  enrollment_token: string;
  report_id: string;
  payment_utr: string;
  check_name: string;
  live_check_report_id: string;
};

function staffFixture(): Fixture {
  const out = execFileSync("uv", ["run", "python", "scripts/e2e_staff.py", "--password", PASSWORD], {
    cwd: resolve(__dirname, "../../apps/api"),
    env: { ...process.env, ...apiEnv(process.env.E2E_RUN_ID ?? "run") },
    encoding: "utf8",
  });
  return JSON.parse(out.trim().split("\n").at(-1) ?? "{}") as Fixture;
}

test.use({ baseURL: CONSOLE_URL });

test("the landing page says only what the app does", async ({ page }) => {
  const errors = await watchErrors(page);
  const res = await page.goto("/");
  await expect(page.getByRole("heading", { name: "Fewer, better introductions", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ten likes a day, for everyone" })).toBeVisible();
  // Sign-up is open (D133): the sign band and both panels lead into the app.
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveCount(3); // the band, the first screen, the last stop
  const create = page.getByRole("link", { name: "Create an account" });
  await expect(create).toHaveCount(2);
  await expect(create.first()).toHaveAttribute("href", `${WEB_URL}/sign-up`);
  await expect(page.getByRole("button", { name: "Join the waitlist" })).toHaveCount(0);
  const csp = res?.headers()["content-security-policy"] ?? "";
  expect(csp).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
  expect(csp).toContain("frame-ancestors 'none'");
  expect(res?.headers()["x-frame-options"]).toBe("DENY");
  expect(res?.headers()["x-powered-by"]).toBeUndefined();
  await checkA11y(page, "landing");
  await page.screenshot({ path: "test-results/landing.png", fullPage: true }); // for review
  await page.setViewportSize({ width: 320, height: 700 }); // reflow
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect(errors.console).toEqual([]);

  // The first screen's button opens the app's sign-up, the same screens as on the phone.
  await page.setViewportSize({ width: 1280, height: 800 });
  await create.first().click();
  await expect(page).toHaveURL(`${WEB_URL}/sign-up`);
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
});

test("the tester notice pages are linked, readable and accessible", async ({ page }) => {
  const errors = await watchErrors(page);
  await page.goto("/");
  await page.getByRole("link", { name: "privacy notice", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Privacy notice", level: 1 })).toBeVisible();
  await expect(page.getByText(/Version beta-2026-11-26/)).toBeVisible();
  await expect(page.getByText(/never your messages/i)).toBeVisible();
  // D159: each version opens with what changed, and says what is switched off.
  await expect(page.getByRole("heading", { name: /^What changed on \d{1,2} \w+ \d{4}$/, level: 2 })).toBeVisible();
  await expect(page.getByText(/^Switched off for now: push notifications/)).toBeVisible();
  await checkA11y(page, "privacy");
  await page.getByRole("link", { name: "Terms for testers" }).click();
  await expect(page.getByRole("heading", { name: "Terms for testers", level: 1 })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "You are 18 or over." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "When the rules are broken", level: 2 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Complaints and the grievance officer" }).first()).toHaveAttribute(
    "href",
    "/complaints",
  );
  await checkA11y(page, "terms");
  await page.setViewportSize({ width: 320, height: 700 }); // reflow
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect(errors.console).toEqual([]);
});

test("an unknown page is a plain 404 that keeps the policy", async ({ page }) => {
  const errors = await watchErrors(page);
  const res = await page.goto("/no-such-page");
  expect(res?.status()).toBe(404);
  expect(res?.headers()["content-security-policy"] ?? "").toContain("frame-ancestors 'none'");
  await checkA11y(page, "not-found");
  expect(errors.console).toEqual([]); // no scripts blocked by the policy
});

test("staff sign in with a second factor and work the queue", async ({ page, context, request }) => {
  /** The console page, requested with this staff cookie and no browser state. */
  const consoleWith = async (token: string) => {
    const res = await request.get("/admin/photos", { headers: { cookie: `__Host-staff=${token}` }, maxRedirects: 0 });
    return res.status() === 200 ? { status: 200 } : { status: res.status(), location: res.headers()["location"] };
  };
  expect(totp("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 59_000)).toBe("287082"); // RFC 6238 vector
  const errors = await watchErrors(page);
  const fixture = staffFixture();

  // Protected on the server: no cookie, or a forged one, means the sign-in page.
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login$/);
  expect(await consoleWith("forged")).toEqual({ status: 307, location: "/admin/login" });
  await checkA11y(page, "staff-sign-in");

  // Step 1: the password. A wrong one says nothing about the account.
  await page.getByLabel("Email").fill(fixture.email);
  await page.getByLabel("Password").fill("not the right password");
  await page.getByRole("button", { name: "Continue" }).click();
  // (Next.js's route announcer is an alert too, hence the filter.)
  await expect(page.getByRole("alert").filter({ hasText: "The email or password is not correct." })).toBeVisible();
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 2: no authenticator yet, so an enrolment token is needed.
  await page.getByLabel("Enrolment token").fill(fixture.enrollment_token);
  await page.getByRole("button", { name: "Set up my authenticator" }).click();
  const secret = (await page.getByLabel("Authenticator key").textContent())?.trim() ?? "";
  expect(secret).toMatch(/^[A-Z2-7]{32}$/);
  await expect(page.getByRole("link", { name: "Open in an authenticator app" })).toHaveAttribute("href", /^otpauth:\/\/totp\//);
  await checkA11y(page, "staff-enrol");
  await page.getByLabel("Code from the app").fill(totp(secret));
  await page.getByRole("button", { name: "Confirm and sign in" }).click();

  // Recovery codes, once.
  const codes = page.getByRole("list", { name: "Recovery codes" }).getByRole("listitem");
  await expect(codes).toHaveCount(10);
  await checkA11y(page, "staff-recovery-codes");
  const cookie = (await context.cookies()).find((c) => c.name === "__Host-staff");
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Strict", path: "/" });
  expect((await context.cookies()).some((c) => c.name === "__Host-staff-step")).toBe(false); // the challenge is gone
  await page.getByRole("link", { name: /open the console/ }).click();

  // The queue, and the report.
  await expect(page.getByRole("heading", { name: "Reports", level: 1 })).toBeVisible();
  await checkA11y(page, "console-queue");
  // The report holds the photo it names (D157): first in the photo queue, marked.
  await page.getByRole("link", { name: "Photos" }).click();
  await expect(page.getByText("Reported: hidden until you decide")).toHaveCount(1);
  await page.getByRole("link", { name: "Reports" }).click();
  await page.getByRole("link", { name: "Fake profile" }).first().click();
  await expect(page.getByText("E2E test report between two labelled fixtures.")).toBeVisible();
  await expect(page.getByText(/^Hidden from members since this report/)).toBeVisible();
  await checkA11y(page, "console-report");
  await page.screenshot({ path: "test-results/console-report.png", fullPage: true }); // for review
  await page.getByLabel("Action").selectOption("dismiss");
  await page.getByLabel(/Note for other staff/).fill("Labelled test data.");
  await page.getByRole("button", { name: "Resolve" }).click();
  await expect(page.getByRole("status")).toHaveText("Report dismissed.");
  await expect(page.getByText("Dismissed", { exact: true })).toBeVisible();

  // Live's nudity check (D167): a held case, for admins: the frames only when asked for, the
  // firings, and a decision (dismissing ends the hold).
  await page.getByRole("link", { name: "Reports", exact: true }).click(); // not "Back to reports"
  await expect(page.getByText("Live check", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Possible nudity in a Live call" }).click();
  await expect(page).toHaveURL(`${CONSOLE_URL}/admin/reports/${fixture.live_check_report_id}`);
  await expect(page.getByRole("heading", { name: "What the check saw", level: 2 })).toBeVisible();
  const frames = page.getByRole("list", { name: "Still frames from the call" });
  await expect(frames).toBeHidden(); // behind the summary until an admin asks
  await page.getByText("Show the 3 frames").click();
  await expect(frames.getByRole("img")).toHaveCount(3);
  const firstFrame = page.getByRole("img", { name: /^Still frame 1 of 3, / });
  await expect.poll(() => firstFrame.evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBe(400); // it loads
  await expect(page.getByText(/^Warned .+, score 0\.93$/)).toBeVisible();
  await expect(page.getByText(/^Held for review .+, score 0\.97$/)).toBeVisible();
  await checkA11y(page, "console-live-check");
  await page.screenshot({ path: "test-results/console-live-check.png", fullPage: true }); // for review
  await page.getByLabel("Action").selectOption("dismiss");
  await page.getByLabel(/Note for other staff/).fill("Labelled test data.");
  await page.getByRole("button", { name: "Resolve" }).click();
  await expect(page.getByRole("status")).toHaveText("Report dismissed.");

  // Photos, the audit log and staff (admin pages).
  await page.getByRole("link", { name: "Photos" }).click();
  await expect(page.getByRole("heading", { name: "Photo review", level: 1 })).toBeVisible();
  await expect(page.getByText("Reported: hidden until you decide")).toHaveCount(0); // dismissing gave it back
  await checkA11y(page, "console-photos");
  // The blue tick (D164): a selfie beside the member's photos, approved; the queue empties.
  await page.getByRole("link", { name: "Photo checks" }).click();
  await expect(page.getByRole("heading", { name: "Photo checks", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: fixture.check_name, level: 2 })).toBeVisible();
  await expect(page.getByText("Asked for: A thumbs up.", { exact: false })).toBeVisible();
  await expect(page.getByRole("img", { name: `Selfie from ${fixture.check_name}` })).toBeVisible();
  await expect(page.getByRole("img", { name: `Photo 1 of ${fixture.check_name}` })).toBeVisible();
  await checkA11y(page, "console-checks");
  await page.getByRole("button", { name: `Approve the photo check of ${fixture.check_name}` }).click();
  await expect(page.getByRole("status")).toHaveText("Approved: the member has the blue tick. The selfie is deleted.");
  await expect(page.getByText("No selfies waiting.")).toBeVisible();
  // A complaint by email (D158): find the member by the first name and age the profile shows.
  await page.getByRole("link", { name: "Find a member" }).click();
  await expect(page.getByRole("heading", { name: "Find a member", level: 1 })).toBeVisible();
  await page.getByLabel("First name").fill("fixture aarav");
  await page.getByLabel("Age").fill("29");
  await page.getByRole("button", { name: "Find" }).click();
  await expect(page.getByRole("status")).toHaveText("1 member found.");
  await expect(page.getByRole("heading", { name: "Fixture Aarav, 29", level: 2 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reject photo 1 of Fixture Aarav" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Suspend the account of Fixture Aarav" })).toBeVisible();
  expect(page.url()).toBe(`${CONSOLE_URL}/admin/members`); // what was searched for never reaches the URL
  await checkA11y(page, "console-members");
  // A Plus pass payment (D127): an admin checks it against the bank and approves it.
  await page.getByRole("link", { name: "Payments" }).click();
  await expect(page.getByRole("heading", { name: "Payments", level: 1 })).toBeVisible();
  await expect(page.getByRole("cell", { name: fixture.payment_utr, exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "₹299.00", exact: true })).toBeVisible();
  await checkA11y(page, "console-payments");
  await page.getByRole("button", { name: `Approve the payment with reference ${fixture.payment_utr}` }).click();
  await expect(page.getByRole("status")).toHaveText("Payment approved: the member's pass has started.");
  await expect(page.getByText("No payments waiting.")).toBeVisible();
  await expect(page.getByRole("cell", { name: /^Approved: Plus until / })).toBeVisible();

  await page.getByRole("link", { name: "Audit log" }).click();
  await expect(page.getByText("staff.login", { exact: true }).first()).toBeVisible();
  await checkA11y(page, "console-audit");
  await page.getByRole("link", { name: "Staff" }).click();
  await expect(page.getByText("Another admin resets yours")).toBeVisible();
  await page.getByRole("button", { name: /^Reset the authenticator for fixture-moderator-01/ }).click();
  await expect(page.getByRole("status").getByText(/^[A-Za-z0-9_-]{40,}$/)).toBeVisible();
  await checkA11y(page, "console-staff");

  // Sign out: the cookie goes, and the console is closed again.
  const before = cookie?.value ?? "";
  expect((await consoleWith(before)).status).toBe(200); // the session works...
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  expect((await context.cookies()).some((c) => c.name === "__Host-staff")).toBe(false);
  // ...and after signing out it is revoked by the API, not just forgotten by the browser.
  expect(await consoleWith(before)).toEqual({ status: 307, location: "/admin/login" });

  expect(errors.server).toEqual([]);
  expect(errors.console).toEqual([]);
});
