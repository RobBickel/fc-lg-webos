import { afterEach, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../src/App";
import type { PlayerFactory } from "../src/playerEngine";

// Playback engines can't run in jsdom; inject a stub that records what it was asked to play.
function stubPlayer() {
  const calls: { url: string; hooks: Parameters<PlayerFactory>[2] }[] = [];
  const factory: PlayerFactory = (_video, stream, hooks) => {
    calls.push({ url: stream.url, hooks });
    return { destroy: () => {} };
  };
  return { calls, factory };
}

const setup = () => {
  const p = stubPlayer();
  render(<App createPlayer={p.factory} />);
  return { ...p, user: userEvent.setup() };
};

describe("Home screen", () => {
  it("shows both rails and focuses the first title on launch", () => {
    setup();
    expect(screen.getByRole("heading", { name: "Open Movies" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Test Streams" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Big Buck Bunny/ })).toHaveFocus();
  });

  it("moves focus with the D-pad", async () => {
    const { user } = setup();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("button", { name: /^Sintel/ })).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("button", { name: /^Angel One \(DASH\)/ })).toHaveFocus();
  });

  it("describes each tile for screen readers (Audio Guide)", () => {
    setup();
    expect(screen.getByRole("button", { name: "Sintel, 2010, 15 min" })).toBeInTheDocument();
  });
});

describe("Playback", () => {
  it("opens the player for the focused title on OK", async () => {
    const { user, calls } = setup();
    await user.keyboard("{ArrowRight}{Enter}");
    expect(screen.getByRole("region", { name: "Player" })).toBeInTheDocument();
    expect(calls.map((c) => c.url)).toEqual(["https://storage.googleapis.com/shaka-demo-assets/sintel/dash.mpd"]);
  });

  it.each([
    ["Escape", { key: "Escape" }],
    ["webOS Back (keyCode 461)", { key: "GoBack", keyCode: 461 }],
  ])("returns home on %s with focus restored to the same tile", async (_label, init) => {
    const { user } = setup();
    await user.keyboard("{ArrowDown}{ArrowRight}{Enter}");
    act(() => { window.dispatchEvent(new KeyboardEvent("keydown", init)); });
    expect(screen.queryByRole("region", { name: "Player" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Angel One \(DASH\)/ })).toHaveFocus();
  });

  it("shows time to first frame once the first frame renders", async () => {
    const { user, calls } = setup();
    await user.keyboard("{Enter}");
    act(() => { calls[0].hooks.qoe.firstFrame(); });
    expect(screen.getByText(/Time to first frame: \d+ ms/)).toBeInTheDocument();
  });
});

describe("Engagement tracking in the player (architecture §2)", () => {
  function setupWithQoe() {
    const p = stubPlayer();
    const events: import("@fire-channel/web-core").QoeEvent[] = [];
    render(<App createPlayer={p.factory} onQoe={(e) => events.push(e)} />);
    const key = (init: KeyboardEventInit) => act(() => { window.dispatchEvent(new KeyboardEvent("keydown", init)); });
    return { ...p, events, key, types: () => events.map((e) => e.type) };
  }

  afterEach(() => { vi.useRealTimers(); });

  it("Back ends the session with reason 'back'", () => {
    const { calls, events, key } = setupWithQoe();
    key({ key: "Enter" });
    act(() => { calls[0].hooks.qoe.firstFrame(); });
    key({ key: "Escape" });
    expect(events.at(-1)).toMatchObject({ type: "session_end", endReason: "back" });
  });

  it("leaving before the first frame reports exit_before_start", () => {
    const { key, types } = setupWithQoe();
    key({ key: "Enter" });
    key({ key: "Escape" });
    expect(types().slice(-2)).toEqual(["exit_before_start", "session_end"]);
  });

  it("sends a heartbeat every 30 s while the player is open", () => {
    vi.useFakeTimers();
    const { calls, events, key } = setupWithQoe();
    key({ key: "Enter" });
    act(() => { calls[0].hooks.qoe.firstFrame(); });
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(events.filter((e) => e.type === "heartbeat")).toHaveLength(2);
    expect(events.at(-1)).toMatchObject({ type: "heartbeat", engagement: "active" });
  });

  it("marks the session abandoned when the app is hidden", () => {
    const { calls, events, key } = setupWithQoe();
    key({ key: "Enter" });
    act(() => { calls[0].hooks.qoe.firstFrame(); });
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    expect(events.at(-1)).toMatchObject({ type: "state_change", engagement: "abandoned" });
  });

  it("any remote key during playback counts as input", () => {
    const { calls, events, key } = setupWithQoe();
    key({ key: "Enter" });
    act(() => { calls[0].hooks.qoe.firstFrame(); calls[0].hooks.qoe.absent(); });
    key({ key: "ArrowUp" });
    expect(events.at(-1)).toMatchObject({ type: "state_change", engagement: "active" });
  });
});

describe("Protected titles (DRM)", () => {
  function setupDrm() {
    const p = stubPlayer();
    const drmCalls: { url: string; body: unknown }[] = [];
    const drmFetch = (async (url: string | URL | Request, init: RequestInit = {}) => {
      drmCalls.push({ url: String(url), body: init.body ? JSON.parse(String(init.body)) : undefined });
      return new Response(String(url).endsWith("/entitlements") ? JSON.stringify({ token: "tok-xyz" }) : null, { status: String(url).endsWith("/entitlements") ? 200 : 204 });
    }) as typeof fetch;
    render(<App createPlayer={p.factory} onQoe={() => {}} drmFetch={drmFetch} />);
    const key = (k: string) => act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: k })); });
    return { ...p, drmCalls, key };
  }

  it("gets an entitlement, then hands the player the license URL and token", async () => {
    const { calls, drmCalls, key } = setupDrm();
    key("ArrowDown"); key("ArrowDown");
    expect(screen.getByRole("button", { name: /^The Frog Prince/ })).toHaveFocus();
    key("Enter");
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    expect(drmCalls[0].url).toBe("http://localhost:8090/dev/v1/entitlements");
    expect(calls[0].hooks.drm).toEqual({ licenseUrl: "http://localhost:8090/v1/license/clearkey", token: "tok-xyz" });
  });

  it("releases the license with reason 'back' when the viewer leaves", async () => {
    const { calls, drmCalls, key } = setupDrm();
    key("ArrowDown"); key("ArrowDown"); key("Enter");
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    act(() => { calls[0].hooks.qoe.firstFrame(); });
    key("Escape");
    await vi.waitFor(() => expect(drmCalls.some((c) => c.url.endsWith("/v1/license/release"))).toBe(true));
    expect(drmCalls.find((c) => c.url.endsWith("/release"))!.body).toMatchObject({ endReason: "back" });
  });

  it("unprotected titles never call the DRM server", async () => {
    const { calls, drmCalls, key } = setupDrm();
    key("Enter");
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    key("Escape");
    expect(drmCalls).toHaveLength(0);
  });
});
