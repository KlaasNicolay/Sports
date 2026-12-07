import Foundation
import OpbouwKit
import WatchConnectivity

/// Stuurt het token en het adres van de server naar de Apple Watch.
///
/// De Watch krijgt een `applicationContext`: alleen de laatste stand telt en
/// watchOS bezorgt hem zodra het kan, ook als de Watch-app niet openstaat.
/// De Watch kan er ook zelf om vragen met een bericht; dat beantwoorden we
/// rechtstreeks uit de Keychain.
final class WatchLink: NSObject, WCSessionDelegate {
    static let shared = WatchLink()

    private let lock = NSLock()
    private var pending: [String: Any]?

    /// Zonder token is de boodschap "uitgelogd". `updatedAt` maakt elke
    /// context uniek, anders slaat WatchConnectivity een gelijke over.
    static func context(for credentials: Credentials?) -> [String: Any] {
        var context: [String: Any] = ["updatedAt": Date().timeIntervalSince1970]
        if let credentials {
            context["token"] = credentials.token
            context["userId"] = credentials.userId
            context["baseURL"] = credentials.baseURL ?? AppConfig.baseURL.absoluteString
        } else {
            context["signedOut"] = true
        }
        return context
    }

    func activate() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    func send(_ context: [String: Any]) {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        if session.activationState == .activated, (try? session.updateApplicationContext(context)) != nil {
            return
        }
        // Nog niet actief of mislukt: bewaren tot de sessie actief is.
        lock.lock()
        pending = context
        lock.unlock()
    }

    private func flushPending(_ session: WCSession) {
        lock.lock()
        let context = pending
        pending = nil
        lock.unlock()
        if let context {
            try? session.updateApplicationContext(context)
        }
    }

    // MARK: WCSessionDelegate

    func session(
        _ session: WCSession,
        activationDidCompleteWith activationState: WCSessionActivationState,
        error: Error?
    ) {
        if activationState == .activated {
            flushPending(session)
        }
    }

    func sessionDidBecomeInactive(_ session: WCSession) {}

    func sessionDidDeactivate(_ session: WCSession) {
        // Na het wisselen van Watch moet de sessie opnieuw geactiveerd worden.
        session.activate()
    }

    /// De Watch vraagt om de huidige stand (bv. net geïnstalleerd, of token geweigerd).
    func session(
        _ session: WCSession,
        didReceiveMessage message: [String: Any],
        replyHandler: @escaping ([String: Any]) -> Void
    ) {
        replyHandler(WatchLink.context(for: TokenStore().load()))
    }
}
