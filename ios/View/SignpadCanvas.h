// What SignpadView.mm needs from Core/SignpadCanvas.swift. Only used with Swift Package Manager,
// which hides the generated Swift header from Objective-C++. Keep it in step with the Swift class.
#import <UIKit/UIKit.h>

NS_ASSUME_NONNULL_BEGIN

@protocol SignpadCanvasDelegate
- (void)padReady;
- (void)padBegan;
- (void)padEnded;
- (void)padChangedWithIsEmpty:(BOOL)isEmpty
                      canUndo:(BOOL)canUndo
                      canRedo:(BOOL)canRedo
                  strokeCount:(NSInteger)strokeCount;
- (void)padResultWithRequestId:(NSInteger)requestId value:(NSString *)value error:(NSString *)error;
- (void)padFailedWithMessage:(NSString *)message;
@end

@interface SignpadCanvas : UIView
@property (nonatomic, weak, nullable) id<SignpadCanvasDelegate> delegate;
@property (nonatomic, copy) NSString *penColor;
@property (nonatomic) int32_t penArgb;
@property (nonatomic) double minWidth;
@property (nonatomic) double maxWidth;
@property (nonatomic) double dotSize;
@property (nonatomic) double minDistance;
@property (nonatomic) BOOL usePressure;
@property (nonatomic) BOOL erasing;
@property (nonatomic) int32_t padArgb;
@property (nonatomic) BOOL keepSize;
@property (nonatomic) BOOL locked;
@property (nonatomic) BOOL stylusOnly;
- (void)clear;
- (void)undo;
- (void)redo;
- (void)changePenColor:(NSString *)color argb:(int32_t)argb recolor:(BOOL)recolor;
- (void)offerImage:(NSString *)uri;
- (void)setImage:(NSString *)uri;
- (void)setBackgroundImage:(NSString *)uri;
- (void)loadStrokes:(NSString *)json append:(BOOL)append;
- (void)sendStrokes:(NSInteger)requestId;
- (void)export:(NSInteger)requestId options:(NSString *)json;
@end

NS_ASSUME_NONNULL_END
