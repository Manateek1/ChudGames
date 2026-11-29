import { Waves } from "@phosphor-icons/react";
import { fishYield, HEALTHY_HIGH, HEALTHY_LOW, OXYGEN_MAX, waterCondition } from "./oxygen";
import type { Farm } from "./farm";

const height = (o: number) => 47 - 38 * fishYield(o);
const curve = Array.from({ length: OXYGEN_MAX + 1 }, (_, o) => `${o},${height(o)}`).join(" ");
export function OxygenCare({ farm, busy, mix }: { farm: Farm; busy: boolean; mix: () => void }) {
  const o = farm.oxygen;
  return (
    <section className="oxygen-card" aria-label="Oxygen and fish income">
      <div>
        <strong>{waterCondition(o)} oxygen</strong>
        <b>{Math.round(o)}%</b>
      </div>
      <svg viewBox="0 0 145 51" preserveAspectRatio="none" aria-hidden="true">
        <rect x={HEALTHY_LOW} y="2" width={HEALTHY_HIGH - HEALTHY_LOW} height="47" rx="2" fill="#dbeed5" />
        <polyline
          points={curve}
          fill="none"
          stroke="#396e55"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
        <line x1={o} x2={o} y1={height(o)} y2="50" stroke="#47594b" strokeDasharray="2 2" />
        <circle cx={o} cy={height(o)} r="2.8" fill="#aa432b" />
      </svg>
      <small>
        Low <span>Healthy 72–104%</span> High
      </small>
      <p>
        <b>Fish income · {Math.round(fishYield(o) * 100)}%</b>
        <br />
        {o < HEALTHY_LOW
          ? "Fish slow down as oxygen falls. Mix the water now. Removing bottom mud also eases the next night’s drop."
          : o > HEALTHY_HIGH
            ? "A bloom can push oxygen too high in sunlight. Mix the surface to let excess gas escape. Reduce duck manure if the water is very green."
            : "Fish are earning their full rate. Watch for oxygen dips before dawn, especially after a cloudy day."}
      </p>
      <button className="pond-line" onClick={mix} disabled={busy || farm.mixCooldown > 0}>
        <Waves />
        {farm.mixCooldown ? `Mix again in ${farm.mixCooldown}s` : "Mix surface water"}
      </button>
    </section>
  );
}
