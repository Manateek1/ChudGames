import { Coins, X } from "@phosphor-icons/react";
import { useEffect, useRef, type CSSProperties } from "react";
import { buildingLevel, buildingPrice, buildings, isBuilding, MAX_BUILDING_LEVEL } from "./buildings";
import { MAX_LEVEL, price, stations, upgradeEffect, type Action, type Farm } from "./farm";
import type { MapSelection } from "./picking";

export function FarmInspector({
  pick,
  farm,
  busy,
  close,
  upgrade,
}: {
  pick: MapSelection;
  farm: Farm;
  busy: boolean;
  close: () => void;
  upgrade: (action: Action, message: string) => void;
}) {
  const { id, x, y } = pick;
  const index = stations.findIndex((station) => station.id === id);
  const facility = isBuilding(id);
  const { name, detail } = facility ? buildings[id] : stations[index];
  const level = facility ? buildingLevel(farm, id) : farm.levels[id];
  const max = facility ? MAX_BUILDING_LEVEL : MAX_LEVEL;
  const cost = facility ? buildingPrice(farm, id) : price(farm, index);
  const effect = facility ? buildings[id].effect : upgradeEffect(farm, id);
  const dismiss = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    dismiss.current?.focus({ preventScroll: true });
  }, [id]);
  if (!level) return null;
  return (
    <section
      aria-label={name + " details"}
      className="pond-inspector"
      style={
        {
          "--pick-x": x * 100 + "%",
          "--pick-y": y * 100 + "%",
        } as CSSProperties
      }
      data-side={x < 0.5 ? "right" : "left"}
      data-vertical={y < 0.5 ? "below" : "above"}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          close();
        }
      }}
    >
      <button className="inspect-close" aria-label="Close details" ref={dismiss} onClick={close}>
        <X />
      </button>
      <small>
        Level {level} of {max}
      </small>
      <h3>{name}</h3>
      <p>{detail}</p>
      {level < max ? (
        <>
          <p className="inspect-effect">{effect}</p>
          <button
            className="pond-primary"
            disabled={busy || farm.coins < cost}
            onClick={() =>
              upgrade(
                facility ? { type: "improve", id, level } : { type: "buy", index, level },
                `${name} reached level ${level + 1}.`,
              )
            }
          >
            Upgrade to level {level + 1}{" "}
            <span>
              <Coins /> {cost.toLocaleString("en-US")}
            </span>
          </button>
          {farm.coins < cost && (
            <small>Earn {Math.ceil(cost - farm.coins).toLocaleString("en-US")} more coins</small>
          )}
        </>
      ) : (
        <b className="inspect-effect">Fully upgraded</b>
      )}
    </section>
  );
}
