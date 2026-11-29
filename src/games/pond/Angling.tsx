import { useEffect, useRef, useState } from "react";
import { FishSimple } from "@phosphor-icons/react";
import { BITE_AT, carp, type Carp, ESCAPE_AT, strike, tension } from "./village";

interface Props {
  paused: boolean;
  relaxed: boolean;
  stocked: Carp[];
  onLand: (perfect: boolean, lure?: Carp) => string;
  onCast: (active: boolean) => void;
}
export function Angling({ paused, relaxed, onLand, onCast, stocked }: Props) {
  const [lure, setLure] = useState<Carp | "mixed">("mixed");
  const [casting, setCasting] = useState(false);
  const [biting, setBiting] = useState(false);
  const [result, setResult] = useState("");
  const elapsed = useRef(0),
    active = useRef(false),
    needle = useRef<HTMLSpanElement>(null);
  function finish(message: string) {
    active.current = false;
    setCasting(false);
    setResult(message);
    onCast(false);
  }
  useEffect(() => {
    if (!casting || paused) return;
    let frame = 0,
      last = performance.now(),
      lastBite = false;
    function resetClock() {
      last = performance.now();
    }
    function tick(now: number) {
      if (!active.current) return;
      if (!document.hidden) elapsed.current += Math.max(0, now - last) / 1000;
      last = now;
      if (!relaxed && elapsed.current >= ESCAPE_AT) {
        active.current = false;
        setCasting(false);
        setResult("The carp slipped away. Cast again.");
        onCast(false);
        return;
      }
      if (elapsed.current >= BITE_AT && lastBite === false) {
        lastBite = true;
        setBiting(true);
      }
      if (needle.current) needle.current.style.left = 100 * (relaxed ? 0.68 : tension(elapsed.current)) + "%";
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    document.addEventListener("visibilitychange", resetClock);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", resetClock);
    };
  }, [casting, paused, relaxed, onCast]);
  function useRod() {
    if (paused) return;
    if (!active.current) {
      active.current = true;
      elapsed.current = 0;
      setResult("");
      setBiting(false);
      setCasting(true);
      onCast(true);
      return;
    }
    const hit = strike(elapsed.current, relaxed);
    finish(
      hit === "miss"
        ? "The hook came up empty. Try the green band."
        : onLand(hit === "perfect", lure === "mixed" ? undefined : lure),
    );
  }
  return (
    <section className={"pond-angling" + (casting ? " casting" : "")} aria-label="Fishing jetty">
      <div className="rod-control">
        <button onClick={useRod} disabled={paused || (casting && !biting)}>
          <FishSimple weight="duotone" />
          {casting ? (biting ? "Reel in" : "Waiting for a bite…") : "Cast line"}
        </button>
        <span role="status">
          {casting
            ? biting
              ? relaxed
                ? "A bite! Reel in."
                : "Reel while the marker is in the green band. Gold is a perfect catch."
              : "Watch the float."
            : result || "Catch, measure and release carp for the village."}
        </span>
        {stocked.length > 1 && (
          <label className="rod-lure">
            Lure
            <select
              aria-label="Fishing lure"
              disabled={casting || paused}
              value={lure}
              onChange={(e) => setLure(e.target.value as Carp | "mixed")}
            >
              <option value="mixed">Any carp</option>
              {carp
                .filter((s) => stocked.includes(s.id))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.lure} · {s.name}
                  </option>
                ))}
            </select>
          </label>
        )}
      </div>
      {casting && !relaxed && (
        <div className="rod-meter" aria-hidden="true">
          <i />
          <b />
          <span ref={needle} />
        </div>
      )}
    </section>
  );
}
