import type { QoeSession, Stream } from "@fire-channel/web-core";

/** drm: present for protected titles; the engine must send license requests to licenseUrl with the bearer token. */
export interface PlayerHooks { qoe: QoeSession; session: { sessionId: string; titleId: string }; drm?: { licenseUrl: string; token: string } }
export interface PlayerHandle { destroy(): void }
/** Abstracts the playback engine so UI tests can run without one, and so the engine can be swapped per platform. */
export type PlayerFactory = (video: HTMLVideoElement, stream: Stream, hooks: PlayerHooks) => PlayerHandle;
