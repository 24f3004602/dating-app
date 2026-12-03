/**
 * Two-step sign-in (stage 30c, D181) in the web app against the real API: set up with the
 * password and a first code from an authenticator (computed here as one would), the recovery
 * codes shown once; then signing in asks for a code, and a recovery code works once. axe on each
 * step. The web app's session comes back in its cookie from the second step (D152).
 */
import { expect, type Page, test } from "@playwright/test";

import { checkA11y, PASSWORD, signUp, totp, watchErrors } from "./helpers";

async function signIn(page: Page, email: string) {
  await page.getByRole("button", { name: "I already have an account" }).click();
  await page.getByLabel("Email", { exact: true }).filter({ visible: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).filter({ visible: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).filter({ visible: true }).click();
  await expect(page.getByRole("heading", { name: "Enter your code" })).toBeVisible();
}

test("two-step sign-in: set up with a first code, then every sign-in asks for one (E2E-29)", async ({ page }) => {
  const errors = await watchErrors(page);
  const email = `e2e-two-step-${Date.now()}@example.com`; // a labelled test account
  await signUp(page, email);

  await page.getByRole("button", { name: /^Two-step sign-in/ }).click();
  await expect(page.getByRole("heading", { name: "Two-step sign-in" })).toBeVisible();
  await page.getByLabel("Your password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Set up two-step sign-in" }).click();
  const shown = page.getByText(/^([A-Z2-7]{4} ){7}[A-Z2-7]{4}$/);
  await expect(shown).toBeVisible();
  const secret = (await shown.innerText()).replace(/\s+/g, "");
  await checkA11y(page, "two-step setup");
  const started = Date.now();
  await page.getByLabel("Code", { exact: true }).fill(totp(secret, started));
  await page.getByRole("button", { name: "Turn on two-step sign-in" }).click();
  await expect(page.getByRole("heading", { name: "Your recovery codes" })).toBeVisible();
  const codes = await page.getByText(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/).allInnerTexts();
  expect(codes).toHaveLength(10);
  await checkA11y(page, "two-step recovery codes");
  await page.getByRole("button", { name: "I've kept them safe" }).click();
  await expect(page.getByText("Recovery codes left: 10")).toBeVisible();

  // Signing in now asks for a code: the next one from the app (each works once).
  await page.goBack();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await signIn(page, email);
  await checkA11y(page, "second step");
  await page.getByLabel("Code", { exact: true }).fill(totp(secret, started + 30_000));
  await page.getByRole("button", { name: "Sign in", exact: true }).filter({ visible: true }).click();
  await expect(page.getByRole("heading", { name: "Let's set up your profile" })).toBeVisible();

  // And a recovery code, once.
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await signIn(page, email);
  await page.getByRole("button", { name: "Use a recovery code instead" }).click();
  await page.getByLabel("Recovery code", { exact: true }).fill(codes[0] ?? "");
  await page.getByRole("button", { name: "Sign in", exact: true }).filter({ visible: true }).click();
  await expect(page.getByRole("heading", { name: "Let's set up your profile" })).toBeVisible();

  expect(errors.server).toEqual([]);
  expect(errors.console).toEqual([]);
});
