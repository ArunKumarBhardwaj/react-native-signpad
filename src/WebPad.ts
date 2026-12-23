import {
  CurveBuilder,
  curvesOf,
  dabsAlong,
  distance,
  fitInside,
  IDENTITY,
  mapStroke,
  type Curve,
  type Dab,
  type Fit,
  type Size,
  type StrokeGroup,
  type StrokePoint,
} from './engine';
import type { Drawing } from './strokes';
import type { PadProps, RasterOptions, StrokeSnapshot } from './types';

type Image = { element: HTMLImageElement; uri: string };
type State = { strokes: readonly StrokeGroup[]; image: Image | null; base: Size | null };
type Live = { id: number; stroke: StrokeGroup; builder: CurveBuilder; curves: Curve[]; last: StrokePoint };

const EMPTY: State = { strokes: [], image: null, base: null };

/** The canvas version of the pad. SignpadView.kt and SignpadCanvas.swift follow the same model. */
export class WebPad {
  private state = EMPTY;
  private past: State[] = [];
  private future: State[] = [];
  private background: Image | null = null;
  private live: Live | null = null;
  private erasing = false;
  private penColor: string;
  private min: number;
  private max: number;
  private ready = false;
  private imageRequest = 0;
  private backgroundRequest = 0;
  private readonly ink = document.createElement('canvas');
  private readonly observer: ResizeObserver;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly props: () => PadProps
  ) {
    const p = props();
    this.penColor = p.penColor;
    this.min = p.minWidth;
    this.max = p.maxWidth;
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onUp);
    this.observer = new ResizeObserver(() => this.resized());
    this.observer.observe(canvas);
  }

  destroy() {
    this.observer.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.canvas.removeEventListener('pointercancel', this.onUp);
    this.imageRequest = this.backgroundRequest = -1;
  }

  // Commands

  clear() {
    this.finishStroke();
    this.imageRequest++;
    if (this.state.strokes.length || this.state.image) this.push(EMPTY);
    this.refresh();
  }

  undo() {
    this.finishStroke();
    const previous = this.past.pop();
    if (!previous) return;
    this.future.push(this.state);
    this.state = previous;
    this.refresh();
  }

  redo() {
    this.finishStroke();
    const next = this.future.pop();
    if (!next) return;
    this.past.push(this.state);
    this.state = next;
    this.refresh();
  }

  setErasing(erasing: boolean) {
    this.erasing = erasing;
  }

  setPenColor(color: string, recolor: boolean) {
    this.penColor = color;
    if (!recolor || !this.state.strokes.length) return;
    this.push({ ...this.state, strokes: this.state.strokes.map((s) => ({ ...s, color })) });
    this.refresh();
  }

  setPenSize(min: number, max: number) {
    this.min = min;
    this.max = max;
  }

  /** The `dataURL` prop: never replaces something the user has drawn. */
  offerImage(uri: string) {
    if (uri && !this.state.strokes.length && !this.live) this.loadImage(uri);
  }

  setImage(uri: string) {
    this.finishStroke();
    this.reset(EMPTY);
    this.refresh();
    this.loadImage(uri);
  }

  setBackground(uri: string) {
    const request = ++this.backgroundRequest;
    this.background = null;
    if (!uri) return this.redraw();
    this.fetchImage(uri).then(
      (image) => {
        if (request !== this.backgroundRequest) return;
        this.background = image;
        this.redraw();
      },
      (error) => request === this.backgroundRequest && this.props().onError(error)
    );
  }

  loadStrokes({ strokes, size }: Drawing, append: boolean) {
    this.finishStroke();
    if (append) {
      this.captureBase();
      const toBase = invert(this.fit());
      this.push({
        ...this.state,
        strokes: [...this.state.strokes, ...strokes.map((s) => mapStroke(s, toBase))],
      });
    } else {
      this.imageRequest++;
      this.push({ strokes, image: null, base: size ?? null });
      this.captureBase();
    }
    this.refresh();
  }

  snapshot(): StrokeSnapshot {
    const fit = this.fit();
    return {
      ...this.size(),
      image: this.state.image?.uri ?? '',
      strokes: this.allStrokes().map((s) => mapStroke(s, fit)),
    };
  }

  raster(options: RasterOptions): string {
    if (options.file) throw new Error('toFile is not available on web');
    this.finishStroke();
    const { width, height } = this.size();
    if (!width || !height) throw new Error('The signature pad has no size yet');
    if (this.isEmpty()) return '';

    const scale = Math.min(options.scale || window.devicePixelRatio || 1, 4096 / Math.max(width, height));
    const ink = document.createElement('canvas');
    this.paintInk(ink, scale);
    const box = inkBounds(ink);
    if (!box) return '';

    const crop = options.trim ? box : { x: 0, y: 0, width: ink.width, height: ink.height };
    const out = document.createElement('canvas');
    out.width = crop.width;
    out.height = crop.height;
    const context = out.getContext('2d')!;
    // JPEG has no transparency: without this, empty areas come out black.
    if (options.jpeg) fill(context, '#fff');
    fill(context, this.props().padColor);
    context.translate(-crop.x, -crop.y);
    if (options.background && this.background) this.paintImage(context, this.background, scale);
    context.drawImage(ink, 0, 0);
    if (options.clearAfter) this.clear();
    return out.toDataURL(options.jpeg ? 'image/jpeg' : 'image/png', options.quality);
  }

  redraw() {
    this.paintInk(this.ink, this.density());
    this.show();
  }

  // Pointer input

  private readonly onDown = (event: PointerEvent) => {
    const { disabled, stylusOnly, onBegin } = this.props();
    if (disabled || this.live || event.button !== 0 || (stylusOnly && event.pointerType !== 'pen')) return;
    event.preventDefault();
    this.canvas.setPointerCapture(event.pointerId);
    this.captureBase();
    const s = this.fit().scale;
    const dot = this.props().dotSize || (this.min + this.max) / 2;
    const first = this.pointFrom(event);
    const stroke: StrokeGroup = {
      color: this.penColor,
      dotSize: dot / s,
      minWidth: this.min / s,
      maxWidth: this.max / s,
      compositeOperation: this.erasing ? 'destination-out' : 'source-over',
      points: [first],
    };
    const builder = new CurveBuilder(stroke.minWidth, stroke.maxWidth, stroke.dotSize);
    builder.add(first);
    this.live = { id: event.pointerId, stroke, builder, curves: [], last: first };
    this.show();
    onBegin();
  };

  private readonly onMove = (event: PointerEvent) => {
    if (event.pointerId !== this.live?.id) return;
    const batch = event.getCoalescedEvents?.() ?? [];
    for (const e of batch.length ? batch : [event]) this.extend(this.pointFrom(e));
    this.show();
  };

  private readonly onUp = (event: PointerEvent) => {
    if (event.pointerId !== this.live?.id) return;
    if (event.type === 'pointerup') this.live.last = this.pointFrom(event);
    this.finishStroke();
  };

  private pointFrom(event: PointerEvent): StrokePoint {
    const rect = this.canvas.getBoundingClientRect();
    // offsetWidth ignores CSS transforms, the rectangle does not.
    const zoomX = rect.width / (this.canvas.offsetWidth || 1) || 1;
    const zoomY = rect.height / (this.canvas.offsetHeight || 1) || 1;
    const fit = this.fit();
    const point: StrokePoint = {
      x: ((event.clientX - rect.left) / zoomX - fit.dx) / fit.scale,
      y: ((event.clientY - rect.top) / zoomY - fit.dy) / fit.scale,
      time: event.timeStamp,
    };
    if (event.pointerType === 'pen' && this.props().usePressure && event.pressure > 0)
      point.pressure = event.pressure;
    return point;
  }

  private extend(point: StrokePoint) {
    const live = this.live!;
    live.last = point;
    const previous = live.stroke.points[live.stroke.points.length - 1]!;
    if (distance(previous, point) <= this.props().minDistance / this.fit().scale) return;
    live.stroke.points.push(point);
    const curve = live.builder.add(point);
    if (curve) live.curves.push(curve);
  }

  private finishStroke() {
    const live = this.live;
    if (!live) return;
    const { points } = live.stroke;
    const gap = distance(points[points.length - 1]!, live.last);
    // Keep the exact end of a line, but let a slightly shaky tap stay a dot.
    if (gap > (points.length === 1 ? 1 : 0)) points.push(live.last);
    this.live = null;
    this.push({ ...this.state, strokes: [...this.state.strokes, live.stroke] });
    this.refresh();
    this.props().onEnd();
  }

  // State

  private push(next: State) {
    this.past.push(this.state);
    this.future = [];
    this.state = next;
  }

  private reset(next: State) {
    this.past = [];
    this.future = [];
    this.state = next;
  }

  private refresh() {
    this.redraw();
    this.props().onChange({
      isEmpty: this.isEmpty(),
      canUndo: this.past.length > 0,
      canRedo: this.future.length > 0,
      strokeCount: this.state.strokes.length,
    });
  }

  private isEmpty() {
    return !this.state.image && this.state.strokes.every((s) => s.compositeOperation === 'destination-out');
  }

  private allStrokes(): readonly StrokeGroup[] {
    return this.live ? [...this.state.strokes, this.live.stroke] : this.state.strokes;
  }

  private loadImage(uri: string) {
    const request = ++this.imageRequest;
    if (!uri) return;
    this.fetchImage(uri).then(
      (image) => {
        if (request !== this.imageRequest) return;
        this.state = { ...this.state, image };
        this.captureBase();
        this.refresh();
      },
      (error) => request === this.imageRequest && this.props().onError(error)
    );
  }

  private fetchImage(uri: string) {
    return new Promise<Image>((resolve, reject) => {
      const element = new window.Image();
      element.crossOrigin = 'anonymous';
      element.onload = () => resolve({ element, uri });
      element.onerror = () => reject(new Error(`Could not load the image ${uri.slice(0, 60)}`));
      element.src = uri;
    });
  }

  // Size

  private size(): Size {
    return { width: this.canvas.clientWidth, height: this.canvas.clientHeight };
  }

  private density() {
    return Math.max(window.devicePixelRatio || 1, 1);
  }

  private captureBase() {
    const size = this.size();
    if (!this.state.base && size.width && size.height) this.state = { ...this.state, base: size };
  }

  private fit(): Fit {
    const { base } = this.state;
    return base && this.props().resizeMode !== 'keep' ? fitInside(base, this.size()) : IDENTITY;
  }

  private resized() {
    const { width, height } = this.size();
    if (!width || !height) return;
    if (this.state.strokes.length || this.state.image) this.captureBase();
    this.redraw();
    if (!this.ready) {
      this.ready = true;
      this.props().onReady();
    }
  }

  // Painting

  private show() {
    // Before the first layout there is nothing to draw on, and drawing an empty canvas throws.
    if (!this.ink.width || !this.ink.height) return;
    const context = prepare(this.canvas, this.size(), this.density());
    fill(context, this.props().padColor);
    if (this.background) this.paintImage(context, this.background, this.density());
    if (!this.live) {
      context.drawImage(this.ink, 0, 0);
      return;
    }

    const ink = document.createElement('canvas');
    ink.width = this.ink.width;
    ink.height = this.ink.height;
    const inkContext = ink.getContext('2d')!;
    inkContext.drawImage(this.ink, 0, 0);
    const { stroke, curves, last } = this.live;
    const tip = stroke.points[stroke.points.length - 1]!;
    paintStroke(
      inkContext,
      stroke,
      curves,
      this.fit(),
      this.density(),
      distance(tip, last) > 1 ? last : null
    );
    context.drawImage(ink, 0, 0);
  }

  private paintInk(target: HTMLCanvasElement, density: number) {
    const context = prepare(target, this.size(), density);
    if (this.state.image) this.paintImage(context, this.state.image, density);
    const fit = this.fit();
    for (const stroke of this.state.strokes)
      paintStroke(context, stroke, curvesOf(stroke), fit, density, null);
  }

  private paintImage(context: CanvasRenderingContext2D, { element }: Image, density: number) {
    const outer = this.fit();
    const { base } = this.state;
    const box = base && this.props().resizeMode !== 'keep' ? base : this.size();
    const natural = { width: element.naturalWidth || box.width, height: element.naturalHeight || box.height };
    const inner = fitInside(natural, box);
    context.save();
    context.scale(density, density);
    context.translate(outer.dx, outer.dy);
    context.scale(outer.scale, outer.scale);
    context.drawImage(element, inner.dx, inner.dy, natural.width * inner.scale, natural.height * inner.scale);
    context.restore();
  }
}

