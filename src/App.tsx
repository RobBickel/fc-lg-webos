import { useCallback, useEffect, useState } from "react";
import { moveFocus, type Focus, type Home as HomeData, type QoeEvent, type Title } from "@fire-channel/web-core";
import fixture from "@fire-channel/contracts/fixtures/home.json";
import { Home } from "./Home";
import { Player } from "./Player";
import { isBack, isOk } from "./keys";
import type { PlayerFactory } from "./playerEngine";

const home = fixture as HomeData;
const rowLengths = home.rails.map((r) => r.titles.length);
const logQoe = (e: QoeEvent) => console.info("[qoe]", JSON.stringify(e));

export function App({ createPlayer, onQoe = logQoe, drmFetch }: { createPlayer: PlayerFactory; onQoe?: (e: QoeEvent) => void; drmFetch?: typeof fetch }) {
  const [focus, setFocus] = useState<Focus>({ row: 0, col: 0 });
  const [playing, setPlaying] = useState<Title | null>(null);

  const onKey = useCallback((e: KeyboardEvent) => {
    if (playing) {
      if (isBack(e)) { e.preventDefault(); setPlaying(null); }
      return;
    }
    if (isOk(e)) { e.preventDefault(); setPlaying(home.rails[focus.row].titles[focus.col]); return; }
    const next = moveFocus(focus, e.key, rowLengths);
    if (next !== focus) { e.preventDefault(); setFocus(next); }
  }, [focus, playing]);

  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onKey]);

  return playing
    ? <Player title={playing} createPlayer={createPlayer} onQoe={onQoe} drmFetch={drmFetch} />
    : <Home home={home} focus={focus} />;
}
