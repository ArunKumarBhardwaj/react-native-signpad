import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Pad } from './Pad';
import { parseDrawing } from './strokes';
import { base64, toSvg } from './svg';
import type { ChangeState, ExportOptions, PadHandle, SignatureViewProps, SignatureViewRef } from './types';

const NOTHING_DRAWN: ChangeState = { isEmpty: true, canUndo: false, canRedo: false, strokeCount: 0 };
const HIDES_FOOTER = /footer[^{]*\{[^}]*display\s*:\s*none/;

function toUri(source: SignatureViewProps['backgroundImage']): string {
  if (!source) return '';
  if (typeof source === 'string') return source;
  if (typeof source === 'number' && Image.resolveAssetSource)
    return Image.resolveAssetSource(source)?.uri ?? '';
  const single = Array.isArray(source) ? source[0] : source;
  return (single as { uri?: string } | undefined)?.uri ?? '';
}

export const SignatureView = forwardRef<SignatureViewRef, SignatureViewProps>(
  function SignatureView(props, ref) {
    const {
      penColor = 'black',
      backgroundColor = '',
      minWidth = 0.5,
      maxWidth = 2.5,
      dotSize,
      minDistance = 2,
      rotated = false,
      descriptionText = 'Sign above',
      clearText = 'Clear',
      confirmText = 'Confirm',
      webStyle = '',
      footerPosition = HIDES_FOOTER.test(webStyle) ? 'none' : 'bottom',
    } = props;

    const pad = useRef<PadHandle>(null);
    const latest = useRef(props);
    useEffect(() => {
      latest.current = props;
    });
    const [state, setState] = useState(NOTHING_DRAWN);
    const [box, setBox] = useState({ width: 0, height: 0 });

    const fail = useCallback((error: unknown) => {
      const wrapped = error instanceof Error ? error : new Error(String(error));
      if (latest.current.onError) latest.current.onError(wrapped);
      else console.warn(`react-native-signpad: ${wrapped.message}`);
    }, []);

    const actions = useMemo<SignatureViewRef>(() => {
      const exportWith = async (
        options: ExportOptions,
        file: boolean,
        clearAfter: boolean
      ): Promise<string | null> => {
        const p = latest.current;
        const handle = pad.current;
        if (!handle) throw new Error('The signature pad is not mounted');
        const type = options.type ?? p.imageType ?? 'image/png';

        if (type === 'image/svg+xml') {
          if (file) throw new Error('toFile supports PNG and JPEG only');
          const drawn = await handle.snapshot();
          if (!drawn.strokes.length && !drawn.image) return null;
          if (clearAfter) handle.clear();
          return `data:image/svg+xml;base64,${base64(toSvg({ ...drawn, backgroundColor: p.backgroundColor }))}`;
        }
        const result = await handle.raster({
          jpeg: type === 'image/jpeg',
          quality: options.quality ?? 0.92,
          scale: options.scale ?? 0,
          trim: options.trim ?? p.trimWhitespace ?? false,
          file,
          background: options.includeBackgroundImage ?? false,
          clearAfter,
        });
        return result || null;
      };

      return {
        readSignature: () => {
          exportWith({}, false, latest.current.autoClear ?? false).then((signature) => {
            if (signature) latest.current.onOK?.(signature);
            else latest.current.onEmpty?.();
          }, fail);
        },
        clearSignature: () => {
          pad.current?.clear();
          latest.current.onClear?.();
        },
        undo: () => {
          pad.current?.undo();
          latest.current.onUndo?.();
        },
        redo: () => {
          pad.current?.redo();
          latest.current.onRedo?.();
        },
        draw: () => {
          pad.current?.setErasing(false);
          latest.current.onDraw?.();
        },
        erase: () => {
          pad.current?.setErasing(true);
          latest.current.onErase?.();
        },
        getData: () => {
          pad.current
            ?.snapshot()
            .then(({ strokes }) => latest.current.onGetData?.(JSON.stringify(strokes)), fail);
        },
        fromData: (data, suppressClear = false) => {
          try {
            pad.current?.loadStrokes(parseDrawing(data), suppressClear);
          } catch (error) {
            fail(error);
          }
        },
        changePenColor: (color, recolorExisting = false) => {
          pad.current?.setPenColor(color, recolorExisting);
          latest.current.onChangePenColor?.();
        },
        changePenSize: (min, max) => {
          if (!(min >= 0 && max >= min))
            return fail(new Error('changePenSize needs 0 <= minWidth <= maxWidth'));
          pad.current?.setPenSize(min, max);
          latest.current.onChangePenSize?.();
        },
        setDataURL: (url) => pad.current?.setImage(url),
        reinitialize: () => {},
        toDataURL: (options = {}) => exportWith(options, false, false),
        toFile: (options = {}) => exportWith(options, true, false),
        getDrawing: async () => {
          if (!pad.current) throw new Error('The signature pad is not mounted');
          const { width, height, strokes } = await pad.current.snapshot();
          return { width, height, strokes };
        },
      };
    }, [fail]);

    useImperativeHandle(ref, () => actions, [actions]);

    const confirm = () => {
      actions.readSignature();
      // signature-canvas also sends the strokes when its Confirm button is pressed.
      if (props.onGetData) actions.getData();
    };

    const footer =
      footerPosition === 'none' ? null : props.renderFooter ? (
        props.renderFooter({
          ...state,
          clear: actions.clearSignature,
          undo: actions.undo,
          redo: actions.redo,
          confirm,
        })
      ) : (
        <View style={[styles.footer, props.footerStyle]}>
          <FooterButton title={clearText} onPress={actions.clearSignature} />
          <Text style={styles.description}>{descriptionText}</Text>
          <FooterButton title={confirmText} onPress={confirm} />
        </View>
      );

    const turned = rotated && box.width > 0;
    const content = (
      <View style={turned ? [styles.turned, turnedStyle(box)] : styles.fill}>
        {footerPosition === 'top' && footer}
        <View style={styles.fill}>
          <Pad
            ref={pad}
            style={styles.fill}
            testID={props.testID ? `${props.testID}-pad` : undefined}
            accessibilityLabel={props.accessibilityLabel ?? 'Signature pad'}
            accessibilityHint={props.accessibilityHint}
            penColor={penColor || 'black'}
            padColor={backgroundColor}
            minWidth={minWidth}
            maxWidth={maxWidth}
            dotSize={dotSize ?? 0}
            minDistance={minDistance}
            disabled={props.disabled ?? false}
            stylusOnly={props.stylusOnly ?? false}
            usePressure={props.pressureSensitive ?? true}
            resizeMode={props.resizeMode ?? 'fit'}
            image={props.dataURL ?? ''}
            backgroundImage={toUri(props.backgroundImage) || props.bgSrc || ''}
            onReady={() => props.onLoadEnd?.()}
            onBegin={() => props.onBegin?.()}
            onEnd={() => props.onEnd?.()}
            onChange={(next) => {
              setState(next);
              props.onChange?.(next);
            }}
            onError={fail}
          />
          {props.overlaySrc ? (
            <View style={styles.overlay} pointerEvents="none">
              <Image
                source={{ uri: props.overlaySrc }}
                resizeMode="contain"
                style={{ width: props.overlayWidth || '100%', height: props.overlayHeight || '100%' }}
              />
            </View>
          ) : null}
          {props.children ? (
            <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
              {props.children}
            </View>
          ) : null}
        </View>
        {footerPosition === 'bottom' && footer}
      </View>
    );

    return (
      <View
        style={[styles.container, !hasOwnSize(props.style) && styles.fill, props.style]}
        testID={props.testID}
        onLayout={
          rotated
            ? ({ nativeEvent }: LayoutChangeEvent) =>
                setBox({ width: nativeEvent.layout.width, height: nativeEvent.layout.height })
            : undefined
        }
      >
        {content}
      </View>
    );
  }
);

/** Fill the parent like signature-canvas does, but only when the app has not chosen a size. */
function hasOwnSize(style: SignatureViewProps['style']): boolean {
  const { height, aspectRatio, flex, flexGrow, flexBasis, position } = StyleSheet.flatten(style) ?? {};
  return [height, aspectRatio, flex, flexGrow, flexBasis].some((v) => v != null) || position === 'absolute';
}

function turnedStyle({ width, height }: { width: number; height: number }) {
  return { width: height, height: width, left: (width - height) / 2, top: (height - width) / 2 };
}

function FooterButton({ title, onPress }: { title: string; onPress: () => void }) {
  // signature-canvas users hide a button by giving it no text.
  if (!title.trim()) return <View />;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8} style={styles.button}>
      <Text style={styles.buttonText}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#fff',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#e8e8e8',
    overflow: 'hidden',
  },
  fill: { flex: 1 },
  turned: { position: 'absolute', transform: [{ rotate: '90deg' }] },
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 12,
  },
  description: { color: '#767676', fontSize: 12, flexShrink: 1 },
  button: { backgroundColor: '#1a6fd4', borderRadius: 4, paddingHorizontal: 20, paddingVertical: 8 },
  buttonText: { color: '#fff' },
});
