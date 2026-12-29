import { RollingFps } from "../../engine/fps";
import type { GameComponentProps } from "../../types/arcade";
import { Voyage, neutral, type Panel } from "./simulation";
import { readQuality, saveQuality, SaveSlot } from "./storage";
import type { Quality, Empire } from "./empire";
import { createView } from "./view";
import { clamp, type Point } from "./world";

export const isTouch = () => window.matchMedia("(pointer:coarse)").matches || navigator.maxTouchPoints > 0;

export class Session {
  v: Voyage;
  slot: SaveSlot;
  view: ReturnType<typeof createView> | null = null;
  touch = isTouch();
  controls = { ...neutral };
  buttons = new Set<string>();
  quality = readQuality();
  rate = new RollingFps();
  fault = "";
  time = Date.now();
  redraw = () => {};
  constructor(save: Empire, slot: SaveSlot) {
    this.slot = slot;
    this.v = new Voyage(save);
  }
  save() {
    this.slot.save(this.v.s);
    this.v.dirty = false;
  }
  change(fn: () => void) {
    this.v.change(fn);
    this.save();
    this.redraw();
  }
  interact(i: number) {
    if (this.v.panel) return;
    this.v.act(i);
    if (this.v.dirty) this.save();
    this.redraw();
  }
  show(panel: Panel | null) {
    this.v.panel = panel;
    this.buttons.clear();
    Object.assign(this.controls, neutral);
    this.redraw();
  }
  track(i: number, target: Point | null = null) {
    this.v.chosen = i;
    this.v.target = target;
    this.show(null);
  }
  jump() {
    this.controls.jump = true;
  }
  setQuality(q: Quality) {
    this.quality = q;
    saveQuality(q);
    this.view?.quality.select(q);
    this.redraw();
  }
  mount(canvas: HTMLCanvasElement, props: GameComponentProps, refresh: () => void) {
    const { input, audio, onFps, onScore, settings } = props;
    this.redraw = refresh;
    const v = this.v,
      s = v.s;
    let view: ReturnType<typeof createView>;
    try {
      view = this.view = createView(canvas, v, this.quality, this.touch, settings.reducedMotion);
    } catch (e) {
      console.error(e);
      this.fault = "The 3D view couldn’t open. Enable WebGL 2 and reopen the game.";
      refresh();
      return () => {};
    }
    const keys = this.buttons,
      c = this.controls;
    let stick = 0,
      strafe = 0,
      pressed = false,
      drag: number | null = null,
      moved = 0,
      x = 0,
      y = 0,
      fireOnce = false;
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.matches("input,select,textarea")) {
        if (e.code === "Escape") e.target.blur();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const key = e.code;
      if (["Escape", "KeyP", "Tab", "KeyM", "KeyI", "KeyH"].includes(key)) {
        if (v.panel && key === "Tab" && e.target instanceof HTMLElement && e.target.closest(".ps-dialog"))
          return;
        e.preventDefault();
        const panel =
          key === "Tab"
            ? "Captain"
            : key === "KeyM"
              ? "Chart"
              : key === "KeyI"
                ? "Hold"
                : key === "KeyH"
                  ? "Guide"
                  : "Pause";
        this.show(v.panel === panel || (v.panel && panel === "Pause") ? null : panel);
        drag = null;
        pressed = false;
        stick = strafe = 0;
        return;
      }
      if (v.panel) return;
      keys.add(key);
      if (key === "Space") c.jump = true;
      if (key === "KeyF") fireOnce = true;
      const i = ["KeyE", "KeyQ", "KeyG", "KeyT"].indexOf(key);
      if (i >= 0) this.interact(i);
    };
    const up = (e: KeyboardEvent) => keys.delete(e.code);
    const begin = (e: PointerEvent) => {
      if (v.panel || drag !== null) return;
      canvas.setPointerCapture(e.pointerId);
      x = e.clientX;
      y = e.clientY;
      drag = e.pointerId;
      moved = 0;
      pressed = e.button === 2;
    };
    const move = (e: PointerEvent) => {
      if (v.panel || drag !== e.pointerId) return;
      const dx = e.clientX - x,
        dy = e.clientY - y;
      x = e.clientX;
      y = e.clientY;
      moved += Math.hypot(dx, dy);
      v.look(dx * 0.006, -dy * 0.005);
    };
    const end = (e: PointerEvent) => {
      if (drag !== e.pointerId) return;
      if (!v.panel && moved < 6 && e.type === "pointerup") fireOnce = true;
      pressed = false;
      drag = null;
    };
    const joy = canvas.parentElement!.querySelector<HTMLElement>(".ps-stick");
    const steer = (e: PointerEvent) => {
      if (!joy || (!joy.hasPointerCapture(e.pointerId) && e.type !== "pointerdown")) return;
      if (e.type === "pointerdown") joy.setPointerCapture(e.pointerId);
      const r = joy.getBoundingClientRect();
      strafe = clamp((e.clientX - r.x - r.width / 2) / (r.width * 0.34), -1, 1);
      stick = clamp((r.y + r.height / 2 - e.clientY) / (r.width * 0.34), -1, 1);
      if (Math.abs(strafe) < 0.16) strafe = 0;
      if (Math.abs(stick) < 0.16) stick = 0;
      joy.style.setProperty("--x", strafe * 32 + "%");
      joy.style.setProperty("--y", -stick * 32 + "%");
    };
    const stop = () => {
      strafe = stick = 0;
      joy?.style.removeProperty("--x");
      joy?.style.removeProperty("--y");
    };
    const pause = () => {
      stop();
      pressed = false;
      drag = null;
      fireOnce = false;
      keys.clear();
      if (!v.panel || v.panel === "Merchant") this.show("Pause");
      this.save();
    };
    const hide = () => {
      if (document.hidden) pause();
    };
    const context = (e: Event) => e.preventDefault();
    const abort = new AbortController(),
      options = { signal: abort.signal };
    window.addEventListener("keydown", down, options);
    window.addEventListener("keyup", up, options);
    window.addEventListener("blur", pause, options);
    window.addEventListener("pagehide", pause, options);
    document.addEventListener("visibilitychange", hide, options);
    canvas.addEventListener("pointerdown", begin, options);
    canvas.addEventListener("pointermove", move, options);
    canvas.addEventListener("pointerup", end, options);
    canvas.addEventListener("pointercancel", end, options);
    canvas.addEventListener("contextmenu", context, options);
    joy?.addEventListener("pointerdown", steer, options);
    joy?.addEventListener("pointermove", steer, options);
    joy?.addEventListener("lostpointercapture", stop, options);
    let prev = 0,
      acc = 0,
      draw = 0,
      frame = 0,
      lastSave = s.time,
      lastReport = 0,
      lastPanel = v.panel,
      painted = false;
    const tick = 1 / 60;
    const loop = (ms: number) => {
      const elapsed = prev ? ms - prev : 16.7;
      prev = ms;
      this.time = Date.now();
      const pauseWorld = !!v.panel && v.panel !== "Merchant";
      if (!pauseWorld) {
        this.rate.next(ms);
        view.quality.sample(elapsed);
      }
      const dt = Math.min(0.133, elapsed * 0.001);
      acc += dt;
      if (!v.panel) {
        c.forward = stick + Number(input.isDown("up")) - Number(input.isDown("down"));
        c.side = strafe + Number(keys.has("KeyD")) - Number(keys.has("KeyA"));
        c.look = Number(keys.has("ArrowRight")) - Number(keys.has("ArrowLeft"));
        c.run = keys.has("ShiftLeft") || keys.has("ShiftRight") || keys.has("run");
        c.fire = pressed || fireOnce || keys.has("KeyF");
        c.repair = keys.has("KeyR");
      }
      while (acc >= tick) {
        v.step(tick, v.panel ? neutral : c, this.time);
        c.jump = false;
        fireOnce = false;
        acc -= tick;
      }
      if (v.dirty || s.time - lastSave > 5) {
        this.save();
        lastSave = s.time;
      }
      for (const event of v.events) {
        view.trace(event);
        switch (event.kind) {
          case "coin":
            audio.fortlitePickup();
            break;
          case "shoot":
            audio.fortliteFire(s.rifle ? "rifle" : "pistol");
            break;
          case "step":
            audio.fortliteFootstep(c.run);
            break;
          case "boom":
            audio.explosion();
            break;
          case "impact":
            audio.fortliteDamage();
            break;
          case "jump":
            audio.fortliteLand();
            break;
        }
      }
      v.events.length = 0;
      if (!painted || !pauseWorld || lastPanel !== v.panel || ms - draw >= 210) {
        view.frame(dt, Math.min(1.3, Math.hypot(c.side, c.forward) * (c.run ? 1.3 : 0.9)), c.fire);
        painted = true;
      }
      if (ms - draw > (pauseWorld ? 210 : 82) || v.panel !== lastPanel) {
        draw = ms;
        lastPanel = v.panel;
        refresh();
      }
      if (ms - lastReport > 1000) {
        lastReport = ms;
        onFps(this.rate.value);
        onScore(s.bank);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      abort.abort();
      this.save();
      view.dispose();
      this.view = null;
      this.redraw = () => {};
    };
  }
}
