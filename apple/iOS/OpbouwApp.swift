import SwiftUI

/// De iPhone-app is een dunne schil: de webapp draait in een WKWebView en de
/// native kant voegt toe wat een browser niet kan (Apple Health, Apple Watch).
@main
struct OpbouwApp: App {
    @StateObject private var bridge = NativeBridge()

    var body: some Scene {
        WindowGroup {
            ZStack {
                WebShell(bridge: bridge)
                if let message = bridge.loadError {
                    LoadErrorView(message: message) { bridge.reload() }
                }
            }
        }
    }
}

private struct LoadErrorView: View {
    let message: String
    let retry: () -> Void

    var body: some View {
        VStack(spacing: 16) {
            Image(systemName: "wifi.slash")
                .font(.largeTitle)
                .foregroundStyle(.secondary)
            Text("Opbouw kan niet laden")
                .font(.headline)
            Text(message)
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
            Button("Opnieuw proberen", action: retry)
                .buttonStyle(.borderedProminent)
        }
        .padding(32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(uiColor: .systemBackground))
    }
}
