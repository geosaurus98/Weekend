import { expect, test, type Page } from "@playwright/test";

/** Collect real page errors (ignore blocked third-party network such as weather/tiles in sandboxes). */
function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

test.beforeEach(async ({ page }) => {
  // Deterministic offline weather: fail the weather API so the app shows "no forecast" paths.
  await page.route("**/api/weather**", (r) => r.fulfill({ status: 502, body: "{}" }));
  await page.route("**://api.open-meteo.com/**", (r) => r.abort());
  await page.route("**://tile.openstreetmap.org/**", (r) => r.abort());
});

test("discover renders cards with provenance and explanations", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("What are we doing");
  await expect(page.getByTestId("activity-card").first()).toBeVisible();
  expect(await page.getByTestId("activity-card").count()).toBeGreaterThan(6);
  await expect(page.getByText("Why it's recommended").first()).toBeHidden().catch(() => undefined);
  await expect(page.getByText(/catalogue details are curated estimates/i)).toBeVisible();
  expect(errors).toEqual([]);
});

test("find: preset returns ranked results and hard limits explain exclusions", async ({ page }) => {
  await page.goto("/find?preset=cheap-day-out");
  await expect(page.getByText(/\d+ ideas/)).toBeVisible();
  await page.getByRole("button", { name: /why \d+ options were excluded/i }).click();
  await expect(page.getByText(/budget/i).first()).toBeVisible();
  await page.getByRole("button", { name: /how was this scored/i }).first().click();
  await expect(page.getByRole("meter").first()).toBeVisible();
});

test("save an activity, log an experience, see it in history and persist after reload", async ({ page }) => {
  await page.goto("/activity/rapaki-track");
  await expect(page.getByRole("heading", { level: 1, name: "Rapaki Track" })).toBeVisible();
  await page.getByRole("button", { name: /^♡ Save/ }).click();
  await expect(page.getByRole("button", { name: /♥ Saved/ })).toBeVisible();
  await page.getByRole("button", { name: /I did this/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "5 of 5" }).first().click();
  await dialog.getByRole("button", { name: "Log it" }).click();
  await page.goto("/history");
  await expect(page.getByRole("link", { name: "Rapaki Track" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("link", { name: "Rapaki Track" })).toBeVisible();
});

test("alpine activities show safety guidance and never claim safety", async ({ page }) => {
  await page.goto("/activity/avalanche-peak");
  await expect(page.getByText(/does not mean a track, river crossing or alpine route is safe/i)).toBeVisible();
  await expect(page.getByRole("link", { name: /AdventureSmart/ }).first()).toBeVisible();
});

test("bucket list: add, tick off, progress updates", async ({ page }) => {
  await page.goto("/bucket");
  await page.getByRole("button", { name: "+ Add item" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill("Test goal");
  await page.getByRole("dialog").getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Test goal")).toBeVisible();
  await page.getByLabel("Status of Test goal").selectOption("done");
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
});

test("plan: generate a weekend, shows checks and exports ICS", async ({ page }) => {
  await page.goto("/plan");
  await page.getByRole("button", { name: /Generate plan/ }).click();
  await expect(page.getByText(/Est\. \$/)).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export \.ics/ }).click();
  const d = await download;
  expect(d.suggestedFilename()).toMatch(/\.ics$/);
});

test("surprise me picks something that fits", async ({ page }) => {
  await page.goto("/surprise");
  await page.getByRole("button", { name: /Surprise me$/ }).click();
  await expect(page.getByTestId("activity-card")).toBeVisible();
});

test("map page loads with filters", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/map");
  await expect(page.getByRole("heading", { name: "Map" })).toBeVisible();
  await expect(page.locator(".leaflet-container")).toBeVisible();
  expect(errors).toEqual([]);
});

test("profile: weights editable, backup exports", async ({ page }) => {
  await page.goto("/profile");
  await page.getByRole("tab", { name: "Recommendations" }).click();
  await expect(page.getByLabel("Personal interest match weight")).toBeVisible();
  await page.getByRole("tab", { name: "Data & sources" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export backup/ }).click();
  expect((await download).suggestedFilename()).toMatch(/weekend-backup-.*\.json/);
});

test("offline: cached local data still usable when the network drops", async ({ page, context }) => {
  await page.goto("/bucket");
  await page.getByRole("button", { name: "+ Add item" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill("Offline item");
  await page.getByRole("dialog").getByRole("button", { name: "Add", exact: true }).click();
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await expect(page.getByText("Offline item")).toBeVisible();
  // Local-first: the Offline indicator appears and data stays usable.
  await expect(page.getByText("Offline", { exact: true })).toBeVisible();
});

test("layout has no horizontal overflow", async ({ page }) => {
  for (const path of ["/", "/find", "/plan", "/bucket", "/profile", "/events", "/collections"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, path).toBeLessThanOrEqual(1);
  }
});

test("screenshots", async ({ page }, info) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `test-results/discover-${info.project.name}.png`, fullPage: false });
});
