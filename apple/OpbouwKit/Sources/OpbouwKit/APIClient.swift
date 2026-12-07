import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

public enum APIError: Error, Equatable, LocalizedError {
    /// Het token is verlopen of ingetrokken.
    case unauthorized
    case server(status: Int, message: String)
    case invalidResponse

    public var errorDescription: String? {
        switch self {
        case .unauthorized: return "Niet ingelogd"
        case .server(_, let message): return message
        case .invalidResponse: return "Onverwacht antwoord van de server"
        }
    }

    /// Bij deze fouten heeft opnieuw proberen geen zin.
    public var isPermanent: Bool {
        switch self {
        case .server(let status, _): return status == 400 || status == 404 || status == 413
        case .unauthorized, .invalidResponse: return false
        }
    }
}

private struct MeResponse: Decodable { let user: Me }
private struct ExercisesResponse: Decodable { let exercises: [Exercise] }
private struct SessionResponse: Decodable { let session: SavedSession }
private struct FailureResponse: Decodable { let error: String }

/// Praat met de Opbouw-API met een Bearer-token (zie worker/src/auth.ts).
public struct APIClient {
    public let baseURL: URL
    public let token: String
    private let session: URLSession

    public init(baseURL: URL, token: String, session: URLSession = .shared) {
        self.baseURL = baseURL
        self.token = token
        self.session = session
    }

    // MARK: - Aanroepen

    public func me() async throws -> Me {
        let response: MeResponse = try await send("GET", "/me")
        return response.user
    }

    public func programs() async throws -> ProgramsResponse {
        try await send("GET", "/programs")
    }

    public func exercises() async throws -> [Exercise] {
        let response: ExercisesResponse = try await send("GET", "/exercises")
        return response.exercises
    }

    /// Opnieuw sturen met hetzelfde id is veilig: de server overschrijft de sessie.
    public func saveSession(id: String, input: SessionInput) async throws -> SavedSession {
        let body = try JSONEncoder().encode(input)
        let response: SessionResponse = try await send("PUT", "/sessions/\(id)", body: body)
        return response.session
    }

    public func patchHealth(sessionId: String, patch: HealthPatch) async throws {
        let body = try JSONEncoder().encode(patch)
        let _: SessionResponse = try await send("PATCH", "/sessions/\(sessionId)", body: body)
    }

    // MARK: - Transport

    /// Los van het netwerk te testen.
    public func makeRequest(_ method: String, _ path: String, body: Data? = nil) -> URLRequest {
        var base = baseURL.absoluteString
        while base.hasSuffix("/") { base.removeLast() }
        // `path` bevat alleen vaste segmenten en id's (letters, cijfers, - en _).
        let url = URL(string: base + "/api" + path) ?? baseURL
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.timeoutInterval = 20
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let body {
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        return request
    }

    /// Zet een HTTP-antwoord om in een waarde of een `APIError`.
    public static func decode<T: Decodable>(_ type: T.Type, status: Int, data: Data) throws -> T {
        if status == 401 { throw APIError.unauthorized }
        guard (200..<300).contains(status) else {
            let failure = try? JSONDecoder().decode(FailureResponse.self, from: data)
            let message = failure?.error ?? "Er ging iets mis (\(status))"
            throw APIError.server(status: status, message: message)
        }
        do {
            return try JSONDecoder().decode(T.self, from: data)
        } catch {
            throw APIError.invalidResponse
        }
    }

    private func send<T: Decodable>(_ method: String, _ path: String, body: Data? = nil) async throws -> T {
        let (data, status) = try await perform(makeRequest(method, path, body: body))
        return try APIClient.decode(T.self, status: status, data: data)
    }

    // Met een completion handler in plaats van `data(for:)`, zodat dit ook met
    // FoundationNetworking op Linux werkt.
    private func perform(_ request: URLRequest) async throws -> (Data, Int) {
        try await withCheckedThrowingContinuation { continuation in
            let task = session.dataTask(with: request) { data, response, error in
                if let error {
                    continuation.resume(throwing: error)
                    return
                }
                guard let http = response as? HTTPURLResponse else {
                    continuation.resume(throwing: APIError.invalidResponse)
                    return
                }
                continuation.resume(returning: (data ?? Data(), http.statusCode))
            }
            task.resume()
        }
    }
}
