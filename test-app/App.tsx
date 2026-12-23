import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Button } from './src/Button';
import type { Library } from './src/Pad';
import { EdgeTest } from './src/EdgeTest';
import { GesturesTest } from './src/GesturesTest';
import { DrawTest, KeyboardTest, MemoryTest, ScrollTest } from './src/tests';

const LIBRARIES: Library[] = ['signpad', 'canvas', 'ink'];
const TITLES = { signpad: 'signpad', canvas: 'signature-canvas', ink: 'signature-ink' };
const TESTS = { Draw: DrawTest, Scroll: ScrollTest, Keyboard: KeyboardTest, Memory: MemoryTest, Edge: EdgeTest, Gestures: GesturesTest };
type TestName = keyof typeof TESTS;

export default function App() {
  const [library, setLibrary] = useState<Library>('signpad');
  const [test, setTest] = useState<TestName>('Draw');
  const Test = TESTS[test];

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.screen}>
        <View style={styles.row}>
          {LIBRARIES.map((name) => (
            <Button key={name} title={TITLES[name]} selected={name === library} onPress={() => setLibrary(name)} />
          ))}
        </View>
        <View style={styles.row}>
          {(Object.keys(TESTS) as TestName[]).map((name) => (
            <Button key={name} title={name} selected={name === test} onPress={() => setTest(name)} />
          ))}
        </View>
        <Test key={`${library}-${test}`} library={library} />
        <StatusBar style="dark" />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
});
