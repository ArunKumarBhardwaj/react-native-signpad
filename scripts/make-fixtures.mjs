// Writes fixtures/strokes.json: input strokes and the curves src/engine.ts makes from them.
// Run after changing the drawing method: yarn prepare && node scripts/make-fixtures.mjs
import { writeFileSync } from 'node:fs';
import { curvesOf } from '../lib/module/engine.js';

const stroke = (points, extra = {}) => ({
  color: 'black',
  dotSize: 1.5,
  minWidth: 0.5,
  maxWidth: 2.5,
  compositeOperation: 'source-over',
  points,
  ...extra,
});

const strokes = {
  dot: stroke([{ x: 10, y: 10, time: 0 }]),
  twoPoints: stroke([
    { x: 0, y: 0, time: 0 },
    { x: 100, y: 0, time: 20 },
  ]),
  wave: stroke(
    Array.from({ length: 30 }, (_, i) => ({
      x: i * 7,
      y: 50 + 30 * Math.sin(i / 3),
      time: i * (8 + (i % 5)),
    }))
  ),
  repeatedPointAndTime: stroke([
    { x: 5, y: 5, time: 10 },
    { x: 5, y: 5, time: 10 },
    { x: 40, y: 45, time: 10 },
    { x: 80, y: 15, time: 30 },
  ]),
  pressure: stroke(
    Array.from({ length: 12 }, (_, i) => ({
      x: i * 11,
      y: i * i,
      time: i * 8,
      pressure: Math.min(1, i / 9),
    })),
    { minWidth: 1, maxWidth: 6 }
  ),
};

const cases = Object.entries(strokes).map(([name, value]) => ({
  name,
  stroke: value,
  curves: curvesOf(value),
}));
writeFileSync(new URL('../fixtures/strokes.json', import.meta.url), JSON.stringify(cases, null, 1) + '\n');
