import { forwardRef, useImperativeHandle, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import SignatureCanvas, { type SignatureViewRef } from 'react-native-signature-canvas';
import SignPad, { type SignatureViewRef as SignPadRef } from 'react-native-signpad';
import { SignatureInk, type SignatureInkHandle } from 'react-native-signature-ink';

export type Library = 'canvas' | 'ink' | 'signpad';
export type Point = { x: number; y: number };

/** The same small API over both libraries, so every test treats them alike. */
export type PadHandle = {
  clear: () => void;
  exportPng: () => Promise<string | null>;
  strokes: () => Promise<Point[][]>;
};

type Props = {
  library: Library;
  height?: number;
  onBegin?: () => void;
  onEnd?: () => void;
  onReady?: () => void;
};

const REPLY_TIMEOUT_MS = 5000;

/** Turns signature-canvas's callback replies into promises that can time out. */
class PendingReply<T> {
  private settle: ((value: T) => void) | null = null;

  wait(ask: () => void): Promise<T> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.settle = null;
        reject(new Error('No reply after 5 s'));
      }, REPLY_TIMEOUT_MS);
      this.settle = (value) => {
        clearTimeout(timer);
        this.settle = null;
        resolve(value);
      };
      ask();
    });
  }

  reply(value: T) {
    this.settle?.(value);
  }
}

const CanvasPad = forwardRef<PadHandle, Omit<Props, 'library'>>(function CanvasPad(
  { onBegin, onEnd, onReady },
  ref,
) {
  const view = useRef<SignatureViewRef>(null);
  const image = useRef(new PendingReply<string | null>()).current;
  const data = useRef(new PendingReply<Point[][]>()).current;

  useImperativeHandle(ref, () => ({
    clear: () => view.current?.clearSignature(),
    exportPng: () => image.wait(() => view.current?.readSignature()),
    strokes: () => data.wait(() => view.current?.getData()),
  }));

  return (
    <SignatureCanvas
      ref={view}
      onBegin={onBegin}
      onEnd={onEnd}
      onLoadEnd={onReady}
      onOK={(uri) => image.reply(uri)}
      onEmpty={() => image.reply(null)}
      onGetData={(json) => {
        const parsed = JSON.parse(json);
        const groups = typeof parsed === 'string' ? JSON.parse(parsed) : parsed;
        data.reply(groups.map((g: Point[] | { points: Point[] }) => (Array.isArray(g) ? g : g.points)));
      }}
      webStyle={`.m-signature-pad{box-shadow:none;border:none;margin:0}
        .m-signature-pad--body{border:none}
        .m-signature-pad--footer{display:none}`}
    />
  );
});

const InkPad = forwardRef<PadHandle, Omit<Props, 'library'>>(function InkPad(
  { onBegin, onEnd, onReady },
  ref,
) {
  const view = useRef<SignatureInkHandle>(null);

  useImperativeHandle(ref, () => ({
    clear: () => view.current?.clear(),
    exportPng: async () => {
      const handle = view.current;
      if (!handle || (await handle.isEmpty())) return null;
      return `data:image/png;base64,${await handle.toBase64({ format: 'png' })}`;
    },
    strokes: async () => (await view.current?.getStrokeData()) ?? [],
  }));

  return (
    <View style={styles.fill} onLayout={onReady}>
      <SignatureInk ref={view} style={styles.fill} backgroundColor="#ffffff" onBegin={onBegin} onEnd={onEnd} />
    </View>
  );
});

const SignpadPad = forwardRef<PadHandle, Omit<Props, 'library'>>(function SignpadPad(
  { onBegin, onEnd, onReady },
  ref,
) {
  const view = useRef<SignPadRef>(null);

  useImperativeHandle(ref, () => ({
    clear: () => view.current?.clearSignature(),
    exportPng: async () => (await view.current?.toDataURL()) ?? null,
    strokes: async () => (await view.current?.getDrawing())?.strokes.map((s) => s.points) ?? [],
  }));

  return <SignPad ref={view} footerPosition="none" onBegin={onBegin} onEnd={onEnd} onLoadEnd={onReady} />;
});

const PADS = { canvas: CanvasPad, ink: InkPad, signpad: SignpadPad };

export const Pad = forwardRef<PadHandle, Props>(function Pad({ library, height = 240, ...rest }, ref) {
  const LibraryPad = PADS[library];
  return (
    <View style={[styles.frame, { height }]} testID="pad">
      <LibraryPad ref={ref} {...rest} />
    </View>
  );
});

const styles = StyleSheet.create({
  fill: { flex: 1 },
  frame: { borderWidth: 1, borderColor: '#9aa0a6', borderRadius: 8, overflow: 'hidden', backgroundColor: '#fff' },
});
