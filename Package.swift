// swift-tools-version: 6.0

import PackageDescription

// Swift Package Manager cannot mix Swift and Objective-C++ in one target, so the pad (Core)
// and its connection to React Native (View) are separate. Core never needs View.
let package = Package(
  name: "Signpad",
  platforms: [.iOS("15.1")],
  products: [
    .library(name: "Signpad", targets: ["Signpad"]),
  ],
  dependencies: [
    .package(name: "ReactNative", path: "../../../../xcframeworks"),
    .package(name: "React-GeneratedCode", path: "../../../ios"),
  ],
  targets: [
    .target(
      name: "SignpadCore",
      path: "ios/Core",
      swiftSettings: [.swiftLanguageMode(.v5)]
    ),
    .target(
      name: "Signpad",
      dependencies: [
        "SignpadCore",
        .product(name: "ReactHeaders", package: "ReactNative"),
        .product(name: "ReactNativeHeaders", package: "ReactNative"),
        .product(name: "ReactNativeDependenciesHeaders", package: "ReactNative"),
        .product(name: "ReactAppHeaders", package: "React-GeneratedCode"),
      ],
      path: "ios/View",
      publicHeadersPath: "include",
      cxxSettings: [
        .define("DEBUG", .when(configuration: .debug)),
        .define("NDEBUG", .when(configuration: .release)),
      ]
    ),
  ],
  cxxLanguageStandard: .cxx20
)
