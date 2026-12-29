import { memo } from "react";
import {
  blocks,
  docks,
  house,
  islands,
  manor,
  locations,
  inland,
  ships,
  distance,
  type Point,
  type Box,
} from "./world";
import { radarRange, radarMark } from "./navigation";
import type { Session } from "./session";

const footprints = (boxes: Box[], pad = 0) =>
  boxes
    .map(
      (b) =>
        `M${b.x - b.w / 2 - pad} ${b.z - b.d / 2 - pad}h${b.w + pad * 2}v${b.d + pad * 2}h${-b.w - pad * 2}Z`,
    )
    .join("");
const buildings = footprints([...blocks, house, manor]);
const roadEdges = footprints([...blocks, house, manor], 1.55);
const piers = footprints(docks);
const sea = "#083749",
  ink = "#061f2e",
  gold = "#ffd069",
  cream = "#ffedc6";
const labels = ["N", "E", "S", "W"];
const glyphs = {
  home: "M-5 0L0-4.8 5 0 M-3.5-1V4H3.5V-1 M0 4V1",
  market: "M-5-1H5L3.5-4H-3.5Z M-3.5-1V4H3.5V-1 M-1 4V1H1V4",
  fleet: "M0-2V5M-3-1H3M-5 1Q0 8 5 1M0-2A1.45 1.45 0 1 0-.01-2",
  shop: "M-4-1H4L5 4H-5ZM-2-1V-2A2 2 0 0 1 2-2V-1",
  pad: "M-3-4V4M3-4V4M-3 0H3",
  property: "M-5 4H5M-4 2V-1M0 2V-1M4 2V-1M-5-2L0-5 5-2Z",
  island: "M0 4Q-2-1 1-3M-4 0Q0-6 4 0M-3-3Q1-5 4-3",
};
const BaseMap = memo(function BaseMap() {
  return (
    <>
      <defs>
        <pattern id="ps-coordinates" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M24 0H0V24" fill="none" stroke="#abe8dd" strokeOpacity=".19" strokeWidth=".52" />
          <path d="M0 1.8V0H1.8" fill="none" stroke="#dedbb8" strokeOpacity=".5" strokeWidth=".54" />
        </pattern>
        <linearGradient id="ps-shelf">
          <stop stopColor="#237679" />
          <stop offset="1" stopColor={sea} />
        </linearGradient>
        <radialGradient id="ps-isle">
          <stop stopColor="#308c86" />
          <stop offset="1" stopColor={sea} />
        </radialGradient>
      </defs>
      <rect x="-440" y="-445" width="920" height="920" fill={sea} />
      <rect x="-10" y="-215" width="65" height="430" fill="url(#ps-shelf)" />
      <g stroke="#9ecbc2" strokeOpacity=".26" strokeWidth=".66" fill="none">
        <path d="M7-210 Q-1-145 8-100 T7-20 T7 64 T6 146 L8 211" />
        <path d="M14-210 Q24-166 19-117 T17-28 Q27 6 19 46 T25 130 L19 211" />
        <path d="M37-210 Q30-160 38-110 T39-36 Q27-10 36 32 T39 160 L35 211" />
      </g>
      {islands.map((i) => (
        <g key={i.name} transform={`translate(${i.x} ${i.z})`}>
          <circle r={i.r + 34} fill="url(#ps-isle)" />
          <circle r={i.r + 9} fill="none" stroke="#77c4b3" strokeWidth=".75" opacity=".5" />
          <circle r={i.r + 18} fill="none" stroke="#77c4b3" strokeWidth=".75" opacity=".3" />
          <circle r={i.r} fill="#b9b47c" stroke="#ecd49f" strokeWidth="2.4" />
          <circle r={i.r * 0.72} fill="#588070" stroke="#7a946c" strokeWidth="2.7" />
        </g>
      ))}
      <path d="M-141-207H-9V207H-141Z" fill="#736b59" stroke="#edd1a0" strokeWidth="1.3" />
      <path d={roadEdges} fill="#bbb491" stroke="#cebf9a" strokeWidth=".56" />
      <path d={buildings} fill="#b39978" stroke="#4d4d43" strokeWidth=".59" />
      <path d={buildings} transform="translate(-.8 -1.1)" fill="#e6cba0" />
      <path d={piers} stroke="#f5daa7" strokeWidth=".8" fill="#ab855d" />
      <path
        d="M-18-204V204M-44-204V204M-66-204V204M-88-204V204M-110-204V204"
        stroke="#f5dcbc"
        opacity=".52"
        strokeDasharray="2 2"
        fill="none"
        strokeWidth=".53"
      />
      <rect x="-430" y="-445" width="910" height="910" fill="url(#ps-coordinates)" />
      <rect
        x="-139"
        y="-205"
        width="396"
        height="410"
        fill="none"
        stroke="#ffd795"
        strokeDasharray="4 5"
        strokeOpacity=".5"
      />
    </>
  );
});

