import { createElement, forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import type { PadHandle, PadProps } from './types';
import { WebPad } from './WebPad';

const CANVAS_STYLE = {
  display: 'block',
  width: '100%',
  height: '100%',
  touchAction: 'none',
  userSelect: 'none',
};

/** Web version. Native platforms use Pad.native.tsx. */
export const Pad = forwardRef<PadHandle, PadProps>(function Pad(props, ref) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pad = useRef<WebPad | null>(null);
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    const created = new WebPad(canvas.current!, () => latest.current);
    pad.current = created;
    return () => {
      created.destroy();
      pad.current = null;
    };
  }, []);

  useEffect(() => {
    pad.current?.setPenColor(props.penColor, false);
  }, [props.penColor]);
  useEffect(() => {
    pad.current?.setPenSize(props.minWidth, props.maxWidth);
  }, [props.minWidth, props.maxWidth]);
  useEffect(() => {
    pad.current?.offerImage(props.image);
  }, [props.image]);
  useEffect(() => {
    pad.current?.setBackground(props.backgroundImage);
  }, [props.backgroundImage]);
  useEffect(() => {
    pad.current?.redraw();
  }, [props.padColor, props.resizeMode]);

  useImperativeHandle(ref, () => {
    const get = () => {
      if (!pad.current) throw new Error('The signature pad is not mounted');
      return pad.current;
    };
    return {
      clear: () => get().clear(),
      undo: () => get().undo(),
      redo: () => get().redo(),
      setErasing: (erasing) => get().setErasing(erasing),
      setPenColor: (color, recolor) => get().setPenColor(color, recolor),
      setPenSize: (min, max) => get().setPenSize(min, max),
      setImage: (uri) => get().setImage(uri),
      loadStrokes: (drawing, append) => get().loadStrokes(drawing, append),
      snapshot: async () => get().snapshot(),
      raster: async (options) => get().raster(options),
    };
  }, []);

  return (
    <View style={[styles.box, props.style]} testID={props.testID}>
      {createElement('canvas', {
        'ref': canvas,
        'style': {
          ...CANVAS_STYLE,
          touchAction: props.disabled ? 'auto' : props.stylusOnly ? 'pan-x pan-y' : 'none',
        },
        'role': 'img',
        'aria-label': props.accessibilityLabel,
      })}
    </View>
  );
});

const styles = StyleSheet.create({ box: { overflow: 'hidden' } });
