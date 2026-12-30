import { memo } from "react";
import { textures } from "./textures";
import {
  blocks,
  carColor,
  coast,
  docks,
  house,
  islands,
  manor,
  limits,
  locations,
  inland,
  ships,
  distance,
  deckDistance,
  type Point,
  type Box,
} from "./world";
import { radarRange, radarMark } from "./navigation";
import type { Vessel } from "./empire";
import type { Session } from "./session";

const footprints = (boxes: Box[]) =>
  boxes.map((b) => `M${b.x - b.w / 2} ${b.z - b.d / 2}h${b.w}v${b.d}h${-b.w}Z`).join("");
const buildings = footprints([...blocks, house, manor]);
const piers = footprints(docks);
const bounds = {
  x: limits.left,
  y: limits.top,
  width: limits.right - limits.left,
  height: limits.bottom - limits.top,
};
const ink = "#061c28",
  gold = "#ffca4d",
  cream = "#fff9eb";
const glyphs = {
  home: "M-5 0L0-4.8 5 0 M-3.5-1V4H3.5V-1 M0 4V1",
  market: "M-5-1H5L3.5-4H-3.5Z M-3.5-1V4H3.5V-1 M-1 4V1H1V4",
  fleet: "M0-2V5M-3-1H3M-5 1Q0 8 5 1M0-2A1.45 1.45 0 1 0-.01-2",
  shop: "M-4-1H4L5 4H-5ZM-2-1V-2A2 2 0 0 1 2-2V-1",
  pad: "M-3-4V4M3-4V4M-3 0H3",
  property: "M-5 4H5M-4 2V-1M0 2V-1M4 2V-1M-5-2L0-5 5-2Z",
  island: "M0 4Q-2-1 1-3M-4 0Q0-6 4 0M-3-3Q1-5 4-3",
};

// The aerial texture is baked at five pixels per world metre, north up.
// Keep collision footprints underneath it for slow or unavailable downloads.
const BaseMap = memo(function BaseMap() {
  return (
    <g pointerEvents="none" aria-hidden="true">
      <defs>
        <pattern id="ps-limit" width="12" height="12" patternUnits="userSpaceOnUse">
          <rect width="12" height="12" fill="#0b2634" />
          <path d="M0 12L12 0" stroke="#21404c" strokeWidth=".8" />
        </pattern>
      </defs>
      <rect x="-320" y="-380" width="760" height="760" fill="url(#ps-limit)" />
      <rect {...bounds} fill="#0b5268" />
      <rect {...bounds} width={coast - limits.left} fill="#55595b" />
      <path d={buildings} fill="#cfb99a" stroke="#e7d6b8" />
      <path d={piers} fill="#bf9267" />
      {islands.map((i) => (
        <circle key={i.name} cx={i.x} cy={i.z} r={i.r - 1} fill="#5b8255" stroke="#f4ddb3" strokeWidth="2" />
      ))}
      <image {...bounds} href={textures.coast} preserveAspectRatio="none" />
      <rect
        {...bounds}
        fill="none"
        stroke="#ffdf9b"
        strokeOpacity=".68"
        strokeDasharray="3 3"
        strokeWidth=".6"
      />
    </g>
  );
});

