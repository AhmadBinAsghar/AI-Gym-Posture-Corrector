//
//  OrientationLock.swift
//  PoseLandmarker
//
//  iOS twin of android/app/.../OrientationModule.kt, exposed to JS as
//  NativeModules.OrientationLock (see src/utils/orientation.js). The app is portrait except the
//  camera for floor exercises (pushups, plank, sit-ups, glute bridges), which turns landscape.
//
//  iOS asks the app delegate which orientations are allowed, so AppDelegate.swift returns
//  OrientationLock.mask from application(_:supportedInterfaceOrientationsFor:).
//
//  NOTE: written on Windows and not yet compiled. Build and verify on a Mac (see ios/README.md).
//

import Foundation
import UIKit

@objc(OrientationLock)
public final class OrientationLock: NSObject {
  /// What the app currently allows. Read by AppDelegate; portrait until a camera asks otherwise.
  @objc public static var mask: UIInterfaceOrientationMask = .portrait

  @objc static func requiresMainQueueSetup() -> Bool { true }

  @objc func lockLandscape() { Self.apply(.landscape, preferred: .landscapeRight) }

  @objc func lockPortrait() { Self.apply(.portrait, preferred: .portrait) }

  private static func apply(_ newMask: UIInterfaceOrientationMask, preferred: UIInterfaceOrientation) {
    DispatchQueue.main.async {
      mask = newMask
      if #available(iOS 16.0, *) {
        for case let scene as UIWindowScene in UIApplication.shared.connectedScenes {
          scene.keyWindow?.rootViewController?.setNeedsUpdateOfSupportedInterfaceOrientations()
          scene.requestGeometryUpdate(.iOS(interfaceOrientations: newMask)) { _ in }
        }
      } else {
        UIDevice.current.setValue(preferred.rawValue, forKey: "orientation")
        UIViewController.attemptRotationToDeviceOrientation()
      }
    }
  }
}
