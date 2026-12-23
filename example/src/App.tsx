import { useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import SignatureView, { type SignatureViewRef } from 'react-native-signpad';

const COLORS = ['#111111', '#1a4fd6', '#c5221f'];

export default function App() {
  const pad = useRef<SignatureViewRef>(null);
  const [color, setColor] = useState(COLORS[0]!);
  const [signature, setSignature] = useState<string | null>(null);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.page}>
      <Text style={styles.title}>Sign anywhere in a scrolling page</Text>

      <View style={styles.colors}>
        {COLORS.map((c) => (
          <Pressable
            key={c}
            accessibilityRole="button"
            accessibilityLabel={`Pen colour ${c}`}
            onPress={() => setColor(c)}
            style={[styles.color, { backgroundColor: c }, c === color && styles.selected]}
          />
        ))}
      </View>

      <SignatureView
        ref={pad}
        testID="signature"
        style={styles.pad}
        penColor={color}
        trimWhitespace
        onOK={setSignature}
        onEmpty={() => setSignature(null)}
        renderFooter={({ undo, redo, clear, confirm, canUndo, canRedo, isEmpty }) => (
          <View style={styles.footer}>
            <Action title="Undo" onPress={undo} disabled={!canUndo} />
            <Action title="Redo" onPress={redo} disabled={!canRedo} />
            <Action title="Clear" onPress={clear} disabled={isEmpty} />
            <Action title="Save" onPress={confirm} disabled={isEmpty} />
          </View>
        )}
      />

      {signature && <Image source={{ uri: signature }} style={styles.result} resizeMode="contain" />}
      <View style={styles.filler} />
    </ScrollView>
  );
}

function Action({ title, onPress, disabled }: { title: string; onPress: () => void; disabled: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled} style={styles.action}>
      <Text style={disabled ? styles.off : styles.on}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: '#fff' },
  page: { padding: 20, paddingTop: 70, gap: 16 },
  title: { fontSize: 20, fontWeight: '600' },
  colors: { flexDirection: 'row', gap: 12 },
  color: { width: 32, height: 32, borderRadius: 16 },
  selected: { borderWidth: 3, borderColor: '#9aa0a6' },
  pad: { height: 260, borderRadius: 12 },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderColor: '#e8e8e8',
  },
  action: { padding: 14 },
  on: { color: '#1a4fd6', fontWeight: '600' },
  off: { color: '#9aa0a6' },
  result: { height: 120, borderWidth: 1, borderColor: '#e8e8e8' },
  filler: { height: 600 },
});
