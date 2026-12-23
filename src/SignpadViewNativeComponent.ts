import {
  codegenNativeCommands,
  codegenNativeComponent,
  type CodegenTypes,
  type HostComponent,
  type ViewProps,
} from 'react-native';
import type * as React from 'react';

type Double = CodegenTypes.Double;
type Int32 = CodegenTypes.Int32;
type WithDefault<T extends string | boolean | number, V extends T | null> = CodegenTypes.WithDefault<T, V>;

type ChangeEvent = Readonly<{ isEmpty: boolean; canUndo: boolean; canRedo: boolean; strokeCount: Int32 }>;
type ResultEvent = Readonly<{ requestId: Int32; value: string; error: string }>;
type ErrorEvent = Readonly<{ message: string }>;

// Not `minWidth`/`maxWidth`: Fabric flattens style into props and those would clash.
export interface NativeProps extends ViewProps {
  penColor?: string;
  penArgb?: Int32;
  padArgb?: Int32;
  penMinWidth?: Double;
  penMaxWidth?: Double;
  penDotSize?: Double;
  penMinDistance?: Double;
  locked?: WithDefault<boolean, false>;
  stylusOnly?: WithDefault<boolean, false>;
  usePressure?: WithDefault<boolean, true>;
  keepSizeOnResize?: WithDefault<boolean, false>;
  imageUri?: string;
  backgroundUri?: string;
  onPadReady?: CodegenTypes.DirectEventHandler<null>;
  onPadBegin?: CodegenTypes.DirectEventHandler<null>;
  onPadEnd?: CodegenTypes.DirectEventHandler<null>;
  onPadChange?: CodegenTypes.DirectEventHandler<ChangeEvent>;
  onPadResult?: CodegenTypes.DirectEventHandler<ResultEvent>;
  onPadError?: CodegenTypes.DirectEventHandler<ErrorEvent>;
}

type ComponentType = HostComponent<NativeProps>;

interface NativeCommands {
  clear: (ref: React.ComponentRef<ComponentType>) => void;
  undo: (ref: React.ComponentRef<ComponentType>) => void;
  redo: (ref: React.ComponentRef<ComponentType>) => void;
  setErasing: (ref: React.ComponentRef<ComponentType>, erasing: boolean) => void;
  setPenColor: (ref: React.ComponentRef<ComponentType>, color: string, argb: Int32, recolor: boolean) => void;
  setPenSize: (ref: React.ComponentRef<ComponentType>, min: Double, max: Double) => void;
  setImage: (ref: React.ComponentRef<ComponentType>, uri: string) => void;
  loadStrokes: (ref: React.ComponentRef<ComponentType>, json: string, append: boolean) => void;
  requestStrokes: (ref: React.ComponentRef<ComponentType>, requestId: Int32) => void;
  exportImage: (ref: React.ComponentRef<ComponentType>, requestId: Int32, optionsJson: string) => void;
}

export const Commands: NativeCommands = codegenNativeCommands<NativeCommands>({
  supportedCommands: [
    'clear',
    'undo',
    'redo',
    'setErasing',
    'setPenColor',
    'setPenSize',
    'setImage',
    'loadStrokes',
    'requestStrokes',
    'exportImage',
  ],
});

export default codegenNativeComponent<NativeProps>('SignpadView') as ComponentType;
