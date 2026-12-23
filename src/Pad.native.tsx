import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, type ComponentRef } from 'react';
import { BLACK, toArgb, TRANSPARENT } from './color';
import NativePad, { Commands } from './SignpadViewNativeComponent';
import type { PadHandle, PadProps, StrokeSnapshot } from './types';

type Pending = { resolve: (value: string) => void; reject: (error: Error) => void };
type NativeRef = ComponentRef<typeof NativePad>;

export const Pad = forwardRef<PadHandle, PadProps>(function Pad(props, ref) {
  const native = useRef<NativeRef>(null);
  const pending = useRef(new Map<number, Pending>()).current;
  const nextId = useRef(1);

  useEffect(
    () => () => {
      pending.forEach(({ reject }) => reject(new Error('The signature pad was unmounted')));
      pending.clear();
    },
    [pending]
  );

  useImperativeHandle(ref, () => {
    const send = (command: (view: NativeRef) => void) => {
      if (native.current) command(native.current);
      else console.warn('react-native-signpad: the pad is not mounted');
    };
    const request = (command: (view: NativeRef, id: number) => void) =>
      new Promise<string>((resolve, reject) => {
        const view = native.current;
        if (!view) return reject(new Error('The signature pad is not mounted'));
        const id = nextId.current++;
        pending.set(id, { resolve, reject });
        command(view, id);
      });

    return {
      clear: () => send((v) => Commands.clear(v)),
      undo: () => send((v) => Commands.undo(v)),
      redo: () => send((v) => Commands.redo(v)),
      setErasing: (erasing) => send((v) => Commands.setErasing(v, erasing)),
      setPenColor: (color, recolor) =>
        send((v) => Commands.setPenColor(v, color, toArgb(color, BLACK), recolor)),
      setPenSize: (min, max) => send((v) => Commands.setPenSize(v, min, max)),
      setImage: (uri) => send((v) => Commands.setImage(v, uri)),
      loadStrokes: ({ strokes, size }, append) => {
        const json = JSON.stringify({
          ...size,
          strokes: strokes.map((s) => ({ ...s, argb: toArgb(s.color, BLACK) })),
        });
        send((v) => Commands.loadStrokes(v, json, append));
      },
      snapshot: async () =>
        JSON.parse(await request((v, id) => Commands.requestStrokes(v, id))) as StrokeSnapshot,
      raster: (options) => request((v, id) => Commands.exportImage(v, id, JSON.stringify(options))),
    };
  }, [pending]);

  const penArgb = useMemo(() => toArgb(props.penColor, BLACK), [props.penColor]);
  const padArgb = useMemo(() => toArgb(props.padColor, TRANSPARENT), [props.padColor]);

  return (
    <NativePad
      ref={native}
      style={props.style}
      testID={props.testID}
      accessible
      accessibilityLabel={props.accessibilityLabel}
      accessibilityHint={props.accessibilityHint}
      penColor={props.penColor}
      penArgb={penArgb}
      padArgb={padArgb}
      penMinWidth={props.minWidth}
      penMaxWidth={props.maxWidth}
      penDotSize={props.dotSize}
      penMinDistance={props.minDistance}
      locked={props.disabled}
      stylusOnly={props.stylusOnly}
      usePressure={props.usePressure}
      keepSizeOnResize={props.resizeMode === 'keep'}
      imageUri={props.image}
      backgroundUri={props.backgroundImage}
      onPadReady={() => props.onReady()}
      onPadBegin={() => props.onBegin()}
      onPadEnd={() => props.onEnd()}
      onPadChange={({ nativeEvent: { isEmpty, canUndo, canRedo, strokeCount } }) =>
        props.onChange({ isEmpty, canUndo, canRedo, strokeCount })
      }
      onPadError={({ nativeEvent }) => props.onError(new Error(nativeEvent.message))}
      onPadResult={({ nativeEvent: { requestId, value, error } }) => {
        const waiting = pending.get(requestId);
        pending.delete(requestId);
        if (error) waiting?.reject(new Error(error));
        else waiting?.resolve(value);
      }}
    />
  );
});
