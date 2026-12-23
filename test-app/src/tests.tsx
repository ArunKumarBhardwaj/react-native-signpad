import { useEffect, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from './Button';
import { Pad, type Library, type PadHandle, type Point } from './Pad';

type TestProps = { library: Library };

function describe(strokes: Point[][]) {
  const points = strokes.flat();
  if (points.length === 0) return 'strokes=0 points=0 width=0';
  const xs = points.map((p) => p.x);
  const width = Math.round(Math.max(...xs) - Math.min(...xs));
  const dots = strokes.filter((s) => s.length < 2).length;
  return `strokes=${strokes.length} points=${points.length} width=${width} dots=${dots}`;
}

/** Issues #112, #333: fast strokes. Rotate the phone here for #360, #368. */
export function DrawTest({ library }: TestProps) {
  const pad = useRef<PadHandle>(null);
  const [events, setEvents] = useState({ begin: 0, end: 0 });
  const [result, setResult] = useState('Draw, then tap Measure');
  const [preview, setPreview] = useState<string | null>(null);

  const run = async (work: () => Promise<string>) => {
    try {
      setResult(await work());
    } catch (error) {
      setResult(`FAILED: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Pad
        ref={pad}
        library={library}
        onBegin={() => setEvents((e) => ({ ...e, begin: e.begin + 1 }))}
        onEnd={() => setEvents((e) => ({ ...e, end: e.end + 1 }))}
      />
      <View style={styles.row}>
        <Button title="Measure" onPress={() => run(async () => describe((await pad.current?.strokes()) ?? []))} />
        <Button
          title="Export"
          onPress={() =>
            run(async () => {
              const start = performance.now();
              const uri = (await pad.current?.exportPng()) ?? null;
              setPreview(uri);
              const ms = Math.round(performance.now() - start);
              return uri ? `export=${Math.round(uri.length / 1024)}KB in ${ms}ms` : 'export=empty';
            })
          }
        />
        <Button
          title="Clear"
          onPress={() => {
            pad.current?.clear();
            setEvents({ begin: 0, end: 0 });
            setPreview(null);
            setResult('Cleared');
          }}
        />
      </View>
      <Text testID="result">{result}</Text>
      <Text testID="events">{`begin=${events.begin} end=${events.end}`}</Text>
      {preview && <Image source={{ uri: preview }} style={styles.preview} resizeMode="contain" />}
    </ScrollView>
  );
}

/** Issues #296, #258, #112: several pads inside a page that scrolls. */
export function ScrollTest({ library }: TestProps) {
  const first = useRef<PadHandle>(null);
  const [offset, setOffset] = useState(0);
  const [result, setResult] = useState('not measured');
  // The workaround signature-canvas documents: lock the page while signing.
  const [lockWhileSigning, setLockWhileSigning] = useState(false);
  const [signing, setSigning] = useState(false);

  return (
    <View style={styles.fill}>
      <View style={[styles.row, styles.bar]}>
        <Button title="Lock page" selected={lockWhileSigning} onPress={() => setLockWhileSigning((v) => !v)} />
        <Button
          title="Measure first"
          onPress={() =>
            first.current
              ?.strokes()
              .then((s) => setResult(describe(s)))
              .catch((e: Error) => setResult(`FAILED: ${e.message}`))
          }
        />
      </View>
      <Text testID="offset" style={styles.bar}>{`scrolled=${offset}`}</Text>
      <Text testID="first" style={styles.bar}>{result}</Text>
      <ScrollView
        contentContainerStyle={styles.page}
        scrollEnabled={!(lockWhileSigning && signing)}
        onScroll={(e) => setOffset(Math.round(e.nativeEvent.contentOffset.y))}
        scrollEventThrottle={16}
      >
        {Array.from({ length: 8 }, (_, i) => (
          <View key={i} style={styles.block}>
            <Text>{`Signature ${i + 1} (drag here to scroll)`}</Text>
            <Pad
              ref={i === 0 ? first : undefined}
              library={library}
              height={200}
              onBegin={() => setSigning(true)}
              onEnd={() => setSigning(false)}
            />
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

/** Issues #313, #346: opening the keyboard next to a pad. */
export function KeyboardTest({ library }: TestProps) {
  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <TextInput testID="name" placeholder="Full name" style={styles.input} />
      <Pad library={library} />
    </ScrollView>
  );
}

const CYCLES = 20;

/** Issue #201: does closing a pad give its memory back? */
export function MemoryTest({ library }: TestProps) {
  const [cycle, setCycle] = useState<number | null>(null);
  const [shown, setShown] = useState(false);
  const startedAt = useRef(0);
  const [readyTimes, setReadyTimes] = useState<number[]>([]);

  useEffect(() => {
    if (cycle === null) return;
    startedAt.current = performance.now();
    setShown(true);
    const hide = setTimeout(() => setShown(false), 900);
    const next = setTimeout(() => setCycle(cycle + 1 < CYCLES ? cycle + 1 : null), 1100);
    return () => {
      clearTimeout(hide);
      clearTimeout(next);
    };
  }, [cycle]);

  const average = readyTimes.length
    ? Math.round(readyTimes.reduce((a, b) => a + b, 0) / readyTimes.length)
    : 0;

  return (
    <View style={styles.page}>
      <Button
        title={`Open and close ${CYCLES} times`}
        onPress={() => {
          setReadyTimes([]);
          setCycle(0);
        }}
      />
      <Text testID="memory">
        {cycle === null ? `idle opened=${readyTimes.length} ready=${average}ms` : `running ${cycle + 1}/${CYCLES}`}
      </Text>
      {shown && (
        <Pad library={library} onReady={() => setReadyTimes((t) => [...t, performance.now() - startedAt.current])} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { padding: 16, gap: 12 },
  bar: { paddingHorizontal: 16, paddingBottom: 4 },
  block: { gap: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { borderWidth: 1, borderColor: '#9aa0a6', borderRadius: 8, padding: 12 },
  preview: { height: 160, borderWidth: 1, borderColor: '#dadce0' },
});
