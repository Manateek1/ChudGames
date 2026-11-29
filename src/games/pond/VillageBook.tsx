import type { Farm } from "./farm";
import { buildingLevel, freightPercent, recordRate } from "./buildings";
import { useState } from "react";
import { Coins, FishSimple, SealCheck } from "@phosphor-icons/react";
import { carp, currentRequest, landmarks, villageBonus } from "./village";

export function VillageBook({ farm, busy, claim }: { farm: Farm; busy: boolean; claim: () => void }) {
  const v = farm.village;
  const [page, setPage] = useState<"orders" | "book">("orders");
  const request = currentRequest(v),
    next = landmarks.find((l) => v.stamps < l.stamps);
  return (
    <>
      <div className="pond-section-title">
        <h3>Village</h3>
        <span>
          {v.stamps} {v.stamps === 1 ? "stamp" : "stamps"}
        </span>
      </div>
      <div className="village-pages" role="group" aria-label="Village pages">
        <button aria-pressed={page === "orders"} onClick={() => setPage("orders")}>
          Requests
        </button>
        <button aria-pressed={page === "book"} onClick={() => setPage("book")}>
          Catch book
        </button>
      </div>
      {page === "orders" ? (
        <>
          <div className="village-order">
            <SealCheck weight="duotone" />
            <small>Village request {v.stamps + 1}</small>
            <h4>{request.buyer}</h4>
            <p>{request.task}</p>
            <progress aria-label="Request progress" value={v.progress} max={request.target} />
            <div>
              <span>
                {v.progress} / {request.target}
              </span>
              <span>
                <Coins /> {request.reward} + 1 stamp
              </span>
            </div>
          </div>
          <button className="pond-primary" disabled={busy || v.progress < request.target} onClick={claim}>
            Claim delivery reward
          </button>
          <p className="pond-hint village-next">
            {next
              ? `${next.name} opens at ${next.stamps} ${next.stamps === 1 ? "stamp" : "stamps"}.`
              : "All three village landmarks are open."}{" "}
            {next?.job}
          </p>
        </>
      ) : (
        <>
          <div className="village-records">
            {carp.map((s) => (
              <div key={s.id}>
                <FishSimple weight="duotone" style={{ color: s.color }} />
                <span>
                  <strong>{s.name}</strong>
                  <small>{v.records[s.id].count} released</small>
                </span>
                <b>{v.records[s.id].longest ? `${v.records[s.id].longest} cm` : "—"}</b>
              </div>
            ))}
          </div>
          <p className="pond-hint">
            Longest measured carp by species. Your book and stamps carry into the next season.
          </p>
        </>
      )}
      {villageBonus(v) > 0 && (
        <details className="village-services">
          <summary>Landmarks · +{villageBonus(v)}% farm income</summary>
          <dl>
            {landmarks
              .filter((l) => v.stamps >= l.stamps)
              .map((l) => (
                <div key={l.name}>
                  <dt>{l.name}</dt>
                  <dd>
                    {l.id === "boat" && buildingLevel(farm, l.id) > 1
                      ? `Full crates earn another ${freightPercent(farm)}% of the order size in freight.`
                      : l.id === "pavilion" && buildingLevel(farm, l.id) > 1
                        ? `A new record pays ${recordRate(farm)} extra coins per centimetre gained.`
                        : l.job}
                  </dd>
                </div>
              ))}
          </dl>
        </details>
      )}
    </>
  );
}
