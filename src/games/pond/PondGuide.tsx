import { useState } from "react";
import { BookOpen, CaretDown } from "@phosphor-icons/react";
import { harvestValue, lessonActions, price, stations, type Farm } from "./farm";
import { fishYield } from "./oxygen";

const lessons = {
  mix: [
    "Give your carp room to breathe",
    "Fish breathe oxygen dissolved in water. Aim for 72–104% on the pond gauge. Stirring the surface moves oxygen toward the middle from either side.",
  ],
  feed: [
    "Feed your grass carp",
    "The grass along the bank is free food. Scatter a handful and watch your carp swim over. Feeding boosts fish sales for 12 seconds.",
  ],
  ship: [
    "Send a crate to market",
    "Your fish earn coins as they grow. Some of that harvest also fills a market crate. Ship it now for extra coins, or wait for a full crate to earn a bonus.",
  ],
  sample: [
    "Measure how green the water is",
    "Algae are tiny living things that turn the water green. Lower the white disc and see how deep it goes before the green water hides it. Aim for 12–18 inches.",
  ],
  buy: [
    "Stock your first silver carp",
    "Silver carp eat the algae your grass carp help grow. Stock one to turn that food into more coins. Each fish upgrade adds one visible carp.",
  ],
  catch: [
    "Try the fishing jetty",
    "Cast a line and wait for a bite. Reel when the marker reaches green, or gold for a bigger catch. In reduced motion, reel any time after the bite. Your fish goes back into the pond.",
  ],
};

export function PondGuide({
  farm,
  busy,
  practice,
  toggle,
  result,
}: {
  farm: Farm;
  busy: boolean;
  practice: () => void;
  toggle: (open: boolean) => void;
  result: string;
}) {
  const [reference, setReference] = useState(false);
  const step = lessonActions[farm.lesson];
  const rescue =
    (step === "feed" || (step === "ship" && !harvestValue(farm))) && fishYield(farm.oxygen) === 0;
  const labels = {
    mix: farm.mixCooldown ? `Mix again in ${farm.mixCooldown}s` : "Mix the water",
    feed: farm.fed ? `Feeding · ${farm.fed}s` : "Scatter bank grass",
    ship: harvestValue(farm) ? `Ship for ${harvestValue(farm)} coins` : "Waiting for the first crate",
    sample: "Try the white disc",
    buy: `Stock silver carp · ${price(farm, 1)} coins`,
    catch: "Go to the jetty",
  };
  const waiting =
    (step === "mix" && farm.mixCooldown > 0) ||
    (step === "feed" && farm.fed > 0) ||
    (step === "ship" && !harvestValue(farm)) ||
    (step === "buy" && farm.coins < price(farm, 1));
  return (
    <section className="pond-guide" aria-label="Farm guide">
      <div className="guide-bar">
        <span>
          <BookOpen weight="duotone" />{" "}
          {step ? `Pond school · ${farm.lesson + 1} of ${lessonActions.length}` : "Pond school"}
        </span>
        <div>
          <button aria-expanded={reference} onClick={() => setReference(!reference)}>
            Field guide <CaretDown />
          </button>
          <button disabled={busy} onClick={() => toggle(!step)}>
            {step ? "Skip lessons" : "Replay lessons"}
          </button>
        </div>
      </div>
      {step && (
        <div className="guide-lesson">
          <div aria-live="polite">
            <h3>{lessons[step][0]}</h3>
            <p>{lessons[step][1]}</p>
          </div>
          <button
            className="pond-primary"
            disabled={busy || (rescue ? farm.mixCooldown > 0 : waiting)}
            onClick={practice}
          >
            {rescue ? "Mix water to restore feeding" : labels[step]}
          </button>
        </div>
      )}
      {result && (
        <p role="status" className="guide-result">
          {result}
        </p>
      )}
      {reference && (
        <div className="guide-reference">
          <h3>What lives in your pond</h3>
          <dl>
            {stations.map((s) => (
              <div key={s.id}>
                <dt>{s.name}</dt>
                <dd>{s.detail}</dd>
              </div>
            ))}
          </dl>
          <h3>Reading the water</h3>
          <p>
            <b>Oxygen</b> rises as algae use sunlight and falls overnight as the pond breathes. Above 100%
            means sunlight has pushed extra oxygen into the water. The curved chart in Pond care shows how
            much your fish earn at either extreme.
          </p>
          <p>
            <b>Clarity</b> is how far you can see down. A shallow disc reading means lots of algae. Silver
            carp eat them. Once you own ducks, holding back manure slows their growth.
          </p>
          <p>
            <b>Silt</b> is mud made from scraps and droppings. It uses oxygen as it breaks down. Dredging
            removes it and makes compost for the mulberry trees.
          </p>
          <p>
            <b>Village requests</b> earn coins and stamps. Stamps open landmarks that boost income. A harvest
            fair starts a new season with a permanent bonus.
          </p>
        </div>
      )}
    </section>
  );
}
