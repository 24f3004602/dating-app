/**
 * The safety guide on the website (stage 26b, D180): the app's guide for anyone, in English at
 * /safety and in Hindi at /hi/safety, reached from both home pages; the helplines' numbers are
 * phone links. Each page is in one language, with <html lang> to match.
 */
import { expect, test } from "@playwright/test";

import { CONSOLE_URL } from "../env";
import { checkA11y, watchErrors } from "./helpers";

test("both home pages lead to the safety guide in their language, with its helplines as phone links (E2E-28)", async ({ page }) => {
  const errors = await watchErrors(page);
  await page.goto(`${CONSOLE_URL}/`);
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByRole("link", { name: "Delete your account" })).toHaveAttribute("href", "/delete-account");
  await footer.getByRole("link", { name: "Safety guide: staying safe, and who to call" }).click();
  await expect(page).toHaveURL(`${CONSOLE_URL}/safety`);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page).toHaveTitle(/^Safety guide · /);
  await expect(page.getByRole("heading", { name: "Safety guide", level: 1 })).toBeVisible();
  expect(await page.getByRole("heading", { level: 2 }).allTextContents()).toEqual([
    "Getting to know someone",
    "Money and scams",
    "On video calls",
    "Meeting in person",
    "If something goes wrong",
    "Who to call",
  ]);
  await expect(page.getByText("In danger right now?")).toBeVisible();
  for (const number of ["112", "181", "1930", "14416"]) {
    await expect(page.getByRole("link", { name: number, exact: true }).first()).toHaveAttribute("href", `tel:${number}`);
  }
  await expect(page.getByRole("link", { name: "cybercrime.gov.in" }).first()).toHaveAttribute("href", "https://cybercrime.gov.in");
  await checkA11y(page, "website safety guide");
  await page.setViewportSize({ width: 320, height: 700 }); // reflow
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  // The Hindi guide, from the English one and from the Hindi home page.
  await page.getByRole("link", { name: "हिन्दी" }).click();
  await expect(page).toHaveURL(`${CONSOLE_URL}/hi/safety`);
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  await expect(page.getByRole("heading", { name: "सुरक्षा गाइड", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(6);
  await expect(page.getByRole("link", { name: "112", exact: true }).first()).toHaveAttribute("href", "tel:112");
  await expect(page.getByRole("link", { name: "English" })).toHaveAttribute("href", "/safety");
  await checkA11y(page, "website safety guide in Hindi");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.goto(`${CONSOLE_URL}/hi`);
  await expect(
    page.getByRole("contentinfo").getByRole("link", { name: "सुरक्षा गाइड: सुरक्षित कैसे रहें, और किसे कॉल करें" }),
  ).toHaveAttribute("href", "/hi/safety");
  const deletion = page.getByRole("contentinfo").getByRole("link", { name: "अपना अकाउंट डिलीट करें" });
  await expect(deletion).toHaveAttribute("href", "/delete-account");
  await expect(deletion).toHaveAttribute("hreflang", "en");
  expect(errors.console).toEqual([]);
  expect(errors.server).toEqual([]);
});
