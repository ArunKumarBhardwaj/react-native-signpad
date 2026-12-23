import type { ReactNode } from 'react';
import type { ImageSourcePropType, StyleProp, ViewStyle } from 'react-native';
import type { StrokeGroup } from './engine';
import type { Drawing } from './strokes';

export type ImageType = 'image/png' | 'image/jpeg' | 'image/svg+xml';

export type ChangeState = { isEmpty: boolean; canUndo: boolean; canRedo: boolean; strokeCount: number };

export type ExportOptions = {
  type?: ImageType;
  /** Crop to the ink. */
  trim?: boolean;
  /** JPEG quality, 0 to 1. */
  quality?: number;
  /** Output pixels per point. Defaults to the screen's own density. */
  scale?: number;
  /** Include `backgroundImage` in the result. */
  includeBackgroundImage?: boolean;
};

/** What the pad draws with, once JS has resolved defaults. Native and web both take this. */
export type PadProps = {
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  penColor: string;
  padColor: string;
  minWidth: number;
  maxWidth: number;
  /** 0 means "between minWidth and maxWidth". */
  dotSize: number;
  minDistance: number;
  disabled: boolean;
  stylusOnly: boolean;
  usePressure: boolean;
  resizeMode: 'fit' | 'keep';
  image: string;
  backgroundImage: string;
  onReady: () => void;
  onBegin: () => void;
  onEnd: () => void;
  onChange: (state: ChangeState) => void;
  onError: (error: Error) => void;
};

export type RasterOptions = {
  jpeg: boolean;
  quality: number;
  /** 0 means the screen's density. */
  scale: number;
  trim: boolean;
  file: boolean;
  background: boolean;
  clearAfter: boolean;
};

/** Strokes and the size of the pad they were drawn on, so they fit when shown on another one. */
export type SavedDrawing = { width: number; height: number; strokes: StrokeGroup[] };

export type StrokeSnapshot = SavedDrawing & { image: string };

export type PadHandle = {
  clear: () => void;
  undo: () => void;
  redo: () => void;
  setErasing: (erasing: boolean) => void;
  setPenColor: (color: string, recolor: boolean) => void;
  setPenSize: (min: number, max: number) => void;
  setImage: (uri: string) => void;
  loadStrokes: (drawing: Drawing, append: boolean) => void;
  snapshot: () => Promise<StrokeSnapshot>;
  /** An empty string when there is nothing on the pad. */
  raster: (options: RasterOptions) => Promise<string>;
};

export type FooterActions = {
  clear: () => void;
  undo: () => void;
  redo: () => void;
  confirm: () => void;
} & ChangeState;

export type SignatureViewProps = {
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;

  // Pen
  penColor?: string;
  /** Thinnest line radius. */
  minWidth?: number;
  /** Thickest line radius. */
  maxWidth?: number;
  dotSize?: number | null;
  /** Points closer together than this are merged. */
  minDistance?: number;
  /** Let a stylus that reports pressure control the line width. Default true. */
  pressureSensitive?: boolean;

  // Input
  /** Shows the signature but ignores touches, so the page scrolls normally. */
  disabled?: boolean;
  /** Only a stylus draws; fingers scroll the page. */
  stylusOnly?: boolean;

  // Content
  /** Painted behind the ink and included in exports. Transparent by default. */
  backgroundColor?: string;
  /** A saved signature to show: data URL, file or remote URI. Cleared by Clear. */
  dataURL?: string;
  /** Something to sign on top of. Not affected by Clear, Undo or erasing. */
  backgroundImage?: string | ImageSourcePropType;
  /** When the pad changes size, shrink or grow the signature to fit, or keep it as is. */
  resizeMode?: 'fit' | 'keep';
  rotated?: boolean;

  // Export
  imageType?: ImageType;
  trimWhitespace?: boolean;
  autoClear?: boolean;

  // Buttons and placement
  descriptionText?: string;
  clearText?: string;
  confirmText?: string;
  /** Where the built-in buttons go. 'none' removes them. Default 'bottom'. */
  footerPosition?: 'top' | 'bottom' | 'none';
  footerStyle?: StyleProp<ViewStyle>;
  /** Replaces the built-in buttons. */
  renderFooter?: (actions: FooterActions) => ReactNode;
  /** Drawn over the pad. Touches that miss your own views still sign. */
  children?: ReactNode;

  // Events
  onBegin?: () => void;
  onEnd?: () => void;
  onChange?: (state: ChangeState) => void;
  onOK?: (signature: string) => void;
  onEmpty?: () => void;
  onClear?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onDraw?: () => void;
  onErase?: () => void;
  onGetData?: (data: string) => void;
  onChangePenColor?: () => void;
  onChangePenSize?: () => void;
  onLoadEnd?: () => void;
  onError?: (error: Error) => void;

  // react-native-signature-canvas compatibility
  bgSrc?: string;
  bgWidth?: number;
  bgHeight?: number;
  overlaySrc?: string;
  overlayWidth?: number;
  overlayHeight?: number;
  /** @deprecated There is no web page to style. Only hiding the footer is understood. */
  webStyle?: string;
  /** @deprecated Has no effect. */
  webviewContainerStyle?: unknown;
  /** @deprecated Has no effect. */
  webviewProps?: unknown;
  /** @deprecated Has no effect. */
  customHtml?: unknown;
  /** @deprecated Has no effect. */
  androidHardwareAccelerationDisabled?: boolean;
  /** @deprecated Has no effect. */
  androidLayerType?: string;
  /** @deprecated Has no effect. */
  nestedScrollEnabled?: boolean;
  /** @deprecated Has no effect. */
  showsVerticalScrollIndicator?: boolean;
  /** @deprecated Has no effect. */
  scrollable?: boolean;
  /** @deprecated Has no effect: there is nothing to load. */
  loadingOverlayProps?: unknown;
};

export type SignatureViewRef = {
  readSignature: () => void;
  clearSignature: () => void;
  undo: () => void;
  redo: () => void;
  draw: () => void;
  erase: () => void;
  getData: () => void;
  /** Takes strokes from `getData`, or a drawing from `getDrawing`, which is also scaled to fit this pad. */
  fromData: (data: StrokeGroup[] | SavedDrawing | string, suppressClear?: boolean) => void;
  /** Pass `true` to also recolour what is already drawn. */
  changePenColor: (color: string, recolorExisting?: boolean) => void;
  changePenSize: (minWidth: number, maxWidth: number) => void;
  setDataURL: (url: string) => void;
  /** Kept for compatibility. A native pad never needs reloading. */
  reinitialize: () => void;

  /** A data URL, or null when the pad is empty. */
  toDataURL: (options?: ExportOptions) => Promise<string | null>;
  /** A file URI in the cache folder, or null when the pad is empty. Not available for SVG or on web. */
  toFile: (options?: ExportOptions) => Promise<string | null>;
  /** The strokes, for saving and showing again later with `fromData`. */
  getDrawing: () => Promise<SavedDrawing>;
};
