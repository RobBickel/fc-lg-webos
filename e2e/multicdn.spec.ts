import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const STREAMS = join(dirname(fileURLToPath(import.meta.url)), "..", "node_modules", "@fire-channel", "contracts", "fixtures", "streams");
const file = (path: string) => readFileSync(join(STREAMS, path));

/**
 * Multi-CDN delivery (architecture §1.3). The per-title ladder's MPD lists cdn-a (:8093) and cdn-b (:8094) as BaseURLs
 * and points at a steering service (:8095). cdn-a is down; steering answers as fcpack.steering does when cdn-a fails its
 * health check. Every segment must come from cdn-b, and playback must not stall.
 */
test("cdn-a down: content steering moves playback to cdn-b", async ({ page }) => {
  const fromB: string[] = []; const toA: string[] = []; let steered = 0;
  await page.route("http://localhost:8091/**", (r) => r.fulfill({ body: file(new URL(r.request().url()).pathname), contentType: "application/dash+xml", headers: { "Access-Control-Allow-Origin": "*" } }));
  await page.route("http://localhost:8093/**", (r) => { toA.push(r.request().url()); return r.abort("connectionrefused"); });
  await page.route("http://localhost:8094/**", (r) => {
    fromB.push(r.request().url());
    return r.fulfill({ body: file(new URL(r.request().url()).pathname), contentType: "video/iso.segment", headers: { "Access-Control-Allow-Origin": "*" } });
  });
  await page.route("http://localhost:8095/**", (r) => {
    steered++;
    return r.fulfill({ contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" },
      // Exactly fcpack.steering.steering_response(["cdn-b", "cdn-a"], ...): both spellings.
      body: JSON.stringify({ VERSION: 1, TTL: 30, "RELOAD-URI": "http://localhost:8095/v1/steer", "SERVICE-LOCATION-PRIORITY": ["cdn-b", "cdn-a"], "PATHWAY-PRIORITY": ["cdn-b", "cdn-a"] }) });
  });
  await page.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());

  await page.goto("/");
  await page.keyboard.press("ArrowDown");
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("button", { name: /^Frog Prince \(per-title, multi-CDN\)/ })).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page.getByText(/Time to first frame: \d+ ms/)).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => page.locator("video").evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 10_000 }).toBeGreaterThan(1.5);
  expect(steered).toBeGreaterThan(0);
  expect(fromB.some((u) => u.includes(".m4s"))).toBe(true);
  expect(toA).toEqual([]);                          // steering applied before the first segment request
  await expect(page.getByText("Rebuffers: 0")).toBeVisible();
  console.log(`steering calls: ${steered}, cdn-b requests: ${fromB.length}, cdn-a attempts: ${toA.length}`);
});
