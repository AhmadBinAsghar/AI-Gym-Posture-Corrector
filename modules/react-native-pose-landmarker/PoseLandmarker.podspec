require "json"

package = JSON.parse(File.read(File.join(__dir__, "package.json")))

# iOS side of the pose module: ML Kit pose detection on VisionCamera frames, the voice coach's
# text-to-speech and the screen orientation lock. Android uses android/ and never reads this.
Pod::Spec.new do |s|
  s.name         = "PoseLandmarker"
  s.version      = package["version"]
  s.summary      = package["description"]
  s.homepage     = "https://github.com/AhmadBinAsghar"
  s.license      = package["license"]
  s.authors      = "Ahmad Bin Asghar"

  # Google ML Kit needs iOS 15.5 or newer.
  s.platforms    = { :ios => "15.5" }
  s.source       = { :path => "." }

  s.source_files = [
    # Implementation (Swift) and the orientation module's registration (Objective-C)
    "ios/**/*.{swift,m,mm}",
  ]
  s.frameworks = ["AVFoundation", "UIKit"]

  load 'nitrogen/generated/ios/PoseLandmarker+autolinking.rb'
  add_nitrogen_files(s)

  # ML Kit ships as static frameworks.
  s.static_framework = true
  s.dependency 'GoogleMLKit/PoseDetection'
  s.dependency 'VisionCamera'
  s.dependency 'React-jsi'
  s.dependency 'React-callinvoker'
  install_modules_dependencies(s)
end
