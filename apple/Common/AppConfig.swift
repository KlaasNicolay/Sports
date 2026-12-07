import Foundation

/// Instellingen uit Info.plist (gevuld vanuit Config.xcconfig).
enum AppConfig {
    /// Het adres van de Worker waar de API en de webapp op draaien.
    static let baseURL: URL = {
        if let raw = Bundle.main.object(forInfoDictionaryKey: "OpbouwBaseURL") as? String,
           let url = URL(string: raw),
           url.host != nil {
            return url
        }
        return URL(string: "https://opbouw.example.workers.dev")!
    }()
}
