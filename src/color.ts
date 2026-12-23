import { processColor } from 'react-native';

/** A signed 32-bit ARGB number, the form both platforms take. */
export function toArgb(color: string | undefined, fallback: number): number {
  if (!color) return fallback;
  const value = processColor(color);
  if (typeof value !== 'number') {
    console.warn(`react-native-signpad: "${color}" is not a colour`);
    return fallback;
  }
  return value | 0;
}

export const BLACK = 0xff000000 | 0;
export const TRANSPARENT = 0;
