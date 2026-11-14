import { useEffect, useMemo, useRef, useState } from "react";
import { createLicenseClient, createQoeSession, requestDevEntitlement, trackVideoElement, type EndReason, type LicenseClient, type QoeEvent, type Title } from "@fire-channel/web-core";
import type { PlayerFactory, PlayerHandle, PlayerHooks } from "./playerEngine";

interface Stats { ttffMs?: number; kbps?: number; rebuffers: number; error?: string }

export const HEARTBEAT_MS = 30_000; // architecture §2.2 (initial)
// Module-level so its identity is stable: a new function per render would restart the playback session on every render.
const defaultFetch: typeof fetch = (...a) => fetch(...a);

export function Player({ title, createPlayer, onQoe, drmFetch = defaultFetch }: { title: Title; createPlayer: PlayerFactory; onQoe?: (e: QoeEvent) => void; drmFetch?: typeof fetch }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stats, setStats] = useState<Stats>({ rebuffers: 0 });
  const sessionId = useMemo(() => `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, []);

  useEffect(() => {
    const qoe = createQoeSession({
      titleId: title.id, platform: "webos", sessionId,
      send: (e) => {
        onQoe?.(e);
        setStats((s) => {
          switch (e.type) {
            case "first_frame": return { ...s, ttffMs: e.startupMs };
            case "bitrate_change": return { ...s, kbps: e.bitrateKbps };
            case "rebuffer_start": return { ...s, rebuffers: s.rebuffers + 1 };
            case "error": return { ...s, error: e.errorCode };
            default: return s;
          }
        });
      },
    });
    // TTFF clock starts here, in the UI, so every engine is measured from the same moment.
    qoe.playRequested();
    const video = videoRef.current!;
    const position = () => video.currentTime || 0;
    let endReason: EndReason = "back"; // the only in-app way out of the player today
    let handle: PlayerHandle | undefined;
    let license: LicenseClient | undefined;
    let cancelled = false;
    const finish = (reason: EndReason) => { qoe.end(reason, position()); void license?.release(reason, position()); };

    // Protected titles: entitlement first (part of TTFF, as the viewer waits for it), then the player with the token.
    const drm = title.stream.drm;
    void (async () => {
      const hooks: PlayerHooks = { qoe, session: { sessionId, titleId: title.id } };
      if (drm) {
        try {
          const token = await requestDevEntitlement(drm.licenseUrl, { titleId: title.id, sessionId }, drmFetch);
          if (cancelled) return;
          license = createLicenseClient({ licenseUrl: drm.licenseUrl, token, qoe, position, fetch: drmFetch });
          license.start();
          hooks.drm = { licenseUrl: drm.licenseUrl, token };
        } catch { qoe.error("ENTITLEMENT_FAILED"); return; }
      }
      handle = createPlayer(video, title.stream, hooks);
    })();

    const untrack = trackVideoElement(video, qoe, { onEnded: () => finish("completed") });
    const beat = window.setInterval(() => qoe.heartbeat(position()), HEARTBEAT_MS);
    const onKey = () => qoe.input();
    const onVisibility = () => { if (document.visibilityState === "hidden") qoe.absent(); };
    const onPageHide = () => { endReason = "app_exit"; finish("app_exit"); };
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);

    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      window.clearInterval(beat);
      untrack();
      cancelled = true;
      finish(endReason);
      handle?.destroy();
    };
  }, [title, createPlayer, sessionId, onQoe, drmFetch]);

  return (
    <section className="player" role="region" aria-label="Player">
      <video ref={videoRef} className="video" playsInline aria-label={title.name} />
      <div className="hud" aria-live="polite">
        <h2>{title.name}</h2>
        <p>{stats.ttffMs === undefined ? "Starting…" : `Time to first frame: ${stats.ttffMs} ms`}</p>
        {stats.kbps !== undefined && <p>Bitrate: {stats.kbps} kbps</p>}
        <p>Rebuffers: {stats.rebuffers}</p>
        {stats.error && <p role="alert">Error: {stats.error}</p>}
        <p className="hint">Back to return</p>
      </div>
    </section>
  );
}