const Compass = memo(function Compass() {
  return (
    <g pointerEvents="none">
      <defs>
        <radialGradient id="ps-edge">
          <stop offset=".66" stopColor="#001621" stopOpacity="0" />
          <stop offset="1" stopColor="#001621" stopOpacity=".77" />
        </radialGradient>
        <linearGradient id="ps-bearing" x1="0" x2="0" y1="1" y2="0">
          <stop stopColor="#c6faff" stopOpacity=".53" />
          <stop offset="1" stopColor="#cdfcff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle r="99" fill="url(#ps-edge)" stroke="#071a21" strokeWidth="3" />
      <circle r="96" fill="none" stroke="#dac394" strokeWidth="1.2" />
      <circle r="60" fill="none" stroke="#ddfaf3" opacity=".28" strokeDasharray="1 3" strokeWidth=".75" />
      {Array.from(
        { length: 60 },
        (_, i) =>
          i % 15 !== 0 && (
            <path
              key={i}
              stroke={cream}
              transform={`rotate(${6 * i})`}
              opacity={i % 5 === 0 ? 0.9 : 0.55}
              strokeWidth={i % 5 === 0 ? 1.8 : 1}
              d={i % 5 === 0 ? "M0-95V-89" : "M0-95V-92"}
            />
          ),
      )}
      <path d="M-5-98L0-91 5-98Z" fill={gold} />
      {labels.map((l, i) => (
        <text
          key={l}
          x={[0, 87, 0, -87][i]}
          y={[-78, 4, 91, 4][i]}
          textAnchor="middle"
          fontWeight="800"
          fontSize={i === 0 ? 15 : 11}
          fill={i === 0 ? gold : cream}
          stroke={ink}
          strokeWidth="2.8"
          paintOrder="stroke"
        >
          {l}
        </text>
      ))}
    </g>
  );
});

const heading = (yaw: number) => (yaw * 180) / Math.PI;
export function MapView({ game, mini = false }: { game: Session; mini?: boolean }) {
  const { v } = game,
    { s } = v,
    p = s.player,
    b = s.boat;
  const goal = v.objective().dest;
  const range = radarRange(p.mode, b.speed);
  const unit = mini ? range / 100 : 1;
  const view = mini ? "-100 -100 200 200" : "-143 -211 410 422";
  const pin = radarMark(p, goal, range);
  const dest = mini ? pin : goal;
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
          <g textAnchor="middle" fontSize="9.8" letterSpacing="2.3" fill="#b4d7cb" fontWeight="600">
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
        {mini && (
          <g transform={pos(p, v.heading)}>
            <path d="M0 0L-41-54Q0-81 41-54Z" fill="url(#ps-bearing)" />
            <path d="M0 0V-71" stroke="#caf1ee" opacity=".7" strokeDasharray="2 3" strokeWidth="1.2" />
          </g>
        )}
        {pin.meters > 5 && (
          <path
            pointerEvents="none"
            d={`M${p.x} ${p.z}L${dest.x} ${dest.z}`}
            stroke={gold}
            strokeWidth={unit * 1.75}
            strokeDasharray={`${unit * 4} ${unit * 4}`}
            strokeLinecap="round"
          />
        )}
        {locations.map(
          (a, i) =>
            visible(a) &&
            (!mini || range < 70 || distance(a, goal) < 1 || i === 0 || a.type === "island") && (
              <g
                key={a.name}
                style={mini ? undefined : { cursor: "pointer" }}
                aria-label={a.name}
                transform={pos(a, 0, mini ? 1.16 : 1)}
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
        {s.ships.map(
          (a, i) =>
            visible(a) &&
            !a.respawn && (
              <g key={i} transform={pos(a, a.yaw, ships[i].type === "boss" ? 1.3 : 1)}>
                <path
                  d="M0-12L5-5V9Q0 11-5 9V-5Z"
                  stroke={ink}
                  strokeWidth="1.6"
                  fill={a.guards ? "#ff7158" : "#c1d6c3"}
                />
                <path d="M-3 4H3" stroke={ink} strokeWidth="2.6" />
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
            <path d="M0-19L7-10H-7Z" fill="#59dafa" stroke={ink} strokeWidth="1.8" />
            <path d="M0-22V-38" stroke="#59dafa" strokeWidth="2" strokeDasharray="4 3" />
          </g>
        )}
        {p.deck !== -1 && visible(b) && (
          <g transform={pos(b, b.yaw)}>
            <path d="M0-8L4.5-2V7H-4.5V-2Z" fill="#59dafa" stroke={ink} strokeWidth="1.8" />
          </g>
        )}
        {pin.meters > 1 && (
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
              <path d="M0-11L10 0L0 11L-10 0Z" fill="none" stroke={gold} strokeWidth="2.25" />
            )}
          </g>
        )}
        <path
          pointerEvents="none"
          transform={pos(p, v.heading, mini ? 1 : 1.25)}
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
          Choose a waypoint or tap the chart. Gold marks your course, red marks threats and green marks your
          fleet. The white arrow shows your view. Blue shows your boat and its heading.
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
