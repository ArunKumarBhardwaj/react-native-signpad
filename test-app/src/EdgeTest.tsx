import { useEffect, useRef, useState } from 'react';
import { Image, Modal, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import SignPad, { type SignatureViewProps, type SignatureViewRef } from 'react-native-signpad';
import { Button } from './Button';
import type { Library } from './Pad';

const line = (color: string, y: number, extra = {}) => ({
  color,
  dotSize: 3,
  minWidth: 3,
  maxWidth: 3,
  compositeOperation: 'source-over' as const,
  points: Array.from({ length: 12 }, (_, i) => ({ x: 20 + i * 20, y, time: i * 16 })),
  ...extra,
});

type Check = [name: string, passed: boolean, detail?: string];

/** Runs what other libraries get wrong through the public API, on the device. */
async function runChecks(pad: SignatureViewRef, log: string[]): Promise<Check[]> {
  const out: Check[] = [];
  const check = (name: string, passed: boolean, detail = '') => out.push([name, passed, detail]);
  const settle = () => new Promise((r) => setTimeout(r, 120));
  const size = (uri: string | null) =>
    new Promise<{ width: number; height: number }>((ok, fail) =>
      uri ? Image.getSize(uri, (width, height) => ok({ width, height }), fail) : fail(new Error('no image')),
    );

  pad.clearSignature();
  await settle();
  check('empty pad exports null', (await pad.toDataURL()) === null);
  log.length = 0;
  pad.readSignature();
  await settle();
  check('empty pad calls onEmpty, not onOK', log.includes('empty') && !log.includes('ok'), log.join());

  pad.fromData([line('black', 60), line('red', 90)]);
  await settle();
  const png = (await pad.toDataURL())!;
  check('PNG data URL without line breaks', png.startsWith('data:image/png;base64,') && !/\s/.test(png));
  check('JPEG', (await pad.toDataURL({ type: 'image/jpeg' }))!.startsWith('data:image/jpeg;base64,/9j/'));
  check('SVG', (await pad.toDataURL({ type: 'image/svg+xml' }))!.startsWith('data:image/svg+xml;base64,'));
  const file = await pad.toFile();
  check('file', /^file:\/\/.*\.png$/.test(file ?? ''));
  check('file opens as an image', (await size(file)).width > 0);

  const drawing = await pad.getDrawing();
  const one = await size(await pad.toDataURL({ scale: 1 }));
  check('scale 1 = pad size', Math.abs(one.width - drawing.width) <= 1, `${one.width} vs ${drawing.width}`);
  const trimmed = await size(await pad.toDataURL({ scale: 1, trim: true }));
  check('trim crops to the ink', trimmed.width === 226 && trimmed.height === 36, `${trimmed.width}x${trimmed.height}`);

  log.length = 0;
  pad.readSignature();
  pad.readSignature();
  await settle();
  check('one onOK per readSignature', log.filter((l) => l === 'ok').length === 2, log.join());

  pad.clearSignature();
  pad.undo();
  await settle();
  check('clear can be undone', (await pad.getDrawing()).strokes.length === 2);
  pad.undo();
  await settle();
  check('undo past loading empties the pad', (await pad.getDrawing()).strokes.length === 0);
  pad.redo();
  await settle();
  check('redo', (await pad.getDrawing()).strokes.length === 2);

  pad.changePenColor('blue', true);
  await settle();
  check('recolour everything', (await pad.getDrawing()).strokes.every((s) => s.color === 'blue'));
  pad.changePenColor('black');

  pad.fromData([line('black', 60), line('black', 60, { compositeOperation: 'destination-out', minWidth: 8, maxWidth: 8, dotSize: 8 })]);
  await settle();
  check('fully erased counts as empty', (await pad.toDataURL()) === null);

  pad.setDataURL(png);
  await new Promise((r) => setTimeout(r, 500));
  check('restores a saved image', (await pad.toDataURL()) !== null);
  pad.fromData([line('black', 120)], true);
  await settle();
  pad.undo();
  await settle();
  check('undo keeps the restored image', (await pad.toDataURL()) !== null);

  log.length = 0;
  pad.setDataURL('data:image/png;base64,AAAA');
  await new Promise((r) => setTimeout(r, 400));
  check('broken image reports an error', log.some((l) => l.startsWith('error')), log.join());
  pad.fromData('not json');
  check('broken data reports an error', log.filter((l) => l.startsWith('error')).length === 2, log.join());

  const big = Array.from({ length: 300 }, (_, i) => line('black', 10 + (i % 180)));
  const start = performance.now();
  pad.fromData(big);
  await pad.toDataURL();
  check('300 strokes', true, `${Math.round(performance.now() - start)}ms`);
  pad.fromData([{ ...line('#0000ff80', 100), minWidth: 8, maxWidth: 8, dotSize: 8 }, line('black', 40), line('red', 160)]);
  await settle();
  return out;
}

export function EdgeTest(_: { library: Library }) {
  const pad = useRef<SignatureViewRef>(null);
  const log = useRef<string[]>([]);
  const [checks, setChecks] = useState<Check[]>([]);
  const [outer, setOuter] = useState({ press: 0, pan: 0 });
  const [mode, setMode] = useState<'plain' | 'disabled' | 'stylus' | 'rotated' | 'overlay' | 'small'>('plain');
  const [modal, setModal] = useState(false);
  const [state, setState] = useState('');
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderMove: () => setOuter((o) => ({ ...o, pan: o.pan + 1 })),
    }),
  ).current;

  const props: Partial<SignatureViewProps> = {
    disabled: mode === 'disabled',
    stylusOnly: mode === 'stylus',
    rotated: mode === 'rotated',
    footerPosition: mode === 'overlay' ? 'none' : 'bottom',
  };
  const failed = checks.filter(([, passed]) => !passed);

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.row}>
        <Button
          title="Run checks"
          onPress={() =>
            runChecks(pad.current!, log.current).then(setChecks, (e: Error) => setChecks([['crashed', false, e.message]]))
          }
        />
        <Button title="Modal" onPress={() => setModal(true)} />
        {(['plain', 'disabled', 'stylus', 'rotated', 'overlay', 'small'] as const).map((m) => (
          <Button key={m} title={m} selected={m === mode} onPress={() => setMode(m)} />
        ))}
      </View>
      <Text testID="checks">{checks.length ? `passed=${checks.length - failed.length} failed=${failed.length}` : 'not run'}</Text>
      <Text testID="outer">{`outer press=${outer.press} pan=${outer.pan} ${state}`}</Text>
      {/* A pressable, draggable parent, as in drawers and swipeable cards. */}
      <View {...pan.panHandlers}>
        <Pressable onPress={() => setOuter((o) => ({ ...o, press: o.press + 1 }))}>
          <View style={{ height: mode === 'small' ? 140 : 280 }} testID="pad">
            <SignPad
              ref={pad}
              {...props}
              onOK={() => log.current.push('ok')}
              onEmpty={() => log.current.push('empty')}
              onError={(e) => log.current.push(`error ${e.message}`)}
              onChange={(s) => setState(`strokes=${s.strokeCount} empty=${s.isEmpty}`)}
            >
              {mode === 'overlay' && (
                <Pressable style={styles.corner} onPress={() => pad.current?.clearSignature()}>
                  <Text testID="corner">Reset</Text>
                </Pressable>
              )}
            </SignPad>
          </View>
        </Pressable>
      </View>
      {checks.map(([name, passed, detail]) => (
        <Text key={name} style={{ color: passed ? '#137333' : '#c5221f' }}>
          {`${passed ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`}
        </Text>
      ))}
      <SignModal visible={modal} onClose={() => setModal(false)} />
    </ScrollView>
  );
}

/** Android dialogs and iOS sheets get their own touch handling. */
function SignModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (visible) setCount(0);
  }, [visible]);
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.page, { paddingTop: 60 }]}>
        <Button title="Close" onPress={onClose} />
        <Text testID="modal">{`modal strokes=${count}`}</Text>
        <View style={styles.sheetPad} testID="modalpad">
          <SignPad footerPosition="top" onChange={(s) => setCount(s.strokeCount)} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 8, paddingBottom: 400 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  sheetPad: { height: 400 },
  corner: { position: 'absolute', top: 8, right: 8, padding: 10, backgroundColor: '#e8f0fe' },
});
