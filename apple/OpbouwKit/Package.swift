// swift-tools-version: 5.9
import PackageDescription

// Alles wat de iPhone- en Watch-app delen en dat geen Apple-framework nodig
// heeft. Compileert ook op Linux, zodat de tests zonder Xcode kunnen draaien.
let package = Package(
    name: "OpbouwKit",
    platforms: [.iOS(.v17), .watchOS(.v10), .macOS(.v13)],
    products: [
        .library(name: "OpbouwKit", targets: ["OpbouwKit"]),
    ],
    targets: [
        .target(name: "OpbouwKit"),
        .testTarget(name: "OpbouwKitTests", dependencies: ["OpbouwKit"]),
    ]
)
