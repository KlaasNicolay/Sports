import SwiftUI
import UIKit
import WebKit

/// De WKWebView met de webapp, plus de berichtenbrug `window.webkit.messageHandlers.opbouw`.
struct WebShell: UIViewRepresentable {
    let bridge: NativeBridge

    func makeCoordinator() -> Coordinator {
        Coordinator(bridge: bridge)
    }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.userContentController.add(context.coordinator, name: NativeBridge.handlerName)

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = true
        bridge.attach(webView)
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {}

    @MainActor
    final class Coordinator: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
        private let bridge: NativeBridge

        init(bridge: NativeBridge) {
            self.bridge = bridge
        }

        // MARK: Berichten van de webapp

        func userContentController(
            _ userContentController: WKUserContentController,
            didReceive message: WKScriptMessage
        ) {
            // Alleen de eigen webapp mag de brug gebruiken, niet een ingesloten
            // of doorverwezen pagina van een andere site.
            guard message.frameInfo.isMainFrame,
                  message.frameInfo.securityOrigin.host == AppConfig.baseURL.host,
                  let body = message.body as? [String: Any],
                  let type = body["type"] as? String
            else { return }
            bridge.handle(type: type, body: body)
        }

        // MARK: Navigatie

        func webView(
            _ webView: WKWebView,
            decidePolicyFor navigationAction: WKNavigationAction
        ) async -> WKNavigationActionPolicy {
            guard let url = navigationAction.request.url else { return .cancel }
            // Links naar andere sites openen in Safari; de schil toont alleen Exposure.
            let isWebLink = url.scheme == "https" || url.scheme == "http"
            let isOwnSite = url.host == AppConfig.baseURL.host
            let isTopLevel = navigationAction.targetFrame?.isMainFrame ?? true
            if isTopLevel && isWebLink && !isOwnSite {
                _ = await UIApplication.shared.open(url)
                return .cancel
            }
            return .allow
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            bridge.loadError = nil
        }

        func webView(
            _ webView: WKWebView,
            didFailProvisionalNavigation navigation: WKNavigation!,
            withError error: Error
        ) {
            // Een afgebroken navigatie (bv. een link die we naar Safari sturen) is geen fout.
            if (error as NSError).code == NSURLErrorCancelled { return }
            bridge.loadError = error.localizedDescription
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            // iOS kan het webproces bij geheugendruk stoppen; laad de app dan opnieuw.
            webView.reload()
        }
    }
}
