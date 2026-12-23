import { Pressable, StyleSheet, Text } from 'react-native';

type Props = { title: string; selected?: boolean; onPress: () => void };

export function Button({ title, selected = false, onPress }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.button, selected && styles.selected]}
    >
      <Text style={selected && styles.selectedText}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8, backgroundColor: '#e8eaed' },
  selected: { backgroundColor: '#1a56db' },
  selectedText: { color: '#fff' },
});
