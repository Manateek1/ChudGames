import { graphics, type Quality } from "./empire";

export class Fidelity {
  tier: number;
  setting: Quality;
  private sum = 0;
  private frames = 0;
  private recovery = 0;
  readonly touch: boolean;
  constructor(q: Quality, touch: boolean) {
    this.touch = touch;
    this.setting = q;
    this.tier = q === "Auto" ? (touch ? 1 : 2) : graphics.indexOf(q) - 1;
  }
  select(q: Quality) {
    this.setting = q;
    this.tier = q === "Auto" ? (this.touch ? 1 : 2) : graphics.indexOf(q) - 1;
    this.frames = this.sum = this.recovery = 0;
  }
  sample(ms: number) {
    if (this.setting !== "Auto" || ms <= 0 || ms > 250) return;
    this.sum += ms;
    this.frames++;
    if (this.sum < 1600) return;
    const average = this.sum / this.frames;
    if (average > (this.touch ? 36 : 21)) {
      this.tier = Math.max(0, this.tier - 1);
      this.recovery = 0;
    } else if (average < (this.touch ? 26 : 17.7)) {
      if (++this.recovery >= 5) {
        // Keep the largest shadow atlas opt-in. Allocating it in the
        // middle of a fight stalls otherwise smooth browser frames.
        if (this.tier < 2) this.tier++;
        this.recovery = 0;
      }
    } else this.recovery = 0;
    this.frames = this.sum = 0;
  }
}