function invert(fit: Fit): Fit {
  return { scale: 1 / fit.scale, dx: -fit.dx / fit.scale, dy: -fit.dy / fit.scale };
}

function prepare(canvas: HTMLCanvasElement, size: Size, density: number) {
  canvas.width = Math.round(size.width * density);
  canvas.height = Math.round(size.height * density);
  return canvas.getContext('2d')!;
}

function fill(context: CanvasRenderingContext2D, color: string) {
  if (!color) return;
  context.fillStyle = color;
  context.fillRect(0, 0, context.canvas.width, context.canvas.height);
}

/** Drawn as one solid shape, then blended once, so see-through ink has no dark joints. */
function paintStroke(
  target: CanvasRenderingContext2D,
  stroke: StrokeGroup,
  curves: Curve[],
  fit: Fit,
  density: number,
  tip: StrokePoint | null
) {
  const { width, height } = target.canvas;
  if (!width || !height) return;
  const path = new Path2D();
  const first = stroke.points[0]!;
  if (stroke.points.length === 1 && !tip) addCircle(path, { x: first.x, y: first.y, radius: stroke.dotSize });
  for (const curve of curves) {
    let previous: Dab | null = null;
    for (const dab of dabsAlong(curve)) {
      addCircle(path, dab);
      if (previous) addBand(path, previous, dab);
      previous = dab;
    }
  }

  target.save();
  target.scale(density, density);
  target.translate(fit.dx, fit.dy);
  target.scale(fit.scale, fit.scale);
  target.globalCompositeOperation = stroke.compositeOperation;
  target.fillStyle = target.strokeStyle =
    stroke.compositeOperation === 'destination-out' ? '#000' : stroke.color;
  target.fill(path);
  if (tip) {
    const from = curves[curves.length - 1];
    target.lineCap = 'round';
    target.lineWidth = 2 * (from?.endRadius ?? stroke.minWidth);
    target.beginPath();
    target.moveTo(from?.x3 ?? first.x, from?.y3 ?? first.y);
    target.lineTo(tip.x, tip.y);
    target.stroke();
  }
  target.restore();
}

function addCircle(path: Path2D, { x, y, radius }: Dab) {
  path.moveTo(x + radius, y);
  path.arc(x, y, radius, 0, Math.PI * 2);
}

/** Joins two circles. Wound the same way as `arc`, or the overlaps would cancel out. */
function addBand(path: Path2D, a: Dab, b: Dab) {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length === 0) return;
  const nx = -(b.y - a.y) / length;
  const ny = (b.x - a.x) / length;
  path.moveTo(a.x - nx * a.radius, a.y - ny * a.radius);
  path.lineTo(b.x - nx * b.radius, b.y - ny * b.radius);
  path.lineTo(b.x + nx * b.radius, b.y + ny * b.radius);
  path.lineTo(a.x + nx * a.radius, a.y + ny * a.radius);
  path.closePath();
}

function inkBounds(canvas: HTMLCanvasElement) {
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height);
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!data[(y * width + x) * 4 + 3]) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
  }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}
