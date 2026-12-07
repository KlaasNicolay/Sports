import Foundation
import WatchConnectivity

/// Ontvangt het token en het serveradres van de iPhone-app.
final class PhoneLink: NSObject, WCSessionDelegate {
    /// Wordt op de main actor aangeroepen met de laatste stand van de iPhone.
    var onContext: (@MainActor ([String: Any]) -> Void)?

    func activate() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    /// Vraagt de iPhone om de huidige stand. Werkt alleen als de iPhone
    /// bereikbaar is; anders komt de stand vanzelf binnen als context.
    func requestCredentials() {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        guard session.activationState == .activated, session.isReachable else { return }
        session.sendMessage(
            ["request": "credentials"],
            replyHandler: { [weak self] reply in
                self?.deliver(reply)
            },
            errorHandler: nil
        )
    }

    private func deliver(_ context: [String: Any]) {
        guard !context.isEmpty else { return }
        Task { @MainActor [weak self] in
            self?.onContext?(context)
        }
    }

    // MARK: WCSessionDelegate

    func session(
        _ session: WCSession,
        activationDidCompleteWith activationState: WCSessionActivationState,
        error: Error?
    ) {
        guard activationState == .activated else { return }
        // Wat de iPhone stuurde terwijl de Watch-app niet draaide.
        deliver(session.receivedApplicationContext)
        requestCredentials()
    }

    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        deliver(applicationContext)
    }
}
