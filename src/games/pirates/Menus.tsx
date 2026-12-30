import { useState } from "react";
import { Coins, X, ArrowRight, Check } from "@phosphor-icons/react";
import {
  assignments,
  boatCapacity,
  buy,
  carry,
  cargo,
  contracts,
  dispatch,
  earned,
  level,
  offers,
  points,
  rankUp,
  recall,
  sell,
  skills,
  vault,
  worth,
  graphics,
  type Purchase,
} from "./empire";
import { outfits, locations, distance } from "./world";
import type { Session } from "./session";
import type { Panel } from "./simulation";
import type { GameComponentProps } from "../../types/arcade";
import { Chart } from "./Chart";

const tabs: Panel[] = ["Captain", "Chart", "Abilities", "Hold", "Fleet", "Jobs", "Guide", "Settings"];
const coins = (n: number) => (
  <span className="ps-coins">
    <Coins weight="fill" />
    {earned(n)}
  </span>
);
const itemList = (items: number[]) =>
  cargo
    .map((c, i) => (items.includes(i) ? items.filter((j) => j === i).length + " × " + c : null))
    .filter(Boolean)
    .join(" · ") || "Empty";
export function Clothing({ outfit, choose }: { outfit: number; choose: (i: number) => void }) {
  return (
    <div className="ps-cloth" aria-label="Clothing">
      {outfits.map((o, i) => (
        <button
          key={o.name}
          aria-label={o.name}
          title={o.name}
          aria-pressed={outfit === i}
          type="button"
          onClick={() => choose(i)}
          style={{ backgroundColor: "#" + o.shirt.toString(16).padStart(6, "0") }}
        >
          {outfit === i && <Check weight="bold" />}
        </button>
      ))}
      <span>{outfits[outfit].name}</span>
    </div>
  );
}
function Captain({ game }: { game: Session }) {
  const { s } = game.v;
  const [name, setName] = useState(s.name);
  return (
    <>
      <section className="ps-profile">
        <small>
          Level {level(s)} · {s.xp < 8000 ? (s.xp % 100) + " / 100 XP" : "All levels earned"} · {points(s)}{" "}
          skill {points(s) === 1 ? "point" : "points"}
        </small>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            game.change(() => {
              s.name = name.trim().slice(0, 22) || s.name;
            });
          }}
        >
          <input
            aria-label="Captain name"
            value={name}
            maxLength={22}
            onChange={(e) => setName(e.target.value)}
          />
          <button disabled={!name.trim() || name.trim() === s.name}>Rename</button>
        </form>
        <Clothing
          outfit={s.outfit}
          choose={(i) =>
            game.change(() => {
              s.outfit = i;
            })
          }
        />
      </section>
      <div className="ps-row">
        <div>
          <h3>Empire</h3>
          <p>
            {1 + s.fleet.length} {s.fleet.length ? "boats" : "boat"} · {s.team}{" "}
            {s.team === 1 ? "deckhand" : "deckhands"} · {s.missions} {s.missions === 1 ? "job" : "jobs"} ·{" "}
            {s.bosses.length} {s.bosses.length === 1 ? "boss" : "bosses"} defeated
          </p>
          <p>
            {[s.rifle && "Rifle", s.manor && "Mansion", s.chopper && "Helicopter", s.island && "Pearl Island"]
              .filter(Boolean)
              .join(" · ") || "Visit the boatyard to grow your fleet."}
          </p>
        </div>
        <button onClick={() => game.show("Chart")}>
          Chart <ArrowRight />
        </button>
      </div>
      <p>Clothing has no effect on your abilities. Your name is local to this adventure.</p>
    </>
  );
}
function Fleet({ game }: { game: Session }) {
  const [selection, select] = useState<{ i: number; id: number; pay: number } | null>(null);
  const s = game.v.s;
  const now = game.time;
  const pending = selection && s.fleet[selection.i]?.mission?.id === selection.id;
  return (
    <>
      <div className="ps-row">
        <div>
          <h3>Home crew · {s.team} / 4</h3>
          <p>
            {s.team
              ? "Your deckhands steer, fight and pick you up at sea."
              : "Hire a deckhand at the boatyard for steering and rescue."}
          </p>
        </div>
        <button
          onClick={() => {
            game.track(4);
          }}
        >
          Find boatyard
        </button>
      </div>
      {!s.fleet.length && (
        <p>
          Buy a second boat with a captain at the boatyard to unlock contracts. Each assigned job pays once,
          even if you close ChudGames.
        </p>
      )}
      {s.fleet.map((c, i) => {
        const m = c.mission,
          busy = c.supportUntil > now;
        return (
          <div className="ps-fleet" key={c.name}>
            <h3>
              Capt. {c.name} ·{" "}
              {busy
                ? c.arrives > now
                  ? "En route"
                  : "Providing cover"
                : m
                  ? contracts[m.job].name
                  : "Available"}
            </h3>
            {busy ? (
              <p>{Math.ceil(((c.arrives > now ? c.arrives : c.supportUntil) - now) / 1000)}s left</p>
            ) : m ? (
              <div>
                <p>
                  {Math.max(0, Math.ceil((m.ends - now) / 1000))}s left · {coins(m.pay)} on return
                </p>
                {pending && selection.i === i ? (
                  <>
                    <button
                      className="ps-gold"
                      onClick={() => {
                        game.change(() => recall(s, i, selection.id, Date.now()));
                        select(null);
                      }}
                    >
                      Recall crew and give up {earned(selection.pay)} coins
                    </button>
                    <button onClick={() => select(null)}>Keep crew on mission</button>
                  </>
                ) : (
                  <button onClick={() => select({ i, id: m.id, pay: m.pay })}>Recall for backup</button>
                )}
              </div>
            ) : (
              <div>
                {contracts.map((job, j) => (
                  <button key={job.name} onClick={() => game.change(() => dispatch(s, i, j, Date.now()))}>
                    {job.name} · {job.seconds / 60} min · {coins(job.pay)}
                  </button>
                ))}
                <button onClick={() => game.change(() => recall(s, i, 0, Date.now()))}>
                  Send backup · 60s
                </button>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
function Purchases({ game, items }: { game: Session; items: Purchase[] }) {
  const s = game.v.s,
    shop = offers(s);
  return (
    <>
      {items.map((id) => {
        const deal = shop[id];
        return (
          <div key={id} className="ps-row">
            <div>
              <h3>{deal.label}</h3>
              <p>{deal.desc}</p>
            </div>
            <button disabled={deal.done || s.bank < deal.cost} onClick={() => game.change(() => buy(s, id))}>
              {deal.done ? "Owned" : coins(deal.cost)}
            </button>
          </div>
        );
      })}
    </>
  );
}
export function Menus({ game, props, quit }: { game: Session; props: GameComponentProps; quit: () => void }) {
  const { v } = game,
    { s, panel } = v,
    p = s.player,
    job = assignments[s.job];
  const close = () => game.show(null);
  if (!panel) return null;
  const merchant = v.shop === 4 ? "Pearl Island" : locations[v.shop].name;
  const price = panel === "Merchant" ? worth(s, p.cargo, v.shop) : 0;
  const setMarker = (i: number) => {
    game.track(i);
  };
  return (
    <div
      className="ps-shade"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="ps-dialog" role="dialog" aria-modal="true" aria-label={panel}>
        <header>
          <h2>{panel === "Merchant" ? merchant : panel === "Pause" ? "Paused" : panel}</h2>
          {coins(s.bank)}
          <button aria-label="Close menu" onClick={close}>
            <X size={21} />
          </button>
        </header>
        {tabs.includes(panel) && (
          <nav>
            {tabs.map((t) => (
              <button key={t} aria-pressed={panel === t} onClick={() => game.show(t)}>
                {t}
              </button>
            ))}
          </nav>
        )}
        <div className="ps-content" key={panel}>
          {panel === "Pause" && (
            <div className="ps-pause">
              <p>
                {s.name} · Level {level(s)} · {s.missions} missions complete
              </p>
              <button className="ps-gold" onClick={close}>
                Resume
              </button>
              <button onClick={() => game.show("Captain")}>Captain</button>
              <button onClick={() => game.show("Guide")}>How to play</button>
              <button onClick={() => game.show("Settings")}>Settings</button>
              <button onClick={quit}>Save &amp; quit</button>
              <p>
                {game.slot.error ||
                  "Your voyage saves automatically. Assigned crews keep working while you’re away."}
              </p>
            </div>
          )}
          {panel === "Captain" && <Captain game={game} />}
          {panel === "Chart" && <Chart game={game} />}
          {panel === "Fleet" && <Fleet game={game} />}
          {panel === "Abilities" && (
            <>
              <p>
                Level {level(s)} · {s.xp < 8000 ? (s.xp % 100) + " / 100 XP" : "Max level"} · {points(s)}{" "}
                {points(s) === 1 ? "point" : "points"} available
              </p>
              {skills.map(([name, desc], i) => (
                <div className="ps-row" key={name}>
                  <div>
                    <h3>
                      {name} · {s.ranks[i]}/10
                    </h3>
                    <p>{desc}</p>
                  </div>
                  <button
                    disabled={points(s) < 1 || s.ranks[i] >= 10}
                    onClick={() => game.change(() => rankUp(s, i))}
                  >
                    {s.ranks[i] >= 10 ? "Mastered" : "Upgrade · 1 pt"}
                  </button>
                </div>
              ))}
            </>
          )}
          {(panel === "Hold" || panel === "Safe") && (
            <>
              <h3>Loose coins · {earned(p.loose)}</h3>
              <p>
                Carrying {p.cargo.length}/{carry(s)} · {itemList(p.cargo)}
              </p>
              <p>
                Boat {s.boat.cargo.length}/{boatCapacity(s)} · {itemList(s.boat.cargo)}
              </p>
              <p>In the safe · {itemList(s.locker)}</p>
              {panel === "Safe" ? (
                <>
                  <button disabled={!p.loose} onClick={() => game.change(() => vault(s, "deposit"))}>
                    Deposit coins
                  </button>
                  <button disabled={!p.cargo.length} onClick={() => game.change(() => vault(s, "store"))}>
                    Store carried crates
                  </button>
                  <button
                    disabled={!s.locker.length || p.cargo.length >= carry(s)}
                    onClick={() => game.change(() => vault(s, "withdraw"))}
                  >
                    Take one crate
                  </button>
                  <button onClick={() => game.show("Captain")}>Change clothes</button>
                  <button onClick={() => game.show("Fleet")}>Crew orders</button>
                </>
              ) : (
                <>
                  <p>
                    Death or sinking costs loose coins and unsecured cargo. Stored crates stay in the safe
                    until you withdraw them.
                  </p>
                  <button onClick={() => setMarker(0)}>Find safehouse</button>
                  {locations.slice(1, 4).map((l, i) => (
                    <div className="ps-row" key={l.name}>
                      <div>
                        <h3>{l.name}</h3>
                        <p>{cargo.map((c, j) => c + " " + earned(worth(s, [j], i + 1))).join(" · ")}</p>
                      </div>
                      <button onClick={() => setMarker(i + 1)}>Track</button>
                    </div>
                  ))}
                </>
              )}
            </>
          )}
          {panel === "Merchant" && (
            <>
              <p>Carrying · {itemList(p.cargo)}</p>
              {cargo.map((c, i) => (
                <div key={c} className="ps-row">
                  <h3>{c}</h3>
                  {coins(worth(s, [i], v.shop))}
                </div>
              ))}
              <button
                className="ps-gold"
                disabled={!price || !v.shopOpen}
                onClick={() => {
                  if (v.panel !== "Merchant" || !v.shopOpen) return;
                  game.change(() => sell(s, v.shop));
                  close();
                }}
              >
                Sell carried cargo · {earned(price)} coins
              </button>
              <p>The market is exposed. Damage interrupts this offer.</p>
            </>
          )}
          {panel === "Boatyard" && <Purchases game={game} items={["hire", "hull", "fleet"]} />}
          {panel === "Outfitter" && (
            <>
              <Purchases game={game} items={["rifle"]} />
              <Captain game={game} />
            </>
          )}
          {panel === "Estate" && (
            <Purchases
              game={game}
              items={[
                distance(p, locations[6]) < 4
                  ? "chopper"
                  : distance(p, locations[7]) < 4
                    ? "manor"
                    : "island",
              ]}
            />
          )}
          {panel === "Jobs" && (
            <>
              <small>
                Active mission · {s.count}/{job.target}
              </small>
              <h3>{job.name}</h3>
              <p>{job.desc}</p>
              <p>Reward · {coins(job.pay)} · 80 XP</p>
              <button
                className="ps-gold"
                onClick={() => {
                  game.track(-1);
                }}
              >
                Follow mission
              </button>
              <div className="ps-row">
                <div>
                  <h3>Rival captains</h3>
                  <p>Clear the decks of Warsame to the northeast and Hodan to the southeast.</p>
                </div>
                <span>{s.bosses.length}/2</span>
              </div>
              <button onClick={() => game.show("Chart")}>Open chart</button>
              <button onClick={() => game.show("Fleet")}>Fleet contracts</button>
            </>
          )}
          {panel === "Settings" && (
            <>
              <h3>Graphics · {game.quality}</h3>
              <p>Auto adapts resolution, reflections and shadows on this device.</p>
              {graphics.map((q) => (
                <button key={q} aria-pressed={game.quality === q} onClick={() => game.setQuality(q)}>
                  {q}
                </button>
              ))}
              <div className="ps-row">
                <h3>Sound effects</h3>
                <button
                  onClick={() =>
                    props.onSettingsChange?.({ ...props.settings, sound: !props.settings.sound })
                  }
                >
                  {props.settings.sound ? "On" : "Off"}
                </button>
              </div>
              <div className="ps-row">
                <h3>Frame rate</h3>
                <button
                  onClick={() =>
                    props.onSettingsChange?.({ ...props.settings, showFps: !props.settings.showFps })
                  }
                >
                  {props.settings.showFps ? "Visible" : "Hidden"}
                </button>
              </div>
              <p>
                {game.slot.owner
                  ? "Account saves enabled. Open Cloud saves in the launcher to choose backups or import a guest captain."
                  : "Guest progress stays in this browser. Sign in from the launcher to copy saves."}
              </p>
              <button onClick={quit}>Save &amp; quit</button>
            </>
          )}
          {panel === "Guide" && (
            <>
              <h3>From pier to freighter</h3>
              <p>
                {game.touch
                  ? "Use the stick to move and drag the water to look. Tap an action when you reach a ladder, wheel or stall."
                  : "Move with WASD. Move the mouse to look or use ← and →. Shift sprints and Space jumps. Press E, Q or the key beside an action."}
              </p>
              <p>
                Take the wheel and follow the gold diamond. Accelerate forward, reverse to brake and turn left
                or right. Leave the wheel to walk the deck. A hired crew keeps you moving.
              </p>
              <h3>Board and trade</h3>
              <p>
                {game.touch
                  ? "Hold Aim for a closer shoulder view. Use Fire to shoot."
                  : "Hold right click for a closer shoulder view. Fire with left click or F. Esc pauses and releases the cursor."}{" "}
                In the water, hold aim to tread water and shoot. Release to swim freely. Disable the ship and
                clear its guards. Pull alongside and board, or jump and catch a ladder.{" "}
                {game.touch ? "Hold the wrench" : "Hold R"} to repair.
              </p>
              <p>
                Carry a crate back to your boat. Stow it or keep it in hand. At the pier, unload it and walk
                to a merchant. Deposit loose coins inside the safehouse.
              </p>
              <h3>Build a fleet</h3>
              <p>
                Visit the boatyard south of the main pier. Deckhands rescue you at sea. Captains take paid
                jobs and provide backup. Track any destination on the chart.
              </p>
              {!game.touch && (
                <p>Tab · Captain &nbsp; M · Chart &nbsp; I · Hold &nbsp; H · Guide &nbsp; Esc · Pause</p>
              )}
            </>
          )}
        </div>
        {!!s.notice && v.messageUntil > s.time && panel !== "Merchant" && (
          <footer role="status">{s.notice}</footer>
        )}
      </div>
    </div>
  );
}
