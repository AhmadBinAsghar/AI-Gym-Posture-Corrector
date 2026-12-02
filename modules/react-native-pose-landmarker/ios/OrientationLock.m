//
//  OrientationLock.m
//  PoseLandmarker
//
//  Registers the Swift OrientationLock class (OrientationLock.swift) as the React Native
//  module NativeModules.OrientationLock, with the same two methods as on Android.
//

#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(OrientationLock, NSObject)
RCT_EXTERN_METHOD(lockLandscape)
RCT_EXTERN_METHOD(lockPortrait)
@end
