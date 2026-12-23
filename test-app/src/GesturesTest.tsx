import BottomSheet, { BottomSheetScrollView, BottomSheetView } from '@gorhom/bottom-sheet';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator, type NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Drawer } from 'react-native-drawer-layout';
import { Gesture, GestureDetector, GestureHandlerRootView, ScrollView } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-worklets';
import { Button } from './Button';
import { Pad, type Library } from './Pad';

type Report = (event: string) => void;
type ParentProps = { library: Library; report: Report };

function SignHere({ library, report }: ParentProps) {
  return <Pad library={library} height={240} onEnd={() => report('stroke')} />;
}

function SheetParent({ library, report }: ParentProps) {
  return (
    <BottomSheet
      index={1}
      snapPoints={['25%', '75%']}
      enableDynamicSizing={false}
      enablePanDownToClose
      onChange={(index) => report(`sheet${index}`)}
    >
      <BottomSheetView style={styles.box}>
        <Text style={styles.handle}>drag here</Text>
        <SignHere library={library} report={report} />
      </BottomSheetView>
    </BottomSheet>
  );
}

function SheetScrollParent({ library, report }: ParentProps) {
  return (
    <BottomSheet
      index={1}
      snapPoints={['25%', '75%']}
      enableDynamicSizing={false}
      onChange={(index) => report(`sheet${index}`)}
    >
      <BottomSheetScrollView
        contentContainerStyle={styles.box}
        onScroll={(e: { nativeEvent: { contentOffset: { y: number } } }) =>
          e.nativeEvent.contentOffset.y > 2 && report('scrolled')
        }
      >
        <Text style={styles.handle}>drag here</Text>
        <SignHere library={library} report={report} />
        <View style={styles.tall} />
      </BottomSheetScrollView>
    </BottomSheet>
  );
}

function DrawerParent({ library, report }: ParentProps) {
  const [open, setOpen] = useState(false);
  const change = (next: boolean) => {
    setOpen(next);
    report(next ? 'opened' : 'closed');
  };
  return (
    <Drawer
      open={open}
      onOpen={() => change(true)}
      onClose={() => change(false)}
      swipeEdgeWidth={1000}
      renderDrawerContent={() => <Text style={styles.handle}>drawer</Text>}
    >
      <View style={styles.box}>
        <Text style={styles.handle}>drag here</Text>
        <SignHere library={library} report={report} />
      </View>
    </Drawer>
  );
}

type Screens = { Home: undefined; Sign: undefined };
const Stack = createNativeStackNavigator<Screens>();

function BackParent({ library, report }: ParentProps) {
  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ fullScreenGestureEnabled: true }}>
        <Stack.Screen name="Home">
          {({ navigation }: NativeStackScreenProps<Screens, 'Home'>) => (
            <Button title="Open signing" onPress={() => navigation.navigate('Sign')} />
          )}
        </Stack.Screen>
        <Stack.Screen name="Sign" listeners={{ transitionEnd: (e) => report(e.data.closing ? 'wentback' : 'shown') }}>
          {() => (
            <View style={styles.box}>
              <Text style={styles.handle}>drag here</Text>
              <SignHere library={library} report={report} />
            </View>
          )}
        </Stack.Screen>
      </Stack.Navigator>
    </NavigationContainer>
  );
}

/** A gesture-handler pan around the pad, inside gesture-handler's own ScrollView. */
function PanParent({ library, report }: ParentProps) {
  const pan = Gesture.Pan().onStart(() => {
    'worklet';
    runOnJS(report)('pan');
  });
  return (
    <ScrollView
      contentContainerStyle={styles.box}
      onScroll={(e) => e.nativeEvent.contentOffset.y > 2 && report('scrolled')}
    >
      <GestureDetector gesture={pan}>
        <View>
          <Text style={styles.handle}>drag here</Text>
          <SignHere library={library} report={report} />
        </View>
      </GestureDetector>
      <View style={styles.tall} />
    </ScrollView>
  );
}

const PARENTS = {
  sheet: SheetParent,
  sheetscroll: SheetScrollParent,
  drawer: DrawerParent,
  back: BackParent,
  pan: PanParent,
};
type ParentName = keyof typeof PARENTS;

/** Signing must add only `stroke` to the log. Anything else means the parent moved. */
export function GesturesTest({ library }: { library: Library }) {
  const [name, setName] = useState<ParentName>('sheet');
  const [log, setLog] = useState<string[]>([]);
  const Parent = PARENTS[name];
  const report: Report = (event) => setLog((l) => (l.at(-1) === event && event !== 'stroke' ? l : [...l, event]));

  return (
    <GestureHandlerRootView style={styles.fill}>
      <View style={styles.row}>
        {(Object.keys(PARENTS) as ParentName[]).map((n) => (
          <Button
            key={n}
            title={n}
            selected={n === name}
            onPress={() => {
              setName(n);
              setLog([]);
            }}
          />
        ))}
        <Button title="reset" onPress={() => setLog([])} />
      </View>
      <Text testID="log" style={styles.row}>{`log: ${log.join(' ')}`}</Text>
      <View style={styles.fill}>
        <Parent key={name} library={library} report={report} />
      </View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 16, paddingBottom: 6 },
  box: { padding: 16, gap: 8 },
  handle: { padding: 16, backgroundColor: '#e8f0fe' },
  tall: { height: 900 },
});
