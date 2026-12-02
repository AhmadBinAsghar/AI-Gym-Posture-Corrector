//
//  HybridSpeaker.swift
//  PoseLandmarker
//
//  iOS twin of android/.../HybridSpeaker.kt: the voice coach's text-to-speech, using the
//  built-in AVSpeechSynthesizer. speak() replaces anything currently being spoken, like
//  TextToSpeech.QUEUE_FLUSH on Android.
//
//  NOTE: written on Windows and not yet compiled. Build and verify on a Mac (see ios/README.md).
//

import AVFoundation
import Foundation
import NitroModules

final class HybridSpeaker: HybridSpeakerSpec {
  private let synthesizer = AVSpeechSynthesizer()

  override init() {
    super.init()
    // Speak over other audio (music keeps playing, ducked) and even with the silent switch on,
    // as a coach should be heard mid-workout.
    try? AVAudioSession.sharedInstance().setCategory(.playback, options: [.duckOthers, .mixWithOthers])
  }

  func speak(text: String) throws {
    DispatchQueue.main.async {
      if self.synthesizer.isSpeaking {
        self.synthesizer.stopSpeaking(at: .immediate)
      }
      let utterance = AVSpeechUtterance(string: text)
      utterance.voice = AVSpeechSynthesisVoice(language: "en-US")
      self.synthesizer.speak(utterance)
    }
  }

  func stop() throws {
    DispatchQueue.main.async {
      self.synthesizer.stopSpeaking(at: .immediate)
    }
  }
}
