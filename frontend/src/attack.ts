import { attackTarget } from '../../shared/ballistics';
import type { Battle, Point } from '../../shared/battle';

export const recognitionMs = 70;
export type Sight = { angle?: number; manual: boolean; ring: boolean; opacity: number; flash: number };

export class AttackGesture {
  private start?: number;
  private direction?: number;
  private sampled = false;
  private released = false;

  begin(now: number) {
    this.reset();
    this.start = now;
  }
  move(x: number, y: number) {
    if (this.start != null && Math.hypot(x, y) >= 8) this.direction = Math.atan2(y, x);
  }
  end() {
    // An entire drag may fit between two animation frames.
    this.released = this.start != null && !this.sampled;
    this.start = undefined;
  }
  reset() {
    this.start = this.direction = undefined;
    this.released = this.sampled = false;
  }
  read(now: number) {
    const held = this.start != null;
    const tap = this.released;
    const ready = tap || (this.start != null && (this.direction != null || now - this.start >= recognitionMs));
    if (ready) this.sampled = true;
    this.released = false;
    return { held, tap, ready, angle: held || tap ? this.direction : undefined };
  }
}

export class AttackSight {
  private last?: Sight;
  private at = 0;
  private shot = -Infinity;
  private cooldown = 0;

  update(now: number, cooldown: number, angle: number | undefined, manual: boolean, ring: boolean): Sight | undefined {
    if (cooldown > this.cooldown) this.shot = now;
    this.cooldown = cooldown;
    const flash = Math.max(0, 1 - (now - this.shot) / 95);
    if (ring || angle != null) {
      this.at = now;
      return this.last = { angle, manual, ring, opacity: 1, flash };
    }
    const opacity = 1 - (now - this.at) / 105;
    if (this.last && opacity > 0) return { ...this.last, opacity, flash };
    this.last = undefined;
  }
}

export function resolveAttack(b: Battle, gesture: ReturnType<AttackGesture['read']>, mouse: Point | null, pressed: boolean, synchronized = true) {
  const mobile = gesture.held || gesture.tap;
  const target = mobile ? (synchronized && gesture.angle == null ? attackTarget(b, b.me) : null) : mouse;
  const angle = gesture.angle ?? (target ? Math.atan2(target.y - b.me.y, target.x - b.me.x) : undefined);
  const fire = mobile ? gesture.ready && angle != null : pressed;
  return { angle, manual: gesture.angle != null, fire, tap: gesture.tap };
}