const Compass = memo(function Compass() {
  return (
    <g pointerEvents="none">
      <defs>
        <radialGradient id="ps-edge">
          <stop offset=".70" stopColor="#001621" stopOpacity="0" />
          <stop offset="1" stopColor="#001621" stopOpacity=".69" />
        </radialGradient>
        <linearGradient id="ps-bearing" x1="0" x2="0" y1="1" y2="0">
          <stop stopColor="#ddffff" stopOpacity=".46" />
          <stop offset="1" stopColor="#ddffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle r="99" fill="url(#ps-edge)" stroke={ink} strokeWidth="3" />
      <circle r="96.5" fill="none" stroke="#fff8dc" strokeOpacity=".8" strokeWidth=".85" />
      {Array.from({ length: 24 }, (_, i) =>
        i === 0 ? null : (
          <path
            key={i}
            stroke={cream}
            transform={`rotate(${15 * i})`}
            opacity={i % 6 === 0 ? 1 : 0.62}
            strokeWidth={i % 6 === 0 ? 1.8 : 0.9}
            d={i % 6 === 0 ? "M0-96V-90" : "M0-96V-93.5"}
          />
        ),
      )}
      <path d="M-4.5-94L0-99 4.5-94Z" fill={gold} />
      <text
        y="-82"
        textAnchor="middle"
        fontSize="12"
        fontWeight="800"
        fill="white"
        stroke={ink}
        strokeWidth="2.5"
        paintOrder="stroke"
      >
        N
      </text>
    </g>
  );
});

const heading = (yaw: number) => (yaw * 180) / Math.PI;

// The hull follows the ship's actual size and yaw. Only the small-scale
// chart and high-altitude view need a minimum size to keep it recognizable.
function VesselMark({
  id,
  ship,
  unit,
  selected,
  moving,
}: {
  id: number;
  ship: Vessel;
  unit: number;
  selected: boolean;
  moving: boolean;
}) {
  const { w, d, type } = ships[id];
  const size = Math.max(1, (21 * unit) / d);
  const hull = "M0-15Q5-12 5-5V13Q5 15 0 15T-5 13V-5Q-5-12 0-15Z";
  return (
    <g
      transform={`translate(${ship.x} ${ship.z}) rotate(${heading(ship.yaw)}) scale(${(w * size) / 10} ${(d * size) / 30})`}
      aria-label={ships[id].name}
      pointerEvents="none"
      strokeLinejoin="round"
    >
      {moving && <path d="M-5 9L-8 24L-2 14L0 29L2 14L8 24L5 9Z" fill="#d4ffff" opacity=".36" />}
      {selected && <path d={hull} stroke={gold} strokeWidth={2.4 + (3.8 * unit) / size} />}
      <path d={hull} stroke={ink} strokeWidth="2.4" />
      <path
        d={hull}
        fill={type === "yacht" ? "#e2e9e7" : "#6b7474"}
        stroke={ship.guards ? "#ff593e" : cream}
        strokeWidth="1.5"
      />
      {type === "yacht" ? (
        <path d="M-3 2V-3Q0-8 3-3V2Z" fill="#2a4754" />
      ) : (
        <>
          <path d="M-3.4-9H-.4V-1H-3.4Z" fill="#a03922" />
          <path d="M.4-9H3.4V-1H.4Z" fill="#224653" />
        </>
      )}
      <path d="M-4 4H4V11H-4Z" fill={cream} />
      <path d="M-3 6H3" stroke={ink} strokeWidth="1.5" />
    </g>
  );
}

export function MapView({ game, mini = false }: { game: Pick<Session, "v" | "track">; mini?: boolean }) {
  const { v } = game,
    { s } = v,
    p = s.player,
    b = s.boat;
  const goal = v.objective().dest;
  const range = radarRange(p.mode, b.speed);
  const unit = mini ? range / 100 : 1;
  const view = mini ? "-100 -100 200 200" : "-143 -211 410 422";
  const pin = radarMark(p, goal, range);
  // Highlight a visible target's hull instead of covering it with a second pin.
  const targetShip = mini && pin.meters >= range * 0.87 ? undefined : s.ships.find((a) => a === goal);
  const dest = mini && !targetShip ? pin : goal;
  // A selected icon shares its ring. At the rim the gold chevron replaces both.
  const marker = (a: Point) => (a === goal ? dest : a);
  const showPlace = (a: (typeof locations)[number]) => {
    if (!mini) return true;
    if (a === goal) return !pin.outside && pin.meters > 1;
    if (range >= 70 && a.type !== "home" && a.type !== "island") return false;
    const meters = distance(a, p);
    return meters < range * 0.91 && meters > range * 0.16;
  };
  const route = `M${p.x} ${p.z}L${dest.x} ${dest.z}`;
  const visible = (a: Point) => !mini || distance(a, p) < range * 1.1;
  const pos = (a: Point, yaw = 0, scale = 1) =>
    `translate(${a.x} ${a.z}) rotate(${heading(yaw)}) scale(${unit * scale})`;
  return (
    <svg
      className={mini ? "ps-radar" : "ps-map"}
      viewBox={view}
      aria-label="Mogadishu chart"
      onClick={
        mini
          ? undefined
          : (e) => {
              const matrix = e.currentTarget.getScreenCTM();
              if (!matrix) return;
              const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
              const waypoint = { x: q.x, z: q.y };
              if (inland(waypoint)) game.track(-1, waypoint);
            }
      }
    >
      <g transform={mini ? `scale(${1 / unit}) translate(${-p.x} ${-p.z})` : undefined}>
        <BaseMap />
        {!mini && (
          <g
            textAnchor="middle"
            fontSize="9.8"
            letterSpacing="2.3"
            fill="#e6faf7"
            fontWeight="600"
            stroke={ink}
            strokeWidth="2.2"
            paintOrder="stroke"
            pointerEvents="none"
          >
            <text x="114" y="-184">
              ARABIAN SEA
            </text>
            <text x="108" y="-69">
              BEACON CAY
            </text>
            <text x="178" y="111">
              PEARL ISLAND
            </text>
            <text x="47" y="182">
              SOUTH REEF
            </text>
          </g>
        )}
        {mini &&
          range < 90 &&
          s.cars.map(
            (a, i) =>
              a.hp > 0 &&
              visible(a) && (
                <g key={i} transform={`translate(${a.x} ${a.z}) rotate(${heading(a.yaw)})`}>
                  <rect
                    x="-1"
                    y="-2.1"
                    width="2"
                    height="4.2"
                    rx=".48"
                    fill={"#" + carColor(i).toString(16).padStart(6, "0")}
                    stroke="#17252c"
                    strokeWidth=".2"
                  />
                  <path d="M-.85-.78H.85M-.85 1.38H.85" stroke="#162734" strokeWidth=".58" />
                </g>
              ),
          )}
        {mini && (
          <g transform={pos(p, v.heading)}>
            <path d="M0 0L-36-57Q0-78 36-57Z" fill="url(#ps-bearing)" />
          </g>
        )}
        {pin.meters > 5 && (
          <g pointerEvents="none" strokeDasharray={`${unit * 3.5} ${unit * 4}`} strokeLinecap="round">
            <path d={route} stroke={ink} opacity=".7" strokeWidth={unit * 3.5} />
            <path d={route} stroke={gold} strokeWidth={unit * 2} />
          </g>
        )}
        {s.ships.map(
          (a, i) =>
            !a.respawn &&
            (!mini || distance(a, p) < range + ships[i].d / 2) && (
              <VesselMark
                key={i}
                id={i}
                ship={a}
                selected={targetShip === a}
                unit={unit}
                moving={a.hp > 0 && deckDistance(a, b, ships[i]) >= 6}
              />
            ),
        )}
        {locations.map(
          (a, i) =>
            showPlace(a) && (
              <g
                key={a.name}
                style={mini ? undefined : { cursor: "pointer" }}
                aria-label={a.name}
                transform={pos(marker(a))}
                onClick={
                  mini
                    ? undefined
                    : (e) => {
                        e.stopPropagation();
                        game.track(i);
                      }
                }
              >
                <circle
                  r={mini ? 7.4 : 7.8}
                  fill={ink}
                  stroke={i === 0 ? "#69fbcc" : cream}
                  strokeWidth="1.2"
                />
                {mini ? (
                  <path
                    d={glyphs[a.type]}
                    stroke={i === 0 ? "#69fbcc" : cream}
                    fill="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.5"
                  />
                ) : (
                  <text textAnchor="middle" fontSize="10.6" y="3.8" fontWeight="700" fill={cream}>
                    {i + 1}
                  </text>
                )}
              </g>
            ),
        )}
        {s.enemies.map(
          (e, i) =>
            e.hp > 0 &&
            visible(e) &&
            (e.kind === "rival" || s.stars > 0) && (
              <path
                key={i}
                transform={pos(e)}
                pointerEvents="none"
                d="M0-5L4.9 3.7H-4.9Z"
                fill="#ff6048"
                stroke="#3b1917"
                strokeWidth="1.25"
              />
            ),
        )}
        {v.escorts.map(
          (a, i) =>
            a.active &&
            visible(a) && (
              <path
                key={i}
                transform={pos(a, a.yaw)}
                d="M0-7L4 0V6H-4V0Z"
                fill="#62f1b9"
                stroke={ink}
                strokeWidth="1.5"
              />
            ),
        )}
        {mini && p.mode === "helm" && (
          <g transform={pos(p, b.yaw)} pointerEvents="none">
            <path d="M-7-14L0-20 7-14" fill="none" stroke={ink} strokeWidth="5" />
            <path d="M-7-14L0-20 7-14" fill="none" stroke="#59dafa" strokeWidth="2.4" />
          </g>
        )}
        {p.deck !== -1 && visible(b) && !(mini && b === goal && pin.outside) && (
          <g transform={pos(marker(b), b.yaw)} pointerEvents="none">
            <path d="M0-8Q4.5-6 4.5 0V7H-4.5V0Q-4.5-6 0-8Z" fill="#59dafa" stroke={ink} strokeWidth="1.8" />
            <path d="M-2.5 0Q0-2 2.5 0V3H-2.5Z" fill={ink} />
          </g>
        )}
        {!targetShip && pin.meters > 1 && (
          <g transform={pos(dest)} pointerEvents="none">
            {mini && pin.outside ? (
              <path
                d="M0-7L8 5L0 2L-8 5Z"
                transform={`rotate(${heading(Math.atan2(goal.x - p.x, p.z - goal.z))})`}
                fill={gold}
                stroke={ink}
                strokeWidth="1.4"
              />
            ) : (
              <g fill="none">
                <circle r="10" stroke={ink} strokeWidth="3.8" opacity=".85" />
                <circle r="10" stroke={gold} strokeWidth="2.1" />
              </g>
            )}
          </g>
        )}
        <path
          pointerEvents="none"
          transform={pos(p, v.heading, mini ? 1 : 0.88)}
          d="M0-11L7.3 7L0 4L-7.3 7Z"
          fill="white"
          stroke={ink}
          strokeLinejoin="round"
          strokeWidth="2.15"
        />
      </g>
      {mini && <Compass />}
    </svg>
  );
}
export function Chart({ game }: { game: Session }) {
  const { v } = game;
  function choose(i: number) {
    game.track(i);
  }
  return (
    <div className="ps-chart">
      <MapView game={game} />
      <div>
        <p>
          Tap to set a waypoint. Gold traces your course. Red marks threats, green your fleet and blue your
          boat. The white arrow follows your view.
        </p>
        <button onClick={() => choose(-1)}>Follow objective</button>
        <button onClick={() => choose(-2)}>Your boat · {Math.round(distance(v.s.boat, v.s.player))} m</button>
        {locations.map((l, i) => (
          <button key={l.name} onClick={() => choose(i)}>
            {i + 1} &nbsp; {l.name}
          </button>
        ))}
      </div>
    </div>
  );
}
