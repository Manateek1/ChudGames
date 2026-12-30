import { useEffect, useReducer, useRef, useState } from "react";
import { createPortal, preload } from "react-dom";
import { textures } from "./textures";
import { ArrowLeft, ArrowRight, CompassRose, AnchorSimple } from "@phosphor-icons/react";
import type { GameComponentProps } from "../../types/arcade";
import { start, level, earned } from "./empire";
import { SaveSlot } from "./storage";
import { Session } from "./session";
import { Clothing, Menus } from "./Menus";
import { Hud } from "./Hud";
import "./pirates.css";

function World({ game, props }: { game: Session; props: GameComponentProps }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [, refresh] = useReducer((v: number) => v + 1, 0);
  const { input, audio, onFps, onScore, settings } = props;
  const [initial] = useState(props);
  useEffect(
    () => game.mount(canvas.current!, initial, refresh),
    [game, initial, input, audio, onFps, onScore],
  );
  const quit = () => {
    game.save();
    props.onQuit?.();
  };
  return (
    <>
      <canvas ref={canvas} aria-label="Mogadishu waterfront" />
      {game.fault ? (
        <div className="ps-shade">
          <div className="ps-dialog">
            <div className="ps-content">
              <p role="alert">{game.fault}</p>
              <button onClick={quit}>Return to ChudGames</button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <Hud game={game} showFps={settings.showFps} />
          <Menus game={game} props={props} quit={quit} />
        </>
      )}
    </>
  );
}

export default function Pirates(props: GameComponentProps) {
  const [slot] = useState(() => new SaveSlot());
  const [existing] = useState(() => slot.current());
  const [game, setGame] = useState<Session | null>(null);
  const [name, setName] = useState(existing?.name ?? "");
  const [outfit, choose] = useState(existing?.outfit ?? 0);
  const [help, toggle] = useState(false);
  if (!game) {
    for (const url of Object.values(textures)) preload(url, { as: "image" });
  }
  const play = () => {
    void props.audio.unlock();
    const s = existing ?? start(name, outfit);
    slot.resume(s, Date.now());
    if (!existing) slot.save(s);
    const run = new Session(s, slot);
    if (help) run.show("Guide");
    setGame(run);
  };
  useEffect(() => {
    const launcher = document.getElementById("root");
    const previous = launcher?.inert ?? false;
    if (launcher) launcher.inert = true;
    const back = (e: KeyboardEvent) => {
      if (!game && e.code === "Escape") props.onQuit?.();
    };
    window.addEventListener("keydown", back);
    return () => {
      window.removeEventListener("keydown", back);
      if (launcher) launcher.inert = previous;
    };
  }, [props, game]);
  return createPortal(
    <div className="pirates" role="region" aria-label="Pirates of the Arabian Sea">
      {game ? (
        <World game={game} props={props} />
      ) : (
        <div className="ps-start">
          <button className="ps-back" onClick={props.onQuit}>
            <ArrowLeft /> ChudGames
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              play();
            }}
          >
            <div className="ps-location">
              <CompassRose size={22} /> Mogadishu · Somalia
            </div>
            <h1>
              Pirates<span>of the Arabian Sea</span>
            </h1>
            {existing ? (
              <div className="ps-return">
                <strong>{existing.name}</strong>
                <span>
                  Level {level(existing)} &nbsp; · &nbsp; {earned(existing.bank)} coins
                </span>
              </div>
            ) : (
              <>
                <label htmlFor="ps-name">Captain’s name</label>
                <input
                  id="ps-name"
                  autoComplete="off"
                  maxLength={22}
                  placeholder="Cabdi"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <Clothing outfit={outfit} choose={choose} />
              </>
            )}
            <button type="submit" className="ps-gold" onClick={() => toggle(false)}>
              {existing ? "Continue voyage" : "Set sail"}
              <ArrowRight weight="bold" size={21} />
            </button>
            <button type="submit" className="ps-help" onClick={() => toggle(true)}>
              How to play
            </button>
            {(slot.error || (existing && slot.owner)) && (
              <p>{slot.error || "Alternate captains are in Cloud saves on ChudGames."}</p>
            )}
          </form>
          <div className="ps-saved">
            <AnchorSimple />
            {slot.owner ? "Account saves" : "Guest · Saved on this device"}
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
