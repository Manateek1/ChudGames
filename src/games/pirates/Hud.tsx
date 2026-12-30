import {
  Backpack,
  Coins,
  Heart,
  Lightning,
  Pause,
  Crosshair,
  MagnifyingGlassPlus,
  ArrowFatUp,
  Wrench,
  PersonSimpleRun,
  Compass,
  ShieldCheck,
} from "@phosphor-icons/react";
import { sightHeight } from "./aim";
import { MapView } from "./Chart";
import { bearing, distance, wrap, clamp, ships, deckDistance } from "./world";
import { earned, maxHP, maxHull, points } from "./empire";
import type { Session } from "./session";
import type { ReactNode } from "react";

const headings = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const letters = ["E", "Q", "G", "T"];
export function Hud({ game, showFps }: { game: Session; showFps: boolean }) {
  const { v, touch } = game,
    { s } = v,
    p = s.player;
  const riding = p.mode === "car" || p.deck === -1;
  const hp = riding ? (p.mode === "car" ? s.cars[p.car].hp / 110 : s.boat.hp / maxHull(s)) : p.hp / maxHP(s);
  const actions = v.actions(),
    goal = v.objective();
  const angle = (v.heading * 180) / Math.PI;
  const diff = (wrap(bearing(p, goal.dest) - v.heading) * 180) / Math.PI;
  const meters = Math.round(distance(p, goal.dest));
  const foe = s.ships.findIndex(
    (a, i) =>
      !a.respawn &&
      a.guards &&
      deckDistance(a, p, ships[i]) < 51 &&
      (p.deck === i || Math.abs(wrap(bearing(p, a) - v.heading)) < 0.68),
  );
  const rival = foe >= 0 ? s.ships[foe] : null;
  const hold = (key: string, label: string, icon: ReactNode) => (
    <button
      aria-label={label}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        game.hold(key);
      }}
      onLostPointerCapture={() => game.buttons.delete(key)}
    >
      {icon}
    </button>
  );
  return (
    <>
      <div className={"ps-stick" + (!touch || v.panel ? " ps-hidden" : "")} aria-label="Move">
        <i />
      </div>
      {!v.panel && (
        <div className={"ps-hud" + (touch ? " ps-touch" : "")} data-mode={p.mode}>
          {s.time - v.lastHit < 0.38 && <div className="ps-damage" />}
          <button className="ps-goal" onClick={() => game.show("Jobs")}>
            <small>{goal.detail}</small>
            <b>{goal.name}</b>
          </button>
          <button className="ps-compass" aria-label="Open chart" onClick={() => game.show("Chart")}>
            {Array.from({ length: 17 }, (_, i) => {
              const n = Math.round(angle / 11.25) + i - 8;
              return (
                <span key={n} style={{ left: 50 + (n * 11.25 - angle) * 0.69 + "%" }}>
                  {n % 4 === 0 ? headings[(n / 4 + 8) % 8] : ""}
                </span>
              );
            })}
            <i>▼</i>
            {meters > 4 && (s.sailed || v.chosen !== -1 || v.target || !v.atBoat) && (
              <strong style={{ left: clamp(50 + diff * 0.69, 10, 90) + "%" }}>
                {diff < -65 ? "‹ " : ""}◆ {meters} m{diff > 65 ? " ›" : ""}
              </strong>
            )}
          </button>
          <div className="ps-balance">
            <Coins weight="fill" />
            {earned(s.bank)}
            <button aria-label="Pause" onClick={() => game.show("Pause")}>
              <Pause weight="fill" />
            </button>
          </div>
          <div className="ps-telemetry">
            {showFps && <span>{Math.round(game.rate.value)} FPS</span>}
            {s.stars > 0 && <b>Police · {Math.ceil(s.stars)}s</b>}
            {v.friendly && <span>Sheltered</span>}
            {p.loose > 0 && <span>+{earned(p.loose)} loose</span>}
          </div>
          {(game.slot.error || (v.messageUntil > s.time && s.notice)) && (
            <div className="ps-notice" role="status">
              {game.slot.error || s.notice}
            </div>
          )}
          {rival && (
            <div className="ps-threat">
              <b>{ships[foe].name}</b> · {rival.guards} {rival.guards === 1 ? "guard" : "guards"}
              {rival.hp > 0 && p.deck !== foe ? (
                <div>
                  <i style={{ width: (rival.hp / ships[foe].hp) * 100 + "%" }} />
                </div>
              ) : (
                <span className="ps-exposed"> · Crew exposed</span>
              )}
            </div>
          )}
          {!v.friendly && !v.climb && (p.mode !== "swim" || v.aiming) && (
            <svg
              className="ps-reticle"
              viewBox="0 0 32 32"
              style={{ top: sightHeight(p.mode) * 100 + "%" }}
              aria-hidden="true"
            >
              <circle cx="16" cy="16" r="1.9" fill="white" />
              <path
                d="M16 3v6 M16 23v6 M3 16h6 M23 16h6"
                stroke="white"
                strokeWidth="2"
                strokeLinecap="round"
              />
              {s.time - v.lastStrike < 0.19 && (
                <path d="M6 6l5 5 M21 21l5 5 M6 26l5-5 M21 11l5-5" stroke="#ffca50" strokeWidth="2.6" />
              )}
            </svg>
          )}
          <div className="ps-vitals">
            <button aria-label="Navigation map" onClick={() => game.show("Chart")}>
              <MapView game={game} mini />
              {meters > 8 && <span className="ps-distance">◆ {meters} m</span>}
            </button>
            <label>
              {riding ? <ShieldCheck weight="fill" /> : <Heart weight="fill" />}
              <i>
                <span style={{ width: clamp(hp * 100, 0, 100) + "%" }} />
              </i>
            </label>
            <label>
              <Lightning weight="fill" />
              <i>
                <span style={{ width: p.stamina + "%" }} />
              </i>
            </label>
          </div>
          <div className="ps-actions">
            {actions.map((a, i) => (
              <button key={a.name + i} onClick={() => game.interact(i)}>
                {!touch && <kbd>{letters[i]}</kbd>}
                {a.name}
              </button>
            ))}
          </div>
          <button className="ps-bag" aria-label="Captain menu" onClick={() => game.show("Captain")}>
            <Backpack size={31} />
            {!touch && <kbd>Tab</kbd>}Captain{points(s) > 0 && <sup>{points(s)}</sup>}
          </button>
          {touch && (
            <div className="ps-combat">
              {hold("KeyR", "Repair", <Wrench />)}
              {hold("run", "Sprint", <PersonSimpleRun />)}
              <button aria-label="Jump" onPointerDown={() => game.jump()}>
                <ArrowFatUp />
              </button>
              {(p.mode === "foot" || p.mode === "swim") && hold("aim", "Aim", <MagnifyingGlassPlus />)}
              {hold("KeyF", "Fire", <Crosshair />)}
            </div>
          )}
          {!touch && !s.sailed && s.time < 10 && (
            <button className="ps-hint" onClick={() => game.show("Guide")}>
              <Compass /> H &nbsp; Controls
            </button>
          )}
        </div>
      )}
    </>
  );
}
