import { curvesOf, type Size, type StrokeGroup } from './engine';

const n = (value: number) => String(Math.round(value * 1000) / 1000);
const attr = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

type SvgInput = Size & { strokes: StrokeGroup[]; image?: string; backgroundColor?: string };

function shapes(stroke: StrokeGroup, color: string): string {
  const first = stroke.points[0]!;
  if (stroke.points.length === 1) {
    return `<circle cx="${n(first.x)}" cy="${n(first.y)}" r="${n(stroke.dotSize)}" fill="${color}"/>`;
  }
  return curvesOf(stroke)
    .map(
      (c) =>
        `<path d="M${n(c.x0)},${n(c.y0)}C${n(c.x1)},${n(c.y1)} ${n(c.x2)},${n(c.y2)} ${n(c.x3)},${n(c.y3)}" ` +
        `stroke-width="${n(c.startRadius + c.endRadius)}" stroke="${color}" fill="none" stroke-linecap="round"/>`
    )
    .join('');
}

export function toSvg({ width, height, strokes, image, backgroundColor }: SvgInput): string {
  let ink = '';
  let masks = 0;
  for (const stroke of strokes) {
    if (stroke.compositeOperation === 'destination-out') {
      // Erasing hides everything drawn so far, but nothing drawn later.
      const id = `e${masks++}`;
      ink =
        `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${n(width)}" height="${n(height)}">` +
        `<rect width="100%" height="100%" fill="#fff"/>${shapes(stroke, '#000')}</mask><g mask="url(#${id})">${ink}</g>`;
    } else {
      ink += shapes(stroke, attr(stroke.color));
    }
  }
  const size = `width="${n(width)}" height="${n(height)}"`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${n(width)} ${n(height)}" ${size}>` +
    (backgroundColor ? `<rect ${size} fill="${attr(backgroundColor)}"/>` : '') +
    (image ? `<image ${size} xlink:href="${attr(image)}" href="${attr(image)}"/>` : '') +
    `${ink}</svg>`
  );
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Base64 of the UTF-8 bytes. `btoa` is missing in some engines and rejects non-Latin text. */
export function base64(text: string): string {
  const bytes: number[] = [];
  for (const char of unescape(encodeURIComponent(text))) bytes.push(char.charCodeAt(0));
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const [a, b, c] = [bytes[i]!, bytes[i + 1], bytes[i + 2]];
    out += ALPHABET[a >> 2]! + ALPHABET[((a & 3) << 4) | ((b ?? 0) >> 4)]!;
    out += b === undefined ? '=' : ALPHABET[((b & 15) << 2) | ((c ?? 0) >> 6)]!;
    out += c === undefined ? '=' : ALPHABET[c & 63]!;
  }
  return out;
}
