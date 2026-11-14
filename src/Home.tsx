import { useEffect, useRef } from "react";
import type { Focus, Home as HomeData, Title } from "@fire-channel/web-core";

const label = (t: Title) => `${t.name}, ${t.year}, ${Math.round(t.durationSec / 60)} min`;

export function Home({ home, focus }: { home: HomeData; focus: Focus }) {
  const refs = useRef<(HTMLButtonElement | null)[][]>([]);
  useEffect(() => {
    const el = refs.current[focus.row]?.[focus.col];
    el?.focus();
    el?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [focus]);

  return (
    <main className="home">
      <h1 className="brand">fire_channel</h1>
      {home.rails.map((rail, r) => (
        <section key={rail.id} className="rail" aria-labelledby={`rail-${rail.id}`}>
          <h2 id={`rail-${rail.id}`}>{rail.name}</h2>
          <div className="tiles">
            {rail.titles.map((t, c) => (
              <button
                key={t.id}
                ref={(el) => { (refs.current[r] ??= [])[c] = el; }}
                className="tile"
                aria-label={label(t)}
                tabIndex={focus.row === r && focus.col === c ? 0 : -1}
                style={{ background: `linear-gradient(135deg, ${t.accent}, #111)` }}
              >
                <span className="tile-name">{t.name}</span>
                <span className="tile-meta">{t.year} · {t.stream.format.toUpperCase()}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
