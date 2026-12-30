import { clamp, wrap } from "./world";

export const launchSpeed = 6.45;
export const gravity = 16;
// Joint centres and boot dimensions in the captain's local coordinates.
export const hipHeight = 0.904,
  thigh = 0.42,
  shin = 0.38,
  sole = 0.101;
const tau = Math.PI * 2;
const unit = (n: number) => clamp(n, 0, 1);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function smooth(n: number) {
  const t = unit(n);
  return t * t * (3 - 2 * t);
}

// One cycle goes from a left foot strike to the next left foot strike.
// Drive it with travel after collision resolution, relative to the deck.
export class Motion {
  phase = 0;
  weight = 0;
  speed = 0;
  yaw = 0;
  airborne = false;
  lead = 0;
  takeoff = 0;
  landing = 1;

  stop(yaw: number) {
    this.phase = this.weight = this.speed = this.takeoff = 0;
    this.airborne = false;
    this.landing = 1;
    this.yaw = yaw;
  }

  advance(dt: number, dx: number, dz: number, vertical: number, facing = this.yaw) {
    const distance = Math.hypot(dx, dz);
    const moving = distance > dt * 0.06;
    const speed = Math.min(8.1, distance / dt);
    const direction = moving ? Math.atan2(dx, -dz) : facing;
    this.yaw = wrap(this.yaw + clamp(wrap(direction - this.yaw), -dt * 19, dt * 19));
    if (vertical !== 0) {
      if (!this.airborne) {
        // Keep the foot already coming through as the leading knee.
        this.lead = this.phase > 0.1 && this.phase < 0.6 ? 1 : 0;
        this.takeoff = Math.max(this.weight, unit(speed / 4.5));
      }
      this.airborne = true;
      this.landing = 1;
      return false;
    }
    const touched = this.airborne;
    this.airborne = false;
    if (touched) {
      this.phase = this.lead * 0.5;
      this.landing = 0;
    } else this.landing = Math.min(1, this.landing + dt / 0.245);
    if (moving) this.speed = mix(this.speed, speed, this.weight < 0.02 ? 1 : 1 - Math.exp(-dt * 20));
    this.weight = mix(this.weight, moving ? unit(speed / 1.3) : 0, 1 - Math.exp(-dt * 24));
    if (!moving && this.weight < 0.01) this.phase = this.weight = this.speed = 0;
    if (!moving || touched) return touched;
    const before = this.phase;
    this.phase += distance / strideLength(this.speed);
    const strike = Math.floor(this.phase * 2) !== Math.floor(before * 2);
    this.phase %= 1;
    return strike;
  }
}

const strideLength = (speed: number) => clamp(1.05 + 0.39 * speed, 1.35, 4.14);
class Leg {
  forward = 0;
  roll = 0;
  height = sole;
  pitch = 0;
  hip = 0;
  knee = 0;
  ankle = 0;

  // Roll from heel to toe in stance. During recovery the heel folds up
  // behind the runner before the knee drives forward.
  stride(t: number, speed: number, weight: number, run: number, sprint: number) {
    const contact = 0.53 - 0.268 * run - 0.064 * sprint;
    const span = contact * strideLength(speed);
    const push = 0.42 + 0.42 * run + 0.14 * sprint;
    let lift = 0;
    if (t < contact) {
      const progress = t / contact;
      this.forward = span * (0.405 - progress);
      this.pitch = 0.1 * (1 - smooth(progress * 4)) - push * smooth((progress - 0.46) / 0.54);
    } else {
      const u = (t - contact) / (1 - contact);
      this.forward = span * (u - 0.595 - (0.24 + 0.032 * run + 0.03 * sprint) * Math.sin(tau * u));
      this.pitch =
        -push -
        (0.15 + 0.33 * run) * Math.sin(Math.PI * unit(u / 0.8)) +
        (push + 0.1) * smooth((u - 0.29) / 0.56);
      lift = (0.064 + 0.19 * run + 0.065 * sprint) * Math.sin(Math.PI * Math.pow(u, 0.72)) ** 1.6;
    }
    this.forward *= weight;
    this.pitch *= weight;
    const edge = this.pitch > 0 ? 0.091 : 0.175;
    this.height = sole * Math.cos(this.pitch) + edge * Math.abs(Math.sin(this.pitch)) + lift * weight;
  }

  jump(lead: boolean, travel: number, progress: number, blend: number) {
    const drive = smooth(progress / 0.34) * (1 - smooth((progress - 0.48) / 0.49));
    const tuck = Math.sin(Math.PI * progress);
    const step = lead ? 1 : -1;
    const forward = step * (0.04 + travel * 0.17) + drive * (lead ? 0.07 : -0.25 * travel);
    this.forward = mix(this.forward, forward, blend);
    this.height = mix(
      this.height,
      sole + 0.018 + 0.11 * tuck + drive * (lead ? 0.16 + travel * 0.11 : 0.098),
      blend,
    );
    this.pitch = mix(this.pitch, -0.09 - (lead ? 0.3 : 0.49 + 0.55 * travel) * tuck, blend);
  }

