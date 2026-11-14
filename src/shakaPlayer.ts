import shaka from "shaka-player";
import type { PlayerFactory } from "./playerEngine";

/** Shaka Player plays both HLS and DASH on webOS's Chromium-based runtime via MSE/EME. */
export const createShakaPlayer: PlayerFactory = (video, stream, { qoe, drm, session }) => {
  shaka.polyfill.installAll();
  const player = new shaka.Player();
  let destroyed = false;

  // CMCD (CTA-5004, architecture §3.4) as a query parameter: headers would force a CORS preflight on every segment.
  player.configure({ cmcd: { enabled: true, useHeaders: false, sessionId: session.sessionId, contentId: session.titleId } });
  if (drm) {
    // ClearKey via EME. Our license server speaks the W3C ClearKey JSON format, so Shaka needs only the URL and the token.
    player.configure({ drm: { servers: { "org.w3.clearkey": drm.licenseUrl } } });
    player.getNetworkingEngine()!.registerRequestFilter((type: number, request: any) => {
      if (type === shaka.net.NetworkingEngine.RequestType.LICENSE) request.headers["Authorization"] = `Bearer ${drm.token}`;
    });
  }
  const onPlaying = () => qoe.firstFrame();
  video.addEventListener("playing", onPlaying);
  player.addEventListener("buffering", (e: any) => (e.buffering ? qoe.stalled() : qoe.resumed()));
  player.addEventListener("adaptation", () => {
    const active = player.getVariantTracks().find((t: any) => t.active);
    if (active?.bandwidth) qoe.bitrate(Math.round(active.bandwidth / 1000));
  });
  player.addEventListener("error", (e: any) => qoe.error(`SHAKA_${e.detail?.code ?? "UNKNOWN"}`));

  (async () => {
    await player.attach(video);
    if (destroyed) return;
    await player.load(stream.url);
    const active = player.getVariantTracks().find((t: any) => t.active);
    if (active?.bandwidth) qoe.bitrate(Math.round(active.bandwidth / 1000));
    await video.play().catch(() => qoe.error("AUTOPLAY_BLOCKED"));
  })().catch((err) => qoe.error(`SHAKA_${err?.code ?? "LOAD_FAILED"}`));

  return {
    destroy() {
      destroyed = true;
      video.removeEventListener("playing", onPlaying);
      void player.destroy(); // the Player component ends the QoE session; it knows why playback stopped

    },
  };
};
