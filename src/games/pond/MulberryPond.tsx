import { useEffect, useRef, useState } from "react";
import {
  Barn,
  Basket,
  Bird,
  BookOpen,
  Check,
  Coins,
  Drop,
  Fan,
  Fish,
  FishSimple,
  Leaf,
  LockSimple,
  Plant,
  Tree,
  Waves,
  Storefront,
} from "@phosphor-icons/react";
import type { GameComponentProps } from "../../types/arcade";
import {
  clarity,
  clarityAdvice,
  fairReady,
  freightBonus,
  harvestValue,
  MAX_LEVEL,
  orderSize,
  lessonActions,
  price,
  saleRate,
  stations,
  unlocked,
  upgradeEffect,
  type Action,
  type Manure,
} from "./farm";
import { useFarm } from "./useFarm";
import { PondView } from "./PondView";
import { PondGuide } from "./PondGuide";
import { OxygenCare } from "./OxygenCare";
import { fishCount, fishYield } from "./oxygen";
import { Angling } from "./Angling";
import { VillageBook } from "./VillageBook";
import { carp, catchDetails, currentRequest, landmarks } from "./village";
import "./pond.css";

const icons = [Leaf, FishSimple, Fish, Waves, Bird, Basket, Fan, Tree];
const labels = ["Grass", "Silver", "Bighead", "Common", "Ducks", "Nursery", "Wheel", "Dike"];
const fmt = (n: number) => Math.floor(n).toLocaleString("en-US");
export default function MulberryPond({
  paused,
  settings,
  onFps,
  onScore,
  onGameOver,
  audio,
}: GameComponentProps) {
  const { farm: f, away, status, send } = useFarm(paused);
  const [panel, setPanel] = useState<"build" | "care" | "village">("build");
  const ledger = useRef<HTMLElement>(null);
  const jetty = useRef<HTMLDivElement>(null);
  const [guideResult, setGuideResult] = useState("");
  const [casting, setCasting] = useState(false);
  const [notice, setNotice] = useState("");
  const [reading, setReading] = useState<number | null>(null);
  const [seenAway, setSeenAway] = useState(false);
  const owned = stations.filter((s) => f.levels[s.id] > 0).length;
  const [showLocked, setShowLocked] = useState(false);
  const guidedBuild = f.lesson < lessonActions.length && owned < stations.length - 1;
  const [selection, setSelection] = useState<number | null>(null);
  const index = selection ?? Math.min(owned, stations.length - 1),
    station = stations[index],
    level = f.levels[station.id];
  const Icon = icons[index],
    cost = price(f, index);
  const busy = paused || (status !== "ready" && status !== "temporary");
  useEffect(() => {
    onScore(Math.floor(f.sales));
  }, [f.sales, onScore]);
  function perform(a: Action, message: string) {
    if (busy) return;
    const next = send(a);
    if (!next) return;
    void audio.unlock();
    audio.ui();
    setSeenAway(true);
    setNotice(message);
    if (a.type === "buy" && !f.levels[stations[a.index].id]) setSelection(null);
    if (next.lesson !== f.lesson) setGuideResult(message);
    if (a.type === "fair")
      onGameOver({ won: true, score: Math.floor(f.sales), stats: { run: Math.floor(f.time) } });
    return next;
  }
  const feed = () => perform({ type: "feed" }, "Fresh grass scattered. Fish sales boosted for 12 seconds.");
  const mix = () => {
    const next = perform({ type: "mix" }, "The surface water has been mixed.");
    if (next) {
      const report = `Water mixed · oxygen ${Math.round(f.oxygen)}% → ${Math.round(next.oxygen)}%. Fish income is at ${Math.round(100 * fishYield(next.oxygen))}%.`;
      setNotice(report);
      if (next.lesson !== f.lesson) setGuideResult(report);
    }
  };
  function sample() {
    if (busy) return;
    const depth = clarity(f);
    const report = `Disc disappeared at ${depth} inches. ${clarityAdvice(f, depth)}`;
    perform({ type: "sample" }, report);
    setReading(depth);
  }
  const ship = () => perform({ type: "ship" }, `Market crate shipped for ${fmt(harvestValue(f))} coins.`);
  function practice() {
    switch (lessonActions[f.lesson]) {
      case "mix":
        mix();
        break;
      case "feed":
        if (fishYield(f.oxygen) === 0) mix();
        else feed();
        break;
      case "ship":
        if (!harvestValue(f) && fishYield(f.oxygen) === 0) mix();
        else ship();
        break;
      case "sample":
        setPanel("care");
        sample();
        break;
      case "buy":
        setPanel("build");
        perform({ type: "buy", index: 1 }, "Your silver carp is filtering algae and earning coins.");
        break;
      case "catch":
        jetty.current?.querySelector("button")?.focus();
        break;
    }
  }
  const message =
    status === "visitor"
      ? "Your farm is open in another tab. Close it to play here."
      : status === "temporary"
        ? "Storage is unavailable. This farm lasts for this visit."
        : !seenAway && away > 0
          ? `Your farm earned ${fmt(away)} coins while you were away.`
          : notice;
  return (
    <section className="mulberry" aria-label="Mulberry Pond farm" inert={paused}>
      <header className="pond-head">
        <div className="pond-title">
          <div className="pond-seal">
            <Plant weight="fill" />
          </div>
          <div>
            <small>Season {String(f.seasons + 1).padStart(2, "0")}</small>
            <h2>Mulberry Pond</h2>
          </div>
        </div>
        <div className="pond-wallet">
          <Coins weight="duotone" />
          <div>
            <small>Farm coins</small>
            <strong>{fmt(f.coins)}</strong>
          </div>
          <span>+{saleRate(f).toFixed(1)}/s</span>
        </div>
      </header>
      <PondGuide
        farm={f}
        busy={busy}
        practice={practice}
        result={guideResult}
        toggle={(open) => {
          if (send({ type: "guide", open })) setGuideResult("");
        }}
      />
      <div className="pond-body">
        <div className="pond-main">
          <PondView
            busy={busy}
            onUpgrade={perform}
            casting={casting}
            farm={f}
            paused={paused}
            settings={settings}
            onCare={() => {
              setPanel("care");
              ledger.current?.focus();
            }}
            onFeed={feed}
            onFps={onFps}
          />
          <div ref={jetty}>
            <Angling
              paused={busy}
              relaxed={settings.reducedMotion}
              stocked={carp.filter((s) => f.levels[s.id] > 0).map((s) => s.id)}
              onCast={setCasting}
              onLand={(perfect, lure) => {
                const { species, cm, reward, recordPrize } = catchDetails(f, perfect, lure);
                const next = send({ type: "catch", serial: f.village.catches, perfect, lure });
                if (!next) return "Cast again when the farm is ready.";
                if (next.lesson !== f.lesson)
                  setGuideResult(
                    "Pond school complete. Open Village to trade your catches for stamps and unlock landmarks.",
                  );
                void audio.unlock();
                audio.ui();
                return `${perfect ? "Perfect catch! " : ""}${species.name}, ${cm} cm · +${reward} coins${recordPrize ? ` · Includes ${recordPrize} pavilion prize coins` : cm > f.village.records[species.id].longest ? " · New record!" : ""}`;
              }}
            />
          </div>
          <div className="pond-dock">
            <button disabled={busy || f.fed > 0 || fishYield(f.oxygen) === 0} onClick={feed}>
              <Leaf weight="duotone" />
              <span>
                {f.fed ? `Feeding · ${f.fed}s` : "Scatter grass"}
                <small>
                  {fishYield(f.oxygen) === 0 ? "Mix water to restore feeding" : "Boost fish sales"}
                </small>
              </span>
            </button>
            <button disabled={busy || harvestValue(f) < 1} onClick={ship}>
              <Basket weight="duotone" />
              <span>
                Ship crate
                <small>
                  {fmt(harvestValue(f))} coins ·{" "}
                  {freightBonus(f)
                    ? `Includes ${freightBonus(f)} boat coins`
                    : f.harvest >= orderSize(f)
                      ? "Order filled"
                      : `Fill to ${orderSize(f)} for bonus`}
                </small>
              </span>
            </button>
          </div>
        </div>
        <aside className="pond-ledger" aria-label="Farm management panel" tabIndex={-1} ref={ledger}>
          <div className="pond-tabs" role="group" aria-label="Farm management">
            <button aria-pressed={panel === "build"} onClick={() => setPanel("build")}>
              <Barn />
              Build
            </button>
            <button aria-pressed={panel === "care"} onClick={() => setPanel("care")}>
              <Drop />
              Pond care
            </button>
            <button aria-pressed={panel === "village"} onClick={() => setPanel("village")}>
              <Storefront />
              Village
              {f.village.progress === currentRequest(f.village).target && (
                <span className="village-ready" aria-label="Reward ready" />
              )}
            </button>
          </div>
          {panel === "build" ? (
            <>
              <div className="pond-section-title">
                <h3>Farm ledger</h3>
                <span>
                  {fishCount(f)} fish · {owned}/{stations.length} stations
                </span>
              </div>
              <div className="pond-stations" role="group" aria-label="Farm stations">
                {stations.map((s, i) => {
                  if (guidedBuild && !showLocked && i > owned) return null;
                  const Mark = icons[i],
                    available = unlocked(f, i);
                  return (
                    <button
                      key={s.id}
                      aria-label={s.name}
                      aria-pressed={index === i}
                      onClick={() => setSelection(i)}
                      className={!available ? "pond-locked" : ""}
                      title={s.name}
                    >
                      <Mark weight="duotone" />
                      <b>{labels[i]}</b>
                      <small>
                        {f.levels[s.id] ? `Lv ${f.levels[s.id]}` : available ? "Open" : <LockSimple />}
                      </small>
                    </button>
                  );
                })}
              </div>
              {guidedBuild && (
                <button
                  className="guide-stations"
                  onClick={() => {
                    if (showLocked) setSelection(null);
                    setShowLocked(!showLocked);
                  }}
                >
                  {showLocked ? "Show available stations" : "Preview all 8 stations"}
                </button>
              )}
              <div className="pond-entry">
                <div className="pond-entry-icon">
                  <Icon weight="duotone" />
                </div>
                <small>{level ? `Level ${level} of ${MAX_LEVEL}` : "New station"}</small>
                <h4>{station.name}</h4>
                <p>{station.detail}</p>
                {unlocked(f, index) && level < MAX_LEVEL && (
                  <small className="pond-upgrade-effect">{upgradeEffect(f, station.id)}</small>
                )}
                <button
                  className="pond-primary"
                  disabled={busy || !unlocked(f, index) || level >= MAX_LEVEL || f.coins < cost}
                  onClick={() =>
                    perform({ type: "buy", index }, `${station.name} reached level ${level + 1}.`)
                  }
                >
                  {!unlocked(f, index) ? (
                    `Requires ${stations[index - 1].name}`
                  ) : level >= MAX_LEVEL ? (
                    "Fully upgraded"
                  ) : (
                    <>
                      {level ? "Upgrade" : index < 4 ? "Stock" : "Build"}
                      <span>
                        <Coins />
                        {fmt(cost)}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </>
          ) : panel === "village" ? (
            <VillageBook
              farm={f}
              busy={busy}
              claim={() => {
                const reward = landmarks.find((l) => l.stamps === f.village.stamps + 1);
                perform(
                  { type: "claim", stamp: f.village.stamps },
                  reward
                    ? `${reward.name} opened. ${reward.job}`
                    : "Village request delivered. Stamp earned.",
                );
              }}
            />
          ) : (
            <>
              <div className="pond-section-title">
                <h3>Pond care</h3>
                <BookOpen />
              </div>
              <OxygenCare farm={f} busy={busy} mix={mix} />
              <button className="pond-line" disabled={busy} onClick={sample}>
                Lower white disc <Drop />
              </button>
              {reading !== null && (
                <p className="pond-hint" role="status">
                  Last reading {reading} in. {clarityAdvice(f, reading)}
                </p>
              )}
              {f.levels.ducks > 0 && (
                <label className="pond-setting">
                  Duck manure
                  <select
                    disabled={busy}
                    value={f.manure}
                    onChange={(e) =>
                      perform(
                        { type: "manure", value: Number(e.target.value) as Manure },
                        "Duck manure adjusted.",
                      )
                    }
                  >
                    <option value={0}>Hold back</option>
                    <option value={1}>Standard</option>
                    <option value={2}>Enrich</option>
                  </select>
                </label>
              )}
              <button
                className="pond-line"
                disabled={busy || f.silt < 20}
                onClick={() => perform({ type: "dredge" }, "Silt moved to the banks for mulberry compost.")}
              >
                Dredge silt <span>{Math.floor(f.silt)}%</span>
              </button>
              <p className="pond-hint">
                Mud uses oxygen as it rots. Dredge at 20% to make compost. Bank compost{" "}
                {Math.floor(f.compost)}%.
              </p>
            </>
          )}
        </aside>
      </div>
      <footer className="pond-footer">
        <div>
          <Plant weight="duotone" />
          <span>
            {owned < 8 ? `Next expansion · ${stations[owned].name}` : "Harvest fair"}
            <small>
              {owned < 8
                ? "Connect all eight stations to enter the harvest fair."
                : `Silk ${Math.min(40, Math.floor(f.silk))}/40 · Coins ${fmt(Math.min(3000, f.coins))}/3,000 · Dredge silt to feed the trees.`}
            </small>
          </span>
        </div>
        {owned === 8 && (
          <button
            disabled={busy || !fairReady(f)}
            className="pond-primary"
            onClick={() => perform({ type: "fair" }, "Fresh season started.")}
          >
            Enter fair · Start next season (+20%)
          </button>
        )}
      </footer>
      {message && (
        <div className="pond-notice" role="status">
          <Check />
          {message}
          {away > 0 && !seenAway && <button onClick={() => setSeenAway(true)}>Dismiss</button>}
        </div>
      )}
    </section>
  );
}
