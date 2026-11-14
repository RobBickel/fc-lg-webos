import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "..", "node_modules", "@fire-channel", "contracts", "fixtures", "streams", "hls");

/** Network isolation: the catalog's Big Buck Bunny URL is served from the local fixture; every other external request fails the test. */
async function isolateNetwork(page: Page) {
  const external: string[] = [];
  await page.route(/^https?:\/\/(?!localhost)/, async (route) => {
    const url = new URL(route.request().url());
    if (url.host === "test-streams.mux.dev") {
      const file = url.pathname.endsWith(".m3u8") ? "fixture.m3u8" : url.pathname.split("/").pop()!;
      const type = file.endsWith(".m3u8") ? "application/vnd.apple.mpegurl" : "video/mp2t";
      return route.fulfill({ body: readFileSync(join(FIXTURES, file)), contentType: type });
    }
    external.push(url.href);
    return route.abort();
  });
  return external;
}

test("launch → browse with D-pad → play → first frame → back", async ({ page }) => {
  const external = await isolateNetwork(page);
  const qoe: string[] = [];
  page.on("console", (m) => { if (m.text().startsWith("[qoe]")) qoe.push(m.text()); });

  await page.goto("/");
  const bunny = page.getByRole("button", { name: /^Big Buck Bunny/ });
  await expect(bunny).toBeFocused();

  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("button", { name: /^Sintel/ })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(bunny).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Player" })).toBeVisible();
  await expect(page.getByText(/Time to first frame: \d+ ms/)).toBeVisible({ timeout: 15_000 });

  // The video is genuinely advancing, not just "loaded".
  const video = page.locator("video");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 10_000 }).toBeGreaterThan(1);

  // Seek forward (as a viewer skipping ahead would). The buffering it causes must not count as a rebuffer:
  // this is the bug the Day 1 Tears of Steel screenshot exposed.
  await video.evaluate((v: HTMLVideoElement) => { v.currentTime = 8; });
  await expect.poll(() => qoe.some((l) => l.includes('"type":"seek_end"')), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 10_000 }).toBeGreaterThan(8.5);
  await expect(page.getByText("Rebuffers: 0")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(bunny).toBeFocused();

  const events = qoe.map((l) => JSON.parse(l.slice("[qoe] ".length)));
  const types = events.map((e) => e.type);
  expect(types).toContain("first_frame");
  expect(types).toContain("seek_start");
  expect(types).not.toContain("rebuffer_start");
  expect(events.at(-1)).toMatchObject({ type: "session_end", endReason: "back" });

  // Delivery: the session reaches fc-qoe-ingest (flushed within 10 s) and shows up in its QoE report.
  const sid = events[0].sessionId;
  await expect.poll(async () => {
    const curve = await (await page.request.get("http://localhost:8092/v1/reports/titles/big-buck-bunny/dropoff")).json();
    return curve.sessions;
  }, { timeout: 15_000 }).toBeGreaterThan(0);
  expect(sid).toMatch(/^web-/);
  expect(external).toEqual([]);
});
