import { createRoot } from "react-dom/client";
import { createEventSender, type QoeEvent } from "@fire-channel/web-core";
import { App } from "./App";
import { createShakaPlayer } from "./shakaPlayer";
import "./styles.css";

// QoE and engagement events go to fc-qoe-ingest (architecture §2), batched; final flush when the app is hidden or closed.
const sender = createEventSender({ url: import.meta.env.VITE_QOE_URL ?? "http://localhost:8092/v1/events" });
window.addEventListener("pagehide", () => void sender.flush({ final: true }));
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") void sender.flush({ final: true }); });
const onQoe = (e: QoeEvent) => { console.info("[qoe]", JSON.stringify(e)); sender.push(e); };

createRoot(document.getElementById("root")!).render(<App createPlayer={createShakaPlayer} onQoe={onQoe} />);
