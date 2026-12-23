/**
 * The drawing method. `ios/Core/InkEngine.swift` and `InkEngine.kt` are ports of
 * this file; `fixtures/strokes.json` holds the numbers all three must produce.
 * Change one, change all three.
 */

export type StrokePoint = {
  x: number;
  y: number;
  /** Milliseconds. Only differences matter. */
  time: number;
  /** 0 to 1. Present only for a stylus that reports it. */
  pressure?: number;
};

export type StrokeGroup = {
  color: string;
  dotSize: number;
  /** Radii, as in signature_pad: the drawn line is twice as wide. */
  minWidth: number;
  maxWidth: number;
  compositeOperation: 'source-over' | 'destination-out';
  points: StrokePoint[];
};

/** A cubic curve whose radius goes from `startRadius` to `endRadius`. */
export type Curve = {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  x3: number;
  y3: number;
  startRadius: number;
  endRadius: number;
};

const VELOCITY_WEIGHT = 0.7;

export function distance(a: StrokePoint, b: StrokePoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Turns points into curves one at a time, so a stroke can be drawn live. */
export class CurveBuilder {
  private window: StrokePoint[] = [];
  private velocity = 0;
  private radius: number;

  constructor(
    private readonly minWidth: number,
    private readonly maxWidth: number,
    dotSize: number
  ) {
    this.radius = dotSize;
  }

  /** The curve this point completes, if any. It ends one point back. */
  add(point: StrokePoint): Curve | null {
    const w = this.window;
    if (w.length === 0) w.push(point);
    w.push(point);
    if (w.length > 4) w.shift();
    return w.length === 4 ? this.curve() : null;
  }

  /** The last piece of the stroke. Without it a line stops short of the finger. */
  finish(): Curve | null {
    const last = this.window[this.window.length - 1];
    return last && this.window.length >= 3 ? this.add(last) : null;
  }

  private curve(): Curve {
    const [p0, p1, p2, p3] = this.window as [StrokePoint, StrokePoint, StrokePoint, StrokePoint];
    const [cx1, cy1] = controlPoint(p0, p1, p2, 1);
    const [cx2, cy2] = controlPoint(p1, p2, p3, -1);
    const startRadius = this.radius;
    this.radius = this.nextRadius(p1, p2);
    return {
      x0: p1.x,
      y0: p1.y,
      x1: cx1,
      y1: cy1,
      x2: cx2,
      y2: cy2,
      x3: p2.x,
      y3: p2.y,
      startRadius,
      endRadius: this.radius,
    };
  }

  private nextRadius(from: StrokePoint, to: StrokePoint): number {
    if (to.pressure !== undefined) {
      const pressure = Math.min(Math.max(to.pressure, 0), 1);
      return this.minWidth + (this.maxWidth - this.minWidth) * pressure;
    }
    const elapsed = to.time - from.time;
    const speed = elapsed > 0 ? distance(from, to) / elapsed : 0;
    this.velocity = VELOCITY_WEIGHT * speed + (1 - VELOCITY_WEIGHT) * this.velocity;
    return Math.max(this.maxWidth / (this.velocity + 1), this.minWidth);
  }
}

/** Control point next to `b` on the side of `c` (side 1) or `a` (side -1). */
function controlPoint(a: StrokePoint, b: StrokePoint, c: StrokePoint, side: 1 | -1): [number, number] {
  const l1 = distance(a, b);
  const l2 = distance(b, c);
  const k = l1 + l2 > 0 ? l2 / (l1 + l2) : 0;
  const m1x = (a.x + b.x) / 2;
  const m1y = (a.y + b.y) / 2;
  const m2x = (b.x + c.x) / 2;
  const m2y = (b.y + c.y) / 2;
  const tx = b.x - (m2x + (m1x - m2x) * k);
  const ty = b.y - (m2y + (m1y - m2y) * k);
  return side === 1 ? [m2x + tx, m2y + ty] : [m1x + tx, m1y + ty];
}

export function curvesOf(stroke: StrokeGroup): Curve[] {
  const builder = new CurveBuilder(stroke.minWidth, stroke.maxWidth, stroke.dotSize);
  const curves: Curve[] = [];
  for (const point of stroke.points) {
    const curve = builder.add(point);
    if (curve) curves.push(curve);
  }
  const last = builder.finish();
  if (last) curves.push(last);
  return curves;
}

export type Dab = { x: number; y: number; radius: number };

/** Positions along a curve, close enough together to look continuous. */
export function dabsAlong(c: Curve): Dab[] {
  const length =
    Math.hypot(c.x1 - c.x0, c.y1 - c.y0) +
    Math.hypot(c.x2 - c.x1, c.y2 - c.y1) +
    Math.hypot(c.x3 - c.x2, c.y3 - c.y2);
  const steps = Math.min(Math.max(Math.ceil(length / 1.5), 1), 400);
  const dabs: Dab[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const a = u * u * u;
    const b = 3 * u * u * t;
    const d = 3 * u * t * t;
    const e = t * t * t;
    dabs.push({
      x: a * c.x0 + b * c.x1 + d * c.x2 + e * c.x3,
      y: a * c.y0 + b * c.y1 + d * c.y2 + e * c.y3,
      radius: c.startRadius + (c.endRadius - c.startRadius) * t,
    });
  }
  return dabs;
}

export type Size = { width: number; height: number };
export type Fit = { scale: number; dx: number; dy: number };

export const IDENTITY: Fit = { scale: 1, dx: 0, dy: 0 };

/** Centres `content` inside `box` at the largest size that shows all of it. */
export function fitInside(content: Size, box: Size): Fit {
  if (content.width <= 0 || content.height <= 0 || box.width <= 0 || box.height <= 0) return IDENTITY;
  const scale = Math.min(box.width / content.width, box.height / content.height);
  return {
    scale,
    dx: (box.width - content.width * scale) / 2,
    dy: (box.height - content.height * scale) / 2,
  };
}

export function mapStroke(stroke: StrokeGroup, fit: Fit): StrokeGroup {
  if (fit.scale === 1 && fit.dx === 0 && fit.dy === 0) return stroke;
  return {
    ...stroke,
    dotSize: stroke.dotSize * fit.scale,
    minWidth: stroke.minWidth * fit.scale,
    maxWidth: stroke.maxWidth * fit.scale,
    points: stroke.points.map((p) => ({ ...p, x: p.x * fit.scale + fit.dx, y: p.y * fit.scale + fit.dy })),
  };
}
