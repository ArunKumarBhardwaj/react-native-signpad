import type { Size, StrokeGroup, StrokePoint } from './engine';

export type Drawing = { strokes: StrokeGroup[]; size?: Size };

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/**
 * Accepts strokes saved by this library, react-native-signature-canvas or
 * signature_pad (which says `penColor`), and drops anything that can't be drawn.
 */
export function parseDrawing(input: unknown): Drawing {
  let value = input;
  // signature-canvas users save what onGetData gave them, sometimes stringified twice.
  for (let i = 0; i < 2 && typeof value === 'string'; i++) value = JSON.parse(value);
  if (Array.isArray(value)) return { strokes: parseStrokes(value) };

  const { strokes, width, height } = (value ?? {}) as Record<string, unknown>;
  if (!Array.isArray(strokes)) throw new Error('Signature data must be an array of strokes');
  const sized = isNumber(width) && isNumber(height) && width > 0 && height > 0;
  return { strokes: parseStrokes(strokes), ...(sized && { size: { width, height } }) };
}

function parseStrokes(input: unknown[]): StrokeGroup[] {
  return input.flatMap((raw: any): StrokeGroup[] => {
    const group = (raw ?? {}) as Record<string, unknown>;
    const points = (Array.isArray(raw) ? raw : Array.isArray(group.points) ? group.points : [])
      .filter((p) => p && isNumber(p.x) && isNumber(p.y))
      .map((p, i): StrokePoint => {
        const point: StrokePoint = { x: p.x, y: p.y, time: isNumber(p.time) ? p.time : i * 16 };
        // signature_pad writes 0 or 0.5 for a finger or mouse; neither is real pressure.
        if (isNumber(p.pressure) && p.pressure > 0 && p.pressure !== 0.5) point.pressure = p.pressure;
        return point;
      });
    if (points.length === 0) return [];

    const minWidth = isNumber(group.minWidth) ? group.minWidth : 0.5;
    const maxWidth = isNumber(group.maxWidth) ? group.maxWidth : 2.5;
    return [
      {
        color: String(group.color ?? group.penColor ?? 'black'),
        dotSize: isNumber(group.dotSize) && group.dotSize > 0 ? group.dotSize : (minWidth + maxWidth) / 2,
        minWidth,
        maxWidth,
        compositeOperation:
          group.compositeOperation === 'destination-out' ? 'destination-out' : 'source-over',
        points,
      },
    ];
  });
}
