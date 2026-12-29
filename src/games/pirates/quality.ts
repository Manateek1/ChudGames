import { graphics, type Quality } from "./empire";

export class Fidelity {
  tier: number;
  setting: Quality;
  private sum = 0;
  private frames = 0;
  private recovery = 0;
  private atThirty = 0;
  private seenFaster = false;
  readonly touch: boolean;
  constructor(q: Quality, touch: boolean) {
    this.touch = touch;
    this.setting = q;
    this.tier = q === "Auto" ? (touch ? 1 : 2) : graphics.indexOf(q) - 1;
  }
  select(q: Quality) {
    this.setting = q;
    this.tier = q === "Auto" ? (this.touch ? 1 : 2) : graphics.indexOf(q) - 1;
    this.frames = this.sum = this.recovery = this.atThirty = 0;
    this.seenFaster = false;
  }
  sample(ms: number) {
    if (this.setting !== "Auto" || ms <= 0 || ms > 250) return;
    this.sum += ms;
    this.frames++;
    if (Math.abs(ms - 1000 / 30) < 0.5) this.atThirty++;
    if (this.sum < 1600) return;
    const average = this.sum / this.frames;
    // Some browsers cap all animation at 30 Hz. Dropping detail cannot
    // improve that cadence. Still respond to jitter or a fall from 60 Hz.
    if (average < 25) this.seenFaster = true;
    const capped = !this.seenFaster && this.atThirty >= this.frames - 1;
    if (!capped && average > (this.touch ? 36 : 21)) {
      this.tier = Math.max(0, this.tier - 1);
      this.recovery = 0;
    } else if (average < (this.touch ? 26 : 17.7) || (capped && this.tier < (this.touch ? 1 : 2))) {
      if (++this.recovery >= 5) {
        // Keep the largest shadow atlas opt-in. Allocating it in the
        // middle of a fight stalls otherwise smooth browser frames.
        if (this.tier < 2) this.tier++;
        this.recovery = 0;
      }
    } else this.recovery = 0;
    this.frames = this.sum = this.atThirty = 0;
  }
}
