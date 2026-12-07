import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import OpbouwKit

final class StorageTests: XCTestCase {
    private var directory: URL!

    override func setUp() {
        super.setUp()
        directory = FileManager.default.temporaryDirectory
            .appendingPathComponent("opbouwkit-tests-\(UUID().uuidString)", isDirectory: true)
    }

    override func tearDown() {
        try? FileManager.default.removeItem(at: directory)
        super.tearDown()
    }

    private func input(_ name: String) -> SessionInput {
        SessionInput(
            name: name,
            startedAt: "2026-11-02T18:00:00.000Z",
            endedAt: "2026-11-02T19:00:00.000Z",
            durationSec: 3600,
            source: .watch,
            sets: []
        )
    }

    func testPendingUploadsSurviveANewInstance() throws {
        let queue = PendingUploads(directory: directory)
        XCTAssertTrue(queue.all().isEmpty)
        try queue.add(id: "a", input: input("A"))
        try queue.add(id: "b", input: input("B"))
        // Dezelfde sessie nog eens toevoegen geeft geen dubbele.
        try queue.add(id: "a", input: input("A2"))

        let reopened = PendingUploads(directory: directory)
        XCTAssertEqual(reopened.all().map { $0.id }, ["b", "a"])
        XCTAssertEqual(reopened.all().last?.input.name, "A2")

        try reopened.remove(id: "b")
        XCTAssertEqual(queue.all().map { $0.id }, ["a"])
    }

    func testFlushKeepsWhatFailsAndDropsWhatTheServerRejects() async throws {
        struct Offline: Error {}
        let queue = PendingUploads(directory: directory)
        try queue.add(id: "ok", input: input("Gelukt"))
        try queue.add(id: "offline", input: input("Geen verbinding"))
        try queue.add(id: "ongeldig", input: input("Afgewezen"))

        var attempts: [String] = []
        let succeeded = await queue.flush { id, _ in
            attempts.append(id)
            if id == "offline" { throw Offline() }
            if id == "ongeldig" { throw APIError.server(status: 400, message: "Ongeldige set") }
        }

        XCTAssertEqual(succeeded, 1)
        XCTAssertEqual(attempts, ["ok", "offline", "ongeldig"])
        XCTAssertEqual(queue.all().map { $0.id }, ["offline"])

        // Een verlopen token is niet definitief: de sessie blijft wachten.
        let again = await queue.flush { _, _ in throw APIError.unauthorized }
        XCTAssertEqual(again, 0)
        XCTAssertEqual(queue.all().count, 1)
    }

    func testLibraryGroupsWorkoutsByProgram() throws {
        func workout(_ id: String, program: String?, position: Int) -> Workout {
            Workout(id: id, programId: program, name: id, position: position, blocks: [], updatedAt: "")
        }
        let library = Library(
            programs: [
                Program(id: "p2", name: "Gymnastics", description: "", position: 1, updatedAt: ""),
                Program(id: "p1", name: "Kracht", description: "", position: 0, updatedAt: ""),
                Program(id: "p3", name: "Leeg", description: "", position: 2, updatedAt: ""),
            ],
            workouts: [
                workout("b", program: "p1", position: 1),
                workout("a", program: "p1", position: 0),
                workout("c", program: "p2", position: 0),
                workout("los", program: nil, position: 0),
                workout("wees", program: "bestaat-niet", position: 1),
            ],
            exercises: []
        )

        XCTAssertEqual(library.groups.map { $0.title }, ["Kracht", "Gymnastics", "Losse trainingen"])
        XCTAssertEqual(library.groups[0].workouts.map { $0.id }, ["a", "b"])
        XCTAssertEqual(library.groups[2].workouts.map { $0.id }, ["los", "wees"])

        let store = DiskStore<Library>(directory: directory, name: "library.json")
        XCTAssertNil(store.load())
        try store.save(library)
        XCTAssertEqual(store.load(), library)
        store.clear()
        XCTAssertNil(store.load())
    }

    func testRequestCarriesBearerTokenAndApiPath() throws {
        let client = APIClient(baseURL: try XCTUnwrap(URL(string: "https://opbouw.example.workers.dev/")), token: "abc123")
        let body = Data("{}".utf8)
        let request = client.makeRequest("PUT", "/sessions/1F0E", body: body)

        XCTAssertEqual(request.url?.absoluteString, "https://opbouw.example.workers.dev/api/sessions/1F0E")
        XCTAssertEqual(request.httpMethod, "PUT")
        XCTAssertEqual(request.value(forHTTPHeaderField: "Authorization"), "Bearer abc123")
        XCTAssertEqual(request.value(forHTTPHeaderField: "Content-Type"), "application/json")
        XCTAssertEqual(request.httpBody, body)

        let get = client.makeRequest("GET", "/programs")
        XCTAssertNil(get.httpBody)
        XCTAssertNil(get.value(forHTTPHeaderField: "Content-Type"))
    }

    func testDecodeMapsStatusCodesToErrors() throws {
        let saved = try APIClient.decode(SavedSession.self, status: 201, data: Data("{\"id\":\"s1\",\"prs\":[]}".utf8))
        XCTAssertEqual(saved.id, "s1")

        XCTAssertThrowsError(try APIClient.decode(SavedSession.self, status: 401, data: Data())) { error in
            XCTAssertEqual(error as? APIError, .unauthorized)
        }
        XCTAssertThrowsError(
            try APIClient.decode(SavedSession.self, status: 400, data: Data("{\"error\":\"Naam ontbreekt\"}".utf8))
        ) { error in
            XCTAssertEqual(error as? APIError, .server(status: 400, message: "Naam ontbreekt"))
            XCTAssertEqual((error as? APIError)?.isPermanent, true)
        }
        XCTAssertThrowsError(try APIClient.decode(SavedSession.self, status: 200, data: Data("geen json".utf8))) { error in
            XCTAssertEqual(error as? APIError, .invalidResponse)
        }
        XCTAssertEqual(APIError.server(status: 503, message: "").isPermanent, false)
    }

    func testIso8601RoundTripAndWebFormat() throws {
        // Zo stuurt de webapp datums (Date.toISOString()).
        let date = try XCTUnwrap(ISO8601.date(from: "2026-11-02T18:00:00.123Z"))
        let plain = try XCTUnwrap(ISO8601.date(from: "2026-11-02T18:00:00Z"))
        XCTAssertEqual(date.timeIntervalSince(plain), 0.123, accuracy: 0.002)

        let text = ISO8601.string(from: plain)
        XCTAssertEqual(text, "2026-11-02T18:00:00.000Z")
        let again = try XCTUnwrap(ISO8601.date(from: text))
        XCTAssertEqual(again.timeIntervalSince(plain), 0, accuracy: 0.002)
        XCTAssertNil(ISO8601.date(from: "gisteren"))
    }
}
