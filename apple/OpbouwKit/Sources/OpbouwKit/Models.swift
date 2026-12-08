import Foundation

// De modellen volgen shared/types.ts. Een onbekende waarde in een enum (bv.
// een categorie die de server later toevoegt) laat het decoderen niet
// mislukken, maar valt terug op een veilige standaard.

public enum ExerciseCategory: String, Codable, Sendable {
    case gymnastics, bodyweight, barbell, mobility, other

    public init(from decoder: Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        self = ExerciseCategory(rawValue: raw) ?? .other
    }
}

public enum Measure: String, Codable, Sendable {
    case weightReps = "weight_reps"
    case reps
    case time

    public init(from decoder: Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        self = Measure(rawValue: raw) ?? .reps
    }
}

public enum BlockType: String, Codable, CaseIterable, Sendable {
    case warmup, skill, strength, finisher, mobility, conditioning

    public init(from decoder: Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        self = BlockType(rawValue: raw) ?? .strength
    }

    public var label: String {
        switch self {
        case .warmup: return "Warming-up"
        case .skill: return "Skill"
        case .strength: return "Kracht"
        case .finisher: return "Finisher"
        case .mobility: return "Mobiliteit"
        case .conditioning: return "Conditie"
        }
    }
}

public enum Visibility: String, Codable, Sendable {
    case `private`
    case followers
}

public enum Source: String, Codable, Sendable {
    case web, ios, watch
}

public struct Me: Codable, Hashable, Sendable {
    public let id: String
    public var name: String
    public var handle: String
    public var email: String
    public var defaultVisibility: Visibility

    public init(id: String, name: String, handle: String, email: String, defaultVisibility: Visibility) {
        self.id = id
        self.name = name
        self.handle = handle
        self.email = email
        self.defaultVisibility = defaultVisibility
    }
}

public struct Exercise: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public var name: String
    public var category: ExerciseCategory
    public var measure: Measure
    public var custom: Bool

    public init(id: String, name: String, category: ExerciseCategory, measure: Measure, custom: Bool = false) {
        self.id = id
        self.name = name
        self.category = category
        self.measure = measure
        self.custom = custom
    }
}

/// Eén set: het doel in een training of het resultaat in een gelogde sessie.
public struct SetValues: Codable, Hashable, Sendable {
    public var reps: Int?
    public var weightKg: Double?
    public var timeSec: Int?

    public init(reps: Int? = nil, weightKg: Double? = nil, timeSec: Int? = nil) {
        self.reps = reps
        self.weightKg = weightKg
        self.timeSec = timeSec
    }
}

public struct WorkoutItem: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public var exerciseId: String
    public var sets: [SetValues]
    public var note: String?

    public init(id: String, exerciseId: String, sets: [SetValues], note: String? = nil) {
        self.id = id
        self.exerciseId = exerciseId
        self.sets = sets
        self.note = note
    }
}

public struct Block: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public var type: BlockType
    public var note: String?
    /// Hoeveel minuten het blok krijgt; nil als er geen tijd is afgesproken.
    public var minutes: Int?
    public var items: [WorkoutItem]

    public init(id: String, type: BlockType, note: String? = nil, minutes: Int? = nil, items: [WorkoutItem]) {
        self.id = id
        self.type = type
        self.note = note
        self.minutes = minutes
        self.items = items
    }
}

public struct Workout: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public var programId: String?
    public var name: String
    public var position: Int
    public var blocks: [Block]
    public var updatedAt: String

    public init(id: String, programId: String?, name: String, position: Int, blocks: [Block], updatedAt: String) {
        self.id = id
        self.programId = programId
        self.name = name
        self.position = position
        self.blocks = blocks
        self.updatedAt = updatedAt
    }
}

public struct Program: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public var name: String
    public var description: String
    public var position: Int
    public var updatedAt: String

    public init(id: String, name: String, description: String, position: Int, updatedAt: String) {
        self.id = id
        self.name = name
        self.description = description
        self.position = position
        self.updatedAt = updatedAt
    }
}

/// Een afgevinkte set, zoals de API hem verwacht.
public struct LoggedSet: Codable, Hashable, Sendable {
    public var exerciseId: String
    public var blockType: BlockType
    /// Volgorde van de oefening binnen de training.
    public var position: Int
    public var setIndex: Int
    public var reps: Int?
    public var weightKg: Double?
    public var timeSec: Int?

    public init(
        exerciseId: String,
        blockType: BlockType,
        position: Int,
        setIndex: Int,
        reps: Int? = nil,
        weightKg: Double? = nil,
        timeSec: Int? = nil
    ) {
        self.exerciseId = exerciseId
        self.blockType = blockType
        self.position = position
        self.setIndex = setIndex
        self.reps = reps
        self.weightKg = weightKg
        self.timeSec = timeSec
    }
}

/// De body van `PUT /api/sessions/:id`. Velden die nil zijn worden niet
/// meegestuurd; zonder `visibility` kiest de server de standaard van de gebruiker.
public struct SessionInput: Codable, Hashable, Sendable {
    public var workoutId: String?
    public var name: String
    public var startedAt: String
    public var endedAt: String
    public var durationSec: Int
    public var avgHr: Int?
    public var maxHr: Int?
    public var kcal: Int?
    public var source: Source
    public var notes: String?
    public var visibility: Visibility?
    public var sets: [LoggedSet]

    public init(
        workoutId: String? = nil,
        name: String,
        startedAt: String,
        endedAt: String,
        durationSec: Int,
        avgHr: Int? = nil,
        maxHr: Int? = nil,
        kcal: Int? = nil,
        source: Source,
        notes: String? = nil,
        visibility: Visibility? = nil,
        sets: [LoggedSet]
    ) {
        self.workoutId = workoutId
        self.name = name
        self.startedAt = startedAt
        self.endedAt = endedAt
        self.durationSec = durationSec
        self.avgHr = avgHr
        self.maxHr = maxHr
        self.kcal = kcal
        self.source = source
        self.notes = notes
        self.visibility = visibility
        self.sets = sets
    }
}

public struct PersonalRecord: Codable, Hashable, Sendable {
    public let exerciseId: String
    public let exerciseName: String
    public let kind: String
    public let value: Double
    public let previous: Double
}

/// Het deel van het antwoord op het opslaan van een sessie dat de apps gebruiken.
public struct SavedSession: Codable, Hashable, Sendable {
    public let id: String
    public let prs: [PersonalRecord]
}

/// Het antwoord van `GET /api/programs`.
public struct ProgramsResponse: Codable, Hashable, Sendable {
    public var programs: [Program]
    public var workouts: [Workout]

    public init(programs: [Program], workouts: [Workout]) {
        self.programs = programs
        self.workouts = workouts
    }
}

/// Hartslag en calorieën die achteraf bij een sessie worden gezet.
public struct HealthPatch: Codable, Hashable, Sendable {
    public var avgHr: Int?
    public var maxHr: Int?
    public var kcal: Int?

    public init(avgHr: Int? = nil, maxHr: Int? = nil, kcal: Int? = nil) {
        self.avgHr = avgHr
        self.maxHr = maxHr
        self.kcal = kcal
    }

    public var isEmpty: Bool { avgHr == nil && maxHr == nil && kcal == nil }
}

/// Token en gebruiker die de iPhone bewaart en aan de Watch doorgeeft.
public struct Credentials: Codable, Hashable, Sendable {
    public var token: String
    public var userId: String
    public var baseURL: String?

    public init(token: String, userId: String, baseURL: String? = nil) {
        self.token = token
        self.userId = userId
        self.baseURL = baseURL
    }
}