  // Two-link inverse kinematics. Keep the sole planted without stretching
  // the knee, even when blending a stride into a crouch.
  solve(pelvis: number) {
    const dy = (pelvis - this.height) / Math.cos(this.roll);
    const cos = (dy * dy + this.forward * this.forward - thigh * thigh - shin * shin) / (2 * thigh * shin);
    this.knee = -Math.acos(clamp(cos, -1, 0.998));
    this.hip =
      Math.atan2(this.forward, dy) +
      Math.atan2(-shin * Math.sin(this.knee), thigh + shin * Math.cos(this.knee));
    this.ankle = this.pitch - this.hip - this.knee;
  }
}

export class RunningPose {
  legs = [new Leg(), new Leg()];
  stride = 0;
  pelvis = hipHeight;
  lean = 0;
  swing = 0;
  bend = 0;
  sway = 0;
  spread = 0;
  armLift = 0;
  sample(m: Motion, vertical: number, reduced: boolean, strafeAngle = 0) {
    const w = m.weight;
    this.stride = w;
    const run = unit((m.speed - 1.4) / 3.4),
      sprint = unit((m.speed - 4.8) / 3.26);
    const phase = m.phase * tau;
    const progress = m.airborne ? unit((launchSpeed - vertical) / (2 * launchSpeed)) : 1;
    const flight = m.airborne ? smooth(progress / 0.18) : 1 - smooth(m.landing * 2.5);
    const impact = Math.sin(Math.PI * smooth(m.landing ** 0.74)) ** 2;
    const drive = Math.sin(Math.PI * progress);
    const bob = Math.cos(2 * phase - 1.45) * (0.014 + 0.027 * run + 0.008 * sprint);
    const height = 0.891 - w * (0.04 + 0.023 * run + 0.019 * sprint + bob);
    const push = m.airborne ? Math.sin(Math.PI * unit(progress / 0.135)) ** 2 : 0;
    this.pelvis =
      mix(height, 0.86 - 0.054 * drive, flight) - impact * (0.15 - 0.058 * w) - push * (0.068 - 0.045 * w);
    for (let j = 0; j < 2; j++) {
      const leg = this.legs[j];
      leg.stride((m.phase + 0.5 * j) % 1, m.speed, w, run, sprint);
      if (flight) leg.jump(j === m.lead, m.takeoff, progress, flight);
      // Keep the chest facing the sight while stepping sideways or backing up.
      const lateral = leg.forward * Math.sin(strafeAngle);
      leg.roll = clamp(lateral * 0.65, j === 0 ? -0.4 : -0.085, j === 0 ? 0.085 : 0.4);
      leg.forward *= Math.cos(strafeAngle);
      // Ease in to full extension rather than snapping into a locked knee.
      const limit =
        leg.height +
        Math.cos(leg.roll) * Math.sqrt(Math.max(0, (thigh + shin - 0.009) ** 2 - leg.forward ** 2));
      const near = Math.max(0, 0.055 - Math.abs(this.pelvis - limit));
      this.pelvis = Math.min(this.pelvis, limit) - (near * near) / (4 * 0.055);
    }
    for (const leg of this.legs) leg.solve(this.pelvis);
    const style = reduced ? 0.5 : 1;
    this.lean =
      -mix((0.052 + 0.104 * run + 0.072 * sprint) * w, 0.079 + 0.14 * drive, flight) - 0.17 * impact * style;
    this.sway = style * 0.028 * w * (1 - flight) * Math.cos(phase - 0.75);
    this.swing = mix(
      w * Math.cos(phase + 0.63) * (0.36 + 0.28 * run + 0.18 * sprint),
      (m.lead === 0 ? 1 : -1) * m.takeoff * (0.33 + 0.48 * drive),
      flight,
    );
    this.bend = mix(0.17 + w * (0.35 + 0.65 * run + 0.1 * sprint), 0.71 + 0.34 * drive, flight);
    this.armLift = flight * (1 - m.takeoff) * 0.89 * Math.sin(Math.PI * progress ** 0.72) - impact * 0.23;
    this.spread = flight * (0.52 - 0.37 * m.takeoff) * drive + 0.18 * impact;
  }
}

// Swimming pivots around the shoulders at the waterline. Cycle the crawl
// from travel, so pushing against a hull settles into a tread.
export class SwimMotion {
  yaw = 0;
  stroke = 0;
  effort = 0;

  advance(dt: number, dx: number, dz: number, facing: number, aiming: boolean) {
    const distance = Math.hypot(dx, dz);
    const moving = distance > dt * 0.06 && !aiming;
    const direction = moving ? Math.atan2(dx, -dz) : facing;
    this.yaw = aiming ? facing : wrap(this.yaw + clamp(wrap(direction - this.yaw), -dt * 12, dt * 12));
    this.effort = mix(
      this.effort,
      moving ? unit(distance / (dt * 2.6)) : 0,
      1 - Math.exp(-dt * (aiming ? 24 : 11)),
    );
    if (moving) this.stroke = (this.stroke + (distance * tau) / 3.65) % tau;
    if (!moving && this.effort < 0.005) this.effort = 0;
  }
}
