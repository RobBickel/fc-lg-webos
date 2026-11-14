import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const STREAMS = join(dirname(fileURLToPath(import.meta.url)), "..", "node_modules", "@fire-channel", "contracts", "fixtures", "streams");

/**
 * Protected playback end to end: the CENC-encrypted Frog Prince clip is served from the shared fixture (standing in for
 * the CDN at :8091), and the key comes from the REAL fc-drm-server at :8090. If any piece is wrong the video can't decode.
 */
test("protected title: entitlement → license → decrypted playback → release", async ({ page }) => {
  const segmentUrls: string[] = [];
  await page.route("http://localhost:8091/**", (route) => {
    if (route.request().url().includes(".m4s")) segmentUrls.push(route.request().url());
    const path = new URL(route.request().url()).pathname;
    const type = path.endsWith(".mpd") ? "application/dash+xml" : "video/iso.segment";
    return route.fulfill({ body: readFileSync(join(STREAMS, path)), contentType: type, headers: { "Access-Control-Allow-Origin": "*" } });
  });
  const external: string[] = [];
  await page.route(/^https?:\/\/(?!localhost)/, (route) => { external.push(route.request().url()); return route.abort(); });

  const license = page.waitForResponse((r) => new URL(r.url()).pathname === "/v1/license/clearkey" && r.request().method() === "POST");
  await page.goto("/");
  await page.keyboard.press("ArrowDown"); await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("button", { name: /^The Frog Prince/ })).toBeFocused();
  await page.keyboard.press("Enter");

  expect((await license).status()).toBe(200);
  await expect(page.getByText(/Time to first frame: \d+ ms/)).toBeVisible({ timeout: 15_000 });
  const video = page.locator("video");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 10_000 }).toBeGreaterThan(2);

  // CMCD (CTA-5004, architecture §3.4): every segment request carries the session and content IDs, so CDN logs join to
  // playback sessions, plus buffer and throughput so the CDN sees what the player sees.
  expect(segmentUrls.length).toBeGreaterThan(0);
  for (const u of segmentUrls) {
    const cmcd = decodeURIComponent(new URL(u).searchParams.get("CMCD") ?? "");
    expect(cmcd, u).toMatch(/(^|,)sid="web-[^"]+"/);
    expect(cmcd, u).toMatch(/(^|,)cid="frog-prince"/);
    expect(cmcd, u).toMatch(/(^|,)ot=(v|a|av|i)/);
  }

  const release = page.waitForResponse((r) => r.url().endsWith("/v1/license/release"));
  await page.keyboard.press("Escape");
  const rel = await release;
  expect(rel.status()).toBe(204);
  const body = JSON.parse(rel.request().postData() ?? "{}");
  expect(body).toMatchObject({ endReason: "back" });
  expect(body.playedSec).toBeGreaterThan(1.5);
  expect(external).toEqual([]);
});
