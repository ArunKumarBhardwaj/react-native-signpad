#import "SignpadView.h"

#import <React/RCTConversions.h>

#import <react/renderer/components/SignpadViewSpec/ComponentDescriptors.h>
#import <react/renderer/components/SignpadViewSpec/EventEmitters.h>
#import <react/renderer/components/SignpadViewSpec/Props.h>
#import <react/renderer/components/SignpadViewSpec/RCTComponentViewHelpers.h>

// CocoaPods with frameworks, CocoaPods with static libraries, Swift Package Manager.
#if __has_include(<Signpad/Signpad-Swift.h>)
#import <Signpad/Signpad-Swift.h>
#elif __has_include("Signpad-Swift.h")
#import "Signpad-Swift.h"
#else
#import "SignpadCanvas.h"
#endif

using namespace facebook::react;

// Passes props, commands and events between React Native and SignpadCanvas.swift. No logic here.
@interface SignpadView () <RCTSignpadViewViewProtocol, SignpadCanvasDelegate>
@end

@implementation SignpadView {
  SignpadCanvas *_canvas;
}

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<SignpadViewComponentDescriptor>();
}

// A reused view could show one person's signature to the next.
+ (BOOL)shouldBeRecycled
{
  return NO;
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    static const auto defaultProps = std::make_shared<const SignpadViewProps>();
    _props = defaultProps;
    _canvas = [[SignpadCanvas alloc] initWithFrame:self.bounds];
    _canvas.delegate = self;
    self.contentView = _canvas;
  }
  return self;
}

// Lets VoiceOver users draw instead of having their touches read out.
- (UIAccessibilityTraits)accessibilityTraits
{
  return [super accessibilityTraits] | UIAccessibilityTraitAllowsDirectInteraction;
}

- (void)updateProps:(const Props::Shared &)props oldProps:(const Props::Shared &)oldProps
{
  const auto &before = *std::static_pointer_cast<const SignpadViewProps>(_props);
  const auto &after = *std::static_pointer_cast<const SignpadViewProps>(props);

  // Only what changed: the pen may also have been set with a command since.
  if (before.penColor != after.penColor) _canvas.penColor = RCTNSStringFromString(after.penColor);
  if (before.penArgb != after.penArgb) _canvas.penArgb = after.penArgb;
  if (before.padArgb != after.padArgb) _canvas.padArgb = after.padArgb;
  if (before.penMinWidth != after.penMinWidth) _canvas.minWidth = after.penMinWidth;
  if (before.penMaxWidth != after.penMaxWidth) _canvas.maxWidth = after.penMaxWidth;
  if (before.penDotSize != after.penDotSize) _canvas.dotSize = after.penDotSize;
  if (before.penMinDistance != after.penMinDistance) _canvas.minDistance = after.penMinDistance;
  if (before.locked != after.locked) _canvas.locked = after.locked;
  if (before.stylusOnly != after.stylusOnly) _canvas.stylusOnly = after.stylusOnly;
  if (before.usePressure != after.usePressure) _canvas.usePressure = after.usePressure;
  if (before.keepSizeOnResize != after.keepSizeOnResize) _canvas.keepSize = after.keepSizeOnResize;
  if (before.imageUri != after.imageUri) [_canvas offerImage:RCTNSStringFromString(after.imageUri)];
  if (before.backgroundUri != after.backgroundUri) {
    [_canvas setBackgroundImage:RCTNSStringFromString(after.backgroundUri)];
  }

  [super updateProps:props oldProps:oldProps];
}

#pragma mark - Commands

- (void)handleCommand:(const NSString *)commandName args:(const NSArray *)args
{
  RCTSignpadViewHandleCommand(self, commandName, args);
}

- (void)clear
{
  [_canvas clear];
}

- (void)undo
{
  [_canvas undo];
}

- (void)redo
{
  [_canvas redo];
}

- (void)setErasing:(BOOL)erasing
{
  _canvas.erasing = erasing;
}

- (void)setPenColor:(NSString *)color argb:(NSInteger)argb recolor:(BOOL)recolor
{
  [_canvas changePenColor:color argb:(int32_t)argb recolor:recolor];
}

- (void)setPenSize:(double)min max:(double)max
{
  _canvas.minWidth = min;
  _canvas.maxWidth = max;
}

- (void)setImage:(NSString *)uri
{
  [_canvas setImage:uri];
}

- (void)loadStrokes:(NSString *)json append:(BOOL)append
{
  [_canvas loadStrokes:json append:append];
}

- (void)requestStrokes:(NSInteger)requestId
{
  [_canvas sendStrokes:requestId];
}

- (void)exportImage:(NSInteger)requestId optionsJson:(NSString *)optionsJson
{
  [_canvas export:requestId options:optionsJson];
}

#pragma mark - Events

- (std::shared_ptr<const SignpadViewEventEmitter>)emitter
{
  return std::static_pointer_cast<const SignpadViewEventEmitter>(_eventEmitter);
}

- (void)padReady
{
  if (auto emitter = [self emitter]) emitter->onPadReady({});
}

- (void)padBegan
{
  if (auto emitter = [self emitter]) emitter->onPadBegin({});
}

- (void)padEnded
{
  if (auto emitter = [self emitter]) emitter->onPadEnd({});
}

- (void)padChangedWithIsEmpty:(BOOL)isEmpty
                      canUndo:(BOOL)canUndo
                      canRedo:(BOOL)canRedo
                  strokeCount:(NSInteger)strokeCount
{
  if (auto emitter = [self emitter]) {
    emitter->onPadChange(
        {.isEmpty = (bool)isEmpty, .canUndo = (bool)canUndo, .canRedo = (bool)canRedo, .strokeCount = (int)strokeCount});
  }
}

- (void)padResultWithRequestId:(NSInteger)requestId value:(NSString *)value error:(NSString *)error
{
  if (auto emitter = [self emitter]) {
    emitter->onPadResult(
        {.requestId = (int)requestId, .value = RCTStringFromNSString(value), .error = RCTStringFromNSString(error)});
  }
}

- (void)padFailedWithMessage:(NSString *)message
{
  if (auto emitter = [self emitter]) emitter->onPadError({.message = RCTStringFromNSString(message)});
}

@end
