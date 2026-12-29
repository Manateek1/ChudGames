import { blocks, docks, house, islands, manor, locations, ships, distance, type Point } from "./world";
import type { Session } from "./session";

const buildings = [...blocks, ...docks, house, manor]
  .map((b) => "M" + (b.x - b.w / 2) + " " + (b.z - b.d / 2) + "h" + b.w + "v" + b.d + "h" + -b.w + "Z")
  .join("");
export function MapView({ game, mini = false }: { game: Session; mini?: boolean }) {
  const { v } = game,
    { s } = v,
    p = s.player,
    b = s.boat;
  const goal = v.objective(),
    r = mini ? 1.55 : 4.8;
  const view = mini ? [p.x - 45, p.z - 45, 90, 90] : [-143, -211, 410, 422];
  function mark(point: Point) {
    game.track(-1, point);
  }
  return (
    <svg
      className={mini ? "ps-radar" : "ps-map"}
      viewBox={view.join(" ")}
      aria-label="Mogadishu chart"
      onClick={
        mini
          ? undefined
          : (e) => {
              const matrix = e.currentTarget.getScreenCTM();
              if (!matrix) return;
              const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
              mark({ x: point.x, z: point.y });
            }
      }
    >
      <rect x="-400" y="-400" width="900" height="900" fill="#083b4b" />
      <rect x="-140" y="-206" width="131" height="412" fill="#745e48" />
      <path d={buildings} fill="#cea270" />
      {islands.map((i) => (
        <circle key={i.name} cx={i.x} cy={i.z} r={i.r} fill="#c4a774" />
      ))}
      {locations.map((l, i) => (
        <g key={l.name}>
          <circle cx={l.x} cy={l.z} r={r} fill={i === 0 ? "#5bfecd" : "#fff4c9"} />
          {!mini && (
            <text
              x={l.x + 7}
              y={l.z - 4}
              fontSize="10"
              fill="white"
              stroke="#0f3640"
              strokeWidth="2.8"
              paintOrder="stroke"
            >
              {i + 1}
            </text>
          )}
        </g>
      ))}
      {s.ships.map(
        (a, i) =>
          !a.respawn && (
            <rect
              key={i}
              x={a.x - ships[i].w / 2}
              y={a.z - ships[i].d / 2}
              width={ships[i].w}
              height={ships[i].d}
              rx="3"
              fill={a.guards ? "#f6785d" : "#8caaa7"}
              transform={"rotate(" + (a.yaw * 180) / Math.PI + " " + a.x + " " + a.z + ")"}
            />
          ),
      )}
      {s.enemies.map(
        (e, i) =>
          e.hp > 0 &&
          (e.kind === "rival" || s.stars > 0) && <circle key={i} cx={e.x} cy={e.z} r={r} fill="#f46c54" />,
      )}
      {v.escorts.map((a, i) => a.active && <circle key={i} cx={a.x} cy={a.z} r={r * 1.3} fill="#64e7b8" />)}
      <circle cx={b.x} cy={b.z} r={r * 1.5} fill="#35cfff" />
      <circle
        cx={goal.dest.x}
        cy={goal.dest.z}
        r={r * 1.95}
        fill="none"
        stroke="#ffcc63"
        strokeWidth={mini ? 1.15 : 2.4}
      />
      <path
        d="M0 -4 L3 3 L0 2 L-3 3 Z"
        fill="#fff"
        stroke="#093844"
        strokeWidth=".66"
        transform={
          "translate(" +
          p.x +
          " " +
          p.z +
          ") rotate(" +
          (v.heading * 180) / Math.PI +
          ") scale(" +
          (mini ? 1.32 : 2.8) +
          ")"
        }
      />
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
        <p>Tap the water or choose a waypoint. Red marks rivals and green marks your fleet.</p>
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
