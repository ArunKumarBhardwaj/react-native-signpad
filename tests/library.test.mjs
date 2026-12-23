import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { curvesOf, dabsAlong, fitInside, mapStroke } from '../lib/module/engine.js';
import { parseDrawing } from '../lib/module/strokes.js';
import { base64, toSvg } from '../lib/module/svg.js';

const cases = JSON.parse(readFileSync(new URL('../fixtures/strokes.json', import.meta.url), 'utf8'));
const named = (name) => cases.find((c) => c.name === name);

test('curves match the shared fixtures', () => {
  for (const { name, stroke, curves } of cases) assert.deepEqual(curvesOf(stroke), curves, name);
});

test('a line reaches its first and last point', () => {
  for (const { name, stroke, curves } of cases.filter((c) => c.stroke.points.length > 1)) {
    const first = stroke.points[0];
    const last = stroke.points.at(-1);
    assert.deepEqual([curves[0].x0, curves[0].y0], [first.x, first.y], name);
    assert.deepEqual([curves.at(-1).x3, curves.at(-1).y3], [last.x, last.y], name);
  }
});

test('repeated points and times never give NaN', () => {
  for (const curve of named('repeatedPointAndTime').curves) {
    assert.ok(Object.values(curve).every(Number.isFinite));
    assert.ok(dabsAlong(curve).every((d) => Object.values(d).every(Number.isFinite)));
  }
});

test('fits and maps back without drift', () => {
  const fit = fitInside({ width: 300, height: 200 }, { width: 600, height: 200 });
  assert.deepEqual(fit, { scale: 1, dx: 150, dy: 0 });
  const half = fitInside({ width: 300, height: 200 }, { width: 150, height: 200 });
  const back = { scale: 1 / half.scale, dx: -half.dx / half.scale, dy: -half.dy / half.scale };
  const { stroke } = named('twoPoints');
  assert.deepEqual(mapStroke(mapStroke(stroke, half), back).points, stroke.points);
  assert.deepEqual(fitInside({ width: 0, height: 0 }, { width: 10, height: 10 }), { scale: 1, dx: 0, dy: 0 });
});

test('reads data from signature-canvas, signature_pad and getDrawing', () => {
  const canvas = [{ color: 'red', dotSize: 2, minWidth: 1, maxWidth: 3, points: [{ x: 1, y: 2, time: 3 }] }];
  const { strokes } = parseDrawing(JSON.stringify(JSON.stringify(canvas)));
  assert.equal(strokes[0].color, 'red');
  assert.equal(strokes[0].compositeOperation, 'source-over');
  assert.equal(
    parseDrawing([{ penColor: 'blue', dotSize: 0, points: [{ x: 1, y: 1, time: 1 }] }]).strokes[0].color,
    'blue'
  );
  assert.deepEqual(parseDrawing({ width: 10, height: 20, strokes: canvas }).size, { width: 10, height: 20 });
});

test('drops what cannot be drawn and rejects what is not a signature', () => {
  assert.deepEqual(parseDrawing([{ points: [] }, null, { points: [{ x: null, y: 1 }] }]).strokes, []);
  assert.throws(() => parseDrawing('{"a":1}'));
  assert.throws(() => parseDrawing('nope'));
});

test('SVG escapes values and keeps erasing in order', () => {
  const { stroke } = named('dot');
  const svg = toSvg({
    width: 100,
    height: 50,
    strokes: [{ ...stroke, color: '"><b>' }, { ...stroke, compositeOperation: 'destination-out' }, stroke],
  });
  assert.ok(!svg.includes('<b>'));
  assert.equal(svg.match(/<mask /g).length, 1);
  assert.ok(svg.indexOf('fill="black"') > svg.lastIndexOf('</g>'), 'ink drawn after erasing is not masked');
});

test('base64 matches Node, including non-Latin text', () => {
  for (const text of ['', 'a', 'ab', 'abc', 'हस्ताक्षर ✍️']) {
    assert.equal(base64(text), Buffer.from(text).toString('base64'));
  }
});

test('SignpadCanvas.h lists the same members as the Swift class', () => {
  const read = (path) => readFileSync(new URL(`../ios/${path}`, import.meta.url), 'utf8');
  const swift = read('Core/SignpadCanvas.swift');
  const header = read('View/SignpadCanvas.h');
  const names = (text, pattern) => [...text.matchAll(pattern)].map((match) => match[1]).sort();

  const protocol = swift.slice(
    swift.indexOf('protocol SignpadCanvasDelegate'),
    swift.indexOf('@objc(SignpadCanvas)')
  );
  const swiftMethods = [...names(protocol, /func (\w+)/g), ...names(swift, /@objc public func (\w+)/g)];
  // Swift adds the first label to the name: padFailed(message:) becomes padFailedWithMessage:
  const headerMethods = names(header, /^- \(void\)(\w+)/gm).map((name) =>
    name.replace(/^(pad\w+)With\w+$/, '$1')
  );
  assert.ok(swiftMethods.length > 10);
  assert.deepEqual(headerMethods.sort(), swiftMethods.sort());
  assert.deepEqual(
    names(header, /^@property.*?(\w+);$/gm),
    names(swift, /@objc public (?:weak )?var (\w+)/g)
  );
});
