# iOS side of the pose module

Aura Fit was developed and tested on Android. This folder is the iOS version of the native
parts, written to match the Android code one-to-one, but **written on Windows and never
compiled**. Expect a few small fixes on the first Mac build (compiler typos, library versions).

| File | Android twin | Does |
| --- | --- | --- |
| `HybridPoseLandmarker.swift` | `HybridPoseLandmarker.kt` | Google ML Kit pose detection on a VisionCamera frame, 33 landmarks |
| `HybridSpeaker.swift` | `HybridSpeaker.kt` | Voice coach (text-to-speech) |
| `OrientationLock.swift` + `.m` | `android/app/.../OrientationModule.kt` | Landscape camera for floor exercises |

App-level iOS settings already made: camera permission text and location purpose text
(`Info.plist`), landscape allowed (`Info.plist`, controlled by `AppDelegate.swift`), minimum
iOS 15.5 for ML Kit (`Podfile`, Xcode project).

## First build on a Mac

Needs a Mac with Xcode, CocoaPods and Node, and a **real iPhone** (ML Kit and the camera do not
work in the simulator).

```sh
npm install
cd ios && pod install && cd ..
npx react-native run-ios --device
```

If `pod install` complains about the `GoogleMLKit/PoseDetection` version, pin the one it
suggests in `PoseLandmarker.podspec`.

## Check on the iPhone

1. **Skeleton direction**: raise your right arm with the front camera. The skeleton must raise
   the arm on the same side of the screen as in the preview. If it is mirrored, the frame
   orientation needs its mirrored variant in `uiOrientation(_:)` (`.upMirrored`, ...), or drop
   the front-camera mirroring for iOS in `useCamera.processPose`.
2. **Skeleton position**: it must sit on the body, in portrait and in landscape (pushups). If it
   is rotated by 90 degrees, adjust the mapping in `uiOrientation(_:)`.
3. **Reps and voice**: do a few squats; the counter and the spoken count must work.
4. **Landscape**: start Pushups; the screen turns sideways, and back to portrait on leaving.

## Regenerating the bridge code

`nitrogen/generated` is produced from `src/specs/*.nitro.ts`. After changing a spec, run
`npx nitrogen@0.35.9` in this folder (match the installed `react-native-nitro-modules`).
