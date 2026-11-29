import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { Sun, MoonStars, CloudSun, Drop, Waves } from "@phosphor-icons/react";
import type { AppSettings } from "../../types/arcade";
import { DAY, dawnForecast, night, type Farm } from "./farm";
import { fishYield, HEALTHY_LOW, waterCondition } from "./oxygen";
import type { createPond } from "./scene";

export function PondView({
  farm,
  casting,
  paused,
  settings,
  onFeed,
  onCare,
  onFps,
}: {
  farm: Farm;
  casting: boolean;
  paused: boolean;
  settings: AppSettings;
  onFeed: () => void;
  onCare: () => void;
  onFps: (n: number) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const world = useRef<ReturnType<typeof createPond> | null>(null);
  const [view, setView] = useState<"loading" | "ready" | "lost">("loading");
  const [attempt, setAttempt] = useState(0);
  const dawn = useMemo(() => dawnForecast(farm), [farm]);
  const lowDawn = dawn !== null && dawn < HEALTHY_LOW;
  const sync = useEffectEvent(() =>
    world.current?.sync(farm, paused, settings.reducedMotion, casting, lowDawn),
  );
  const feed = useEffectEvent(onFeed),
    fps = useEffectEvent(onFps);
  useEffect(() => {
    sync();
  }, [farm, paused, settings.reducedMotion, casting]);
  useEffect(() => {
    const el = host.current!;
    let disposed = false;
    const lost = (event: Event) => {
      event.preventDefault();
      world.current?.dispose();
      world.current = null;
      setView("lost");
    };
    el.addEventListener("webglcontextlost", lost, true);
    void import("./scene")
      .then(({ createPond }) => {
        if (disposed) return;
        world.current = createPond(
          el,
          settings.graphicsQuality,
          () => feed(),
          (n) => fps(n),
        );
        sync();
        setView("ready");
      })
      .catch(() => {
        if (!disposed) setView("lost");
      });
    return () => {
      disposed = true;
      el.removeEventListener("webglcontextlost", lost, true);
      world.current?.dispose();
      world.current = null;
    };
  }, [settings.graphicsQuality, attempt]);
  const day = 1 + Math.floor(farm.time / DAY),
    cloudy = day % 3 === 0,
    dark = night(farm);
  const output = fishYield(farm.oxygen);
  const Sky = dark ? MoonStars : cloudy ? CloudSun : Sun;
  return (
    <div className={"pond-view " + (dark ? "pond-night" : "")}>
      <div className="pond-weather">
        <Sky weight="duotone" /> Day {day}
        <span>·</span>
        {dark ? "Night" : cloudy ? "Cloudy" : "Sunny"}
      </div>
      <button
        className={"pond-health " + (waterCondition(farm.oxygen) !== "Healthy" ? "pond-health-low" : "")}
        onClick={onCare}
        title="Open oxygen care"
      >
        <Drop weight="duotone" /> {Math.round(farm.oxygen)}% O₂ · {waterCondition(farm.oxygen)}
      </button>
      <div
        className="pond-canvas"
        ref={host}
        role="img"
        aria-label="Overhead 3D carp farm. Drag to rotate, scroll or pinch to zoom, and tap the water to feed."
      />
      {(output <= 0.5 || dawn !== null) && view !== "lost" && (
        <button
          onClick={onCare}
          className={"pond-distress" + (output > 0.5 && !lowDawn ? " pond-watch" : "")}
        >
          <Waves weight="duotone" />
          <span>
            {output <= 0.5 && (
              <>
                <strong>{output === 0 ? "Fish sales paused" : "Fish are struggling"}</strong>
                {farm.oxygen < HEALTHY_LOW ? "Low oxygen. Mix the water." : "Excess oxygen. Mix the water."}
              </>
            )}
            {dawn !== null && <strong>Night watch · {Math.round(dawn)}% O₂ at dawn</strong>}
            {dawn !== null &&
              output > 0.5 &&
              (lowDawn ? "Low oxygen expected. Open pond care." : "Estimate at current settings.")}
          </span>
        </button>
      )}
      {view === "lost" && (
        <div className="pond-fallback">
          <span>3D view unavailable</span>
          <button
            onClick={() => {
              setView("loading");
              setAttempt((a) => a + 1);
            }}
          >
            Retry 3D
          </button>
        </div>
      )}
    </div>
  );
}
