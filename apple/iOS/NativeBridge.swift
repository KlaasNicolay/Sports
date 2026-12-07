import Foundation
import OpbouwKit
import WebKit

/// Verbindt de webapp in de WKWebView met wat alleen native kan:
/// het token bewaren, de Apple Watch koppelen en Apple Health lezen.
///
/// Web → native: `window.webkit.messageHandlers.opbouw.postMessage({ type, ... })`
///   - `token`        `{ token, userId }`           bewaren en naar de Watch sturen
///   - `logout`                                      token wissen, Watch ontkoppelen
///   - `sessionSaved` `{ id, startedAt, endedAt }`  hartslag en calorieën aanvullen
/// Native → web: het event `opbouw-native` met `detail: { type: "sessionUpdated", id }`.
@MainActor
final class NativeBridge: ObservableObject {
    static let handlerName = "opbouw"

    @Published var loadError: String?

    private weak var webView: WKWebView?
    private let tokens = TokenStore()
    private let health = HealthReader()
    private let watch = WatchLink.shared

    init() {
        watch.activate()
        // Bij elke start opnieuw sturen: de Watch-app kan later zijn geïnstalleerd.
        watch.send(WatchLink.context(for: tokens.load()))
    }

    // MARK: - Webview

    func attach(_ webView: WKWebView) {
        self.webView = webView
        installBootstrapScript()
        webView.load(URLRequest(url: AppConfig.baseURL))
    }

    func reload() {
        loadError = nil
        webView?.load(URLRequest(url: AppConfig.baseURL))
    }

    /// Vertelt de webapp bij het laden dat hij in de iPhone-app draait en of
    /// er al een token is, zodat hij er zo nodig een aanvraagt.
    private func installBootstrapScript() {
        guard let controller = webView?.configuration.userContentController else { return }
        let credentials = tokens.load()
        var info: [String: Any] = ["platform": "ios", "hasToken": credentials != nil]
        if let credentials {
            info["userId"] = credentials.userId
        } else {
            info["userId"] = NSNull()
        }
        guard let json = NativeBridge.json(info) else { return }
        controller.removeAllUserScripts()
        controller.addUserScript(
            WKUserScript(
                source: "window.opbouwNative = \(json);",
                injectionTime: .atDocumentStart,
                forMainFrameOnly: true
            )
        )
    }

    private static func json(_ object: [String: Any]) -> String? {
        guard let data = try? JSONSerialization.data(withJSONObject: object) else { return nil }
        return String(data: data, encoding: .utf8)
    }

    private func notifyWeb(_ detail: [String: Any]) {
        guard let json = NativeBridge.json(detail) else { return }
        let script = "window.dispatchEvent(new CustomEvent('opbouw-native', { detail: \(json) }));"
        webView?.evaluateJavaScript(script, completionHandler: nil)
    }

    // MARK: - Berichten

    func handle(type: String, body: [String: Any]) {
        switch type {
        case "token":
            guard let token = body["token"] as? String, !token.isEmpty,
                  let userId = body["userId"] as? String
            else { return }
            setCredentials(Credentials(token: token, userId: userId, baseURL: AppConfig.baseURL.absoluteString))
        case "logout":
            setCredentials(nil)
        case "sessionSaved":
            guard let id = body["id"] as? String,
                  let startedAt = (body["startedAt"] as? String).flatMap({ ISO8601.date(from: $0) }),
                  let endedAt = (body["endedAt"] as? String).flatMap({ ISO8601.date(from: $0) }),
                  endedAt > startedAt
            else { return }
            Task { await self.addHealthData(sessionId: id, from: startedAt, to: endedAt) }
        default:
            break
        }
    }

    private func setCredentials(_ credentials: Credentials?) {
        if let credentials {
            tokens.save(credentials)
        } else {
            tokens.clear()
        }
        installBootstrapScript()
        watch.send(WatchLink.context(for: credentials))
    }

    // MARK: - Apple Health

    /// Zoekt hartslag en calorieën bij een training die net is opgeslagen en
    /// zet ze erbij. Metingen van de Watch komen soms pas na een minuut of
    /// twee op de iPhone aan, daarom proberen we het een paar keer.
    private func addHealthData(sessionId: String, from start: Date, to end: Date) async {
        guard let credentials = tokens.load() else { return }
        guard await health.requestAccess() else { return }
        let client = APIClient(baseURL: AppConfig.baseURL, token: credentials.token)

        let delays: [UInt64] = [0, 45, 150]
        for delay in delays {
            if delay > 0 {
                try? await Task.sleep(nanoseconds: delay * 1_000_000_000)
            }
            let summary = await health.summary(from: start, to: end)
            let patch = SessionBuilder.health(
                avgHr: summary.averageHeartRate,
                maxHr: summary.maxHeartRate,
                kcal: summary.activeEnergy
            )
            // Zonder hartslag is er (nog) geen meting van de Watch binnen.
            if patch.avgHr == nil { continue }
            do {
                try await client.patchHealth(sessionId: sessionId, patch: patch)
                notifyWeb(["type": "sessionUpdated", "id": sessionId])
            } catch APIError.unauthorized {
                // Token verlopen: wissen, dan vraagt de webapp bij de volgende start een nieuw aan.
                setCredentials(nil)
            } catch {
                // Geen verbinding of serverfout; de training zelf is al opgeslagen.
            }
            return
        }
    }
}
