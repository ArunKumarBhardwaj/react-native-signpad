# Test app

Runs react-native-signpad next to `react-native-signature-canvas` and `react-native-signature-ink`: drawing, scrolling, keyboard, memory, edge cases, and pads inside sheets, drawers, swipe-back screens and draggable parents.

```sh
npm install                     # uses the published library
sh scripts/use_library.sh       # or: use the library from this repo
npx expo run:android --variant release
```

With an emulator running and the release build installed:

```sh
python3 scripts/android_check.py emulator-5554 signpad out        # draw, scroll, keyboard, memory
python3 scripts/android_edge.py emulator-5554 out                 # edge cases
python3 scripts/android_gestures.py emulator-5554 signpad out     # sheets, drawer, back, pan
```

The scripts save screenshots in `out`. `signpad` can be `canvas` or `ink` to test the other libraries.
