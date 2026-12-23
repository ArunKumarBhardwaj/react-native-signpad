# react-native-signpad

A signature pad for React Native, drawn natively in Swift and Kotlin. No WebView.

![A signature drawn on iOS and Android, with the saved image below each pad](https://raw.githubusercontent.com/ArunKumarBhardwaj/react-native-signpad/main/docs/screenshot.png)

- **The page stays still while you sign.** Works inside scroll views, modals, sheets and draggable parents with nothing to turn off.
- **Same API as `react-native-signature-canvas`.** Change the import and keep your code.
- **Same line on iOS, Android and web.** One drawing method, checked against shared test data.
- **Goes anywhere.** Any size, your own buttons, or no buttons.

## Install

```sh
npm install react-native-signpad
```

Then rebuild the app. On iOS it works with both Swift Package Manager and CocoaPods; with CocoaPods, run `pod install` in `ios` first.

Needs React Native's New Architecture. In Expo, use a [development build](https://docs.expo.dev/develop/development-builds/introduction/): Expo Go cannot load it.

## Use

```tsx
import { useRef } from 'react';
import SignatureView, { type SignatureViewRef } from 'react-native-signpad';

const pad = useRef<SignatureViewRef>(null);

<SignatureView
  ref={pad}
  style={{ height: 240 }}
  onOK={(dataUrl) => save(dataUrl)}
  onEmpty={() => alert('Please sign first')}
/>;
```

Without a height or `flex`, the pad fills its parent.

### Your own buttons

```tsx
<SignatureView
  renderFooter={({ clear, undo, confirm, canUndo, isEmpty }) => (
    <Toolbar onClear={clear} onUndo={undo} onSave={confirm} canUndo={canUndo} canSave={!isEmpty} />
  )}
/>
```

Or set `footerPosition="none"` and call the ref from anywhere on the screen. `children` are drawn over the pad; touches that miss them still sign.

### Save and show again

```ts
const drawing = await pad.current.getDrawing(); // plain JSON
pad.current.fromData(drawing); // scaled to fit, even on another screen size
```

## Props

| Prop | Default | |
| --- | --- | --- |
| `penColor` | `'black'` | See-through colours work. |
| `minWidth`, `maxWidth` | `0.5`, `2.5` | Radius of the thinnest and thickest line. |
| `dotSize` | between the two | Radius of a tap. |
| `minDistance` | `2` | Points closer than this are merged. |
| `pressureSensitive` | `true` | Use stylus pressure for the width. |
| `disabled` | `false` | Show only. The page scrolls normally. |
| `stylusOnly` | `false` | Fingers scroll, the stylus signs. |
| `backgroundColor` | transparent | Included in exports. |
| `dataURL` | | A saved signature to show. |
| `backgroundImage` | | Something to sign on. Clear and erase leave it alone. |
| `resizeMode` | `'fit'` | `'keep'` does not scale the signature when the pad changes size. |
| `rotated` | `false` | Turn the pad 90°. |
| `imageType` | `'image/png'` | Or `'image/jpeg'`, `'image/svg+xml'`. |
| `trimWhitespace` | `false` | Crop to the ink. |
| `autoClear` | `false` | Clear after `onOK`. |
| `footerPosition` | `'bottom'` | `'top'` or `'none'`. |
| `footerStyle`, `renderFooter`, `children` | | Placement and buttons. |
| `descriptionText`, `clearText`, `confirmText` | | An empty string hides that button. |

**Events:** `onOK`, `onEmpty`, `onBegin`, `onEnd`, `onChange`, `onClear`, `onUndo`, `onRedo`, `onDraw`, `onErase`, `onGetData`, `onChangePenColor`, `onChangePenSize`, `onLoadEnd`, `onError`.

## Ref

| Method | |
| --- | --- |
| `toDataURL(options?)` | Promise of a data URL, or `null` when empty. |
| `toFile(options?)` | Promise of a PNG or JPEG file in the cache folder. iOS and Android. |
| `getDrawing()` | Promise of the strokes and pad size. |
| `fromData(data, append?)` | Shows saved strokes. |
| `clearSignature()`, `undo()`, `redo()` | Clear can be undone. |
| `draw()`, `erase()` | Switch between pen and eraser. |
| `changePenColor(color, recolorExisting?)`, `changePenSize(min, max)` | |
| `setDataURL(url)` | Replaces the signature with an image. |
| `readSignature()`, `getData()` | Answer through `onOK`/`onEmpty` and `onGetData`. |

`options`: `type`, `trim`, `quality`, `scale` (pixels per point), `includeBackgroundImage`.

## Coming from react-native-signature-canvas

Change the import. What differs:

- There is no web page, so `webStyle`, `customHtml`, `webviewProps` and similar do nothing. Hiding the footer with `webStyle` still works; other styling moves to `style` and `footerStyle`.
- `overlaySrc` is shown but not exported. `bgSrc` is only exported with `toDataURL({ includeBackgroundImage: true })`.
- An SVG data URL cannot be loaded back as an image. Save `getDrawing()` instead.
- `minDistance` is 2, not 5, for smoother lines.

## How it is built

A Fabric native component with Codegen. `src/engine.ts` turns points into curves; `InkEngine.kt` and `InkEngine.swift` are ports of it, and `fixtures/strokes.json` keeps the three equal.

```sh
yarn test        # TypeScript
yarn test:swift  # Swift, needs a Mac
```

`InkEngineTest.kt` runs with the example app's Gradle build.

## License

MIT
