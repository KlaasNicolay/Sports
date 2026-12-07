import Foundation

/// Bewaart één Codable-waarde als JSON-bestand.
public struct DiskStore<Value: Codable> {
    public let url: URL

    public init(directory: URL, name: String) {
        self.url = directory.appendingPathComponent(name)
    }

    public func load() -> Value? {
        guard let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(Value.self, from: data)
    }

    public func save(_ value: Value) throws {
        try FileManager.default.createDirectory(
            at: url.deletingLastPathComponent(),
            withIntermediateDirectories: true
        )
        try JSONEncoder().encode(value).write(to: url, options: .atomic)
    }

    public func clear() {
        try? FileManager.default.removeItem(at: url)
    }
}

/// Trainingen en oefeningen zoals de Watch ze lokaal bewaart, zodat de lijst
/// ook zonder verbinding werkt.
public struct Library: Codable, Hashable, Sendable {
    public var programs: [Program]
    public var workouts: [Workout]
    public var exercises: [Exercise]

    public init(programs: [Program], workouts: [Workout], exercises: [Exercise]) {
        self.programs = programs
        self.workouts = workouts
        self.exercises = exercises
    }

    public struct Group: Identifiable, Hashable, Sendable {
        public let id: String
        public let title: String
        public let workouts: [Workout]
    }

    /// Trainingen per programma, in de volgorde van de app; losse trainingen
    /// achteraan. Programma's zonder trainingen vallen weg.
    public var groups: [Group] {
        func byPosition(_ list: [Workout]) -> [Workout] {
            list.sorted { $0.position < $1.position }
        }
        var result: [Group] = []
        for program in programs.sorted(by: { $0.position < $1.position }) {
            let own = byPosition(workouts.filter { $0.programId == program.id })
            if !own.isEmpty {
                result.append(Group(id: program.id, title: program.name, workouts: own))
            }
        }
        let known = Set(programs.map { $0.id })
        let loose = byPosition(workouts.filter { workout in
            guard let programId = workout.programId else { return true }
            return !known.contains(programId)
        })
        if !loose.isEmpty {
            result.append(Group(id: "los", title: "Losse trainingen", workouts: loose))
        }
        return result
    }

    public func plan(for workout: Workout) -> WorkoutPlan {
        WorkoutPlan(workout: workout, exercises: exercises)
    }
}

public struct PendingUpload: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public let input: SessionInput
    public let createdAt: Date

    public init(id: String, input: SessionInput, createdAt: Date = Date()) {
        self.id = id
        self.input = input
        self.createdAt = createdAt
    }
}

/// Wachtrij op schijf voor sessies die nog niet bij de server zijn aangekomen.
/// Opnieuw sturen is veilig: `PUT /api/sessions/:id` overschrijft op id.
public final class PendingUploads {
    private let store: DiskStore<[PendingUpload]>

    public init(directory: URL) {
        store = DiskStore(directory: directory, name: "pending-uploads.json")
    }

    public func all() -> [PendingUpload] {
        store.load() ?? []
    }

    public func add(id: String, input: SessionInput) throws {
        var items = all().filter { $0.id != id }
        items.append(PendingUpload(id: id, input: input))
        try store.save(items)
    }

    public func remove(id: String) throws {
        try store.save(all().filter { $0.id != id })
    }

    /// Probeert alles te versturen en geeft terug hoeveel er gelukt zijn.
    /// Wat mislukt blijft staan voor de volgende keer; alleen een sessie die
    /// de server definitief afwijst (bv. ongeldige data) wordt weggehaald,
    /// zodat die niet eeuwig opnieuw wordt geprobeerd.
    @discardableResult
    public func flush(_ upload: (String, SessionInput) async throws -> Void) async -> Int {
        var succeeded = 0
        for item in all() {
            do {
                try await upload(item.id, item.input)
                succeeded += 1
                try? remove(id: item.id)
            } catch let error as APIError where error.isPermanent {
                try? remove(id: item.id)
            } catch {
                continue
            }
        }
        return succeeded
    }
}
