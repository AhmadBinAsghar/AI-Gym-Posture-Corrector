//
//  HybridPoseLandmarker.swift
//  PoseLandmarker
//
//  iOS twin of android/.../HybridPoseLandmarker.kt: runs Google ML Kit pose detection on one
//  VisionCamera v5 frame and returns the 33 landmarks in ML Kit order, in pixels of the
//  upright (rotation-corrected) image. The JS side (utils/poseMapping.js) is shared by both
//  platforms, so the output must match Android exactly.
//
//  NOTE: written on Windows and not yet compiled. Build and verify on a Mac (see ios/README.md).
//

import AVFoundation
import Foundation
import MLKitPoseDetection
import MLKitVision
import NitroModules
import UIKit
import VisionCamera

final class HybridPoseLandmarker: HybridPoseLandmarkerSpec {
  // Stream mode tracks the person across frames: the fastest option for live video
  // (Android: PoseDetectorOptions.STREAM_MODE).
  private let detector: PoseDetector = {
    let options = PoseDetectorOptions()
    options.detectorMode = .stream
    return PoseDetector.poseDetector(options: options)
  }()

  /// ML Kit's landmark order, index by index the same as LANDMARK_NAMES in src/index.ts
  /// (iOS names the pinky/index fingers and toes slightly differently from Android).
  private static let order: [PoseLandmarkType] = [
    .nose, .leftEyeInner, .leftEye, .leftEyeOuter, .rightEyeInner, .rightEye,
    .rightEyeOuter, .leftEar, .rightEar, .mouthLeft, .mouthRight,
    .leftShoulder, .rightShoulder, .leftElbow, .rightElbow, .leftWrist,
    .rightWrist, .leftPinkyFinger, .rightPinkyFinger, .leftIndexFinger, .rightIndexFinger,
    .leftThumb, .rightThumb, .leftHip, .rightHip, .leftKnee, .rightKnee,
    .leftAnkle, .rightAnkle, .leftHeel, .rightHeel, .leftToe, .rightToe,
  ]

  func detect(frame: (any HybridFrameSpec)) throws -> PoseResult {
    guard let nativeFrame = frame as? NativeFrame,
          let sampleBuffer = nativeFrame.sampleBuffer,
          let pixelBuffer = CMSampleBufferGetImageBuffer(sampleBuffer)
    else {
      throw RuntimeError.error(withMessage: "Expected a VisionCamera native frame with a pixel buffer.")
    }

    // Rotation only, no mirroring: Android hands ML Kit the raw (unmirrored) sensor image and
    // the JS side mirrors the front camera itself (useCamera.processPose). Doing the same here
    // keeps the skeleton the right way round on both platforms.
    let image = VisionImage(buffer: sampleBuffer)
    image.orientation = Self.uiOrientation(frame.orientation)

    // ML Kit reports coordinates in the upright image, so a sideways buffer swaps width/height.
    let bufferWidth = Double(CVPixelBufferGetWidth(pixelBuffer))
    let bufferHeight = Double(CVPixelBufferGetHeight(pixelBuffer))
    let sideways = frame.orientation == .left || frame.orientation == .right
    let width = sideways ? bufferHeight : bufferWidth
    let height = sideways ? bufferWidth : bufferHeight

    // Synchronous on purpose (this runs on the camera's frame thread, never the main thread),
    // like Tasks.await on Android.
    let poses = try detector.results(in: image)
    guard let pose = poses.first else {
      return PoseResult(imageWidth: width, imageHeight: height, landmarks: [])
    }

    // Always all 33 slots in ML Kit order; a missing one gets confidence 0 (as on Android).
    let landmarks: [PoseLandmark] = Self.order.map { type in
      let lm = pose.landmark(ofType: type)
      return PoseLandmark(
        x: Double(lm.position.x),
        y: Double(lm.position.y),
        confidence: Double(lm.inFrameLikelihood)
      )
    }
    return PoseResult(imageWidth: width, imageHeight: height, landmarks: landmarks)
  }

  /// VisionCamera's frame orientation -> the UIImage orientation ML Kit expects. Same mapping
  /// as VisionCamera's internal CameraOrientation.toUIImageOrientation, which is not public.
  private static func uiOrientation(_ orientation: CameraOrientation) -> UIImage.Orientation {
    switch orientation {
    case .up: return .up
    case .down: return .down
    case .left: return .left
    case .right: return .right
    @unknown default: return .up
    }
  }
}
