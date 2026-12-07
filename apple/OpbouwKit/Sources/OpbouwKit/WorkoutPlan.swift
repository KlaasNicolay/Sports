import Foundation

/// Eén geplande set uit een training, met alles wat het logscherm moet tonen.
public struct PlannedSet: Identifiable, Hashable, Sendable {
    /// Volgnummer binnen de hele training.
    public let id: Int
    public let exerciseId: String
    public let exerciseName: String
    public let measure: Measure
    public let blockType: BlockType
    public let blockNote: String
    /// Volgorde van de oefening binnen de training.
    public let position: Int
    public let setIndex: Int
    /// Aantal sets van deze oefening.
    public let setCount: Int
    public let target: SetValues

    public init(
        id: Int,
        exerciseId: String,
        exerciseName: String,
        measure: Measure,
        blockType: BlockType,
        blockNote: String = "",
        position: Int,
        setIndex: Int,
        setCount: Int,
        target: SetValues
    ) {
        self.id = id
        self.exerciseId = exerciseId
        self.exerciseName = exerciseName
        self.measure = measure
        self.blockType = blockType
        self.blockNote = blockNote
        self.position = position
        self.setIndex = setIndex
        self.setCount = setCount
        self.target = target
    }

    /// Maakt van ingevulde waarden een gelogde set. Alleen de velden die bij
    /// de meting van de oefening horen gaan mee.
    public func logged(_ values: SetValues) -> LoggedSet {
        var entry = LoggedSet(exerciseId: exerciseId, blockType: blockType, position: position, setIndex: setIndex)
        switch measure {
        case .weightReps:
            entry.reps = values.reps
            entry.weightKg = values.weightKg
        case .reps:
            entry.reps = values.reps
        case .time:
            entry.timeSec = values.timeSec
        }
        return entry
    }
}

/// Een training, platgeslagen tot de sets in de volgorde waarin je ze doet.
public struct WorkoutPlan: Hashable, Sendable {
    public let workoutId: String?
    public let name: String
    public let sets: [PlannedSet]

    public init(workoutId: String?, name: String, sets: [PlannedSet]) {
        self.workoutId = workoutId
        self.name = name
        self.sets = sets
    }

    /// Oefeningen die niet (meer) in `exercises` staan worden overgeslagen:
    /// zonder naam en meting valt er niets te loggen.
    public init(workout: Workout, exercises: [Exercise]) {
        var byId: [String: Exercise] = [:]
        for exercise in exercises { byId[exercise.id] = exercise }

        var sets: [PlannedSet] = []
        var position = 0
        for block in workout.blocks {
            for item in block.items {
                guard let exercise = byId[item.exerciseId], !item.sets.isEmpty else { continue }
                for (index, target) in item.sets.enumerated() {
                    sets.append(
                        PlannedSet(
                            id: sets.count,
                            exerciseId: exercise.id,
                            exerciseName: exercise.name,
                            measure: exercise.measure,
                            blockType: block.type,
                            blockNote: block.note ?? "",
                            position: position,
                            setIndex: index,
                            setCount: item.sets.count,
                            target: target
                        )
                    )
                }
                position += 1
            }
        }
        self.init(workoutId: workout.id, name: workout.name, sets: sets)
    }

    /// Een training zonder sets: alleen tijd, hartslag en calorieën.
    public static func free(name: String = "Vrije training") -> WorkoutPlan {
        WorkoutPlan(workoutId: nil, name: name, sets: [])
    }

    public var exerciseCount: Int {
        Set(sets.map { $0.position }).count
    }
}

/// De voortgang door een training: welke set aan de beurt is en wat er gelogd is.
public struct WorkoutRun: Hashable, Sendable {
    public let plan: WorkoutPlan
    public private(set) var index: Int = 0
    public private(set) var logged: [LoggedSet] = []

    public init(plan: WorkoutPlan) {
        self.plan = plan
    }

    public var current: PlannedSet? {
        index < plan.sets.count ? plan.sets[index] : nil
    }

    public var isFinished: Bool { index >= plan.sets.count }
    public var canGoBack: Bool { index > 0 }

    /// Waarden om het logscherm mee voor te vullen: het doel, maar met het
    /// gewicht van de vorige set van dezelfde oefening als dat is aangepast.
    public func suggestedValues() -> SetValues {
        guard let current = current else { return SetValues() }
        var values = current.target
        if current.measure == .weightReps,
           let previous = logged.last(where: { $0.position == current.position }),
           let weight = previous.weightKg {
            values.weightKg = weight
        }
        return values
    }

    public mutating func complete(_ values: SetValues) {
        guard let current = current else { return }
        logged.append(current.logged(values))
        index += 1
    }

    public mutating func skip() {
        guard !isFinished else { return }
        index += 1
    }

    /// Terug naar de vorige set; was die afgevinkt, dan vervalt dat resultaat.
    public mutating func back() {
        guard index > 0 else { return }
        index -= 1
        let undone = plan.sets[index]
        logged.removeAll { $0.position == undone.position && $0.setIndex == undone.setIndex }
    }
}

public enum SessionBuilder {
    /// Hartslag en calorieën binnen de grenzen die de API accepteert; alles
    /// daarbuiten (ook nul: geen meting) wordt weggelaten.
    public static func health(avgHr: Double?, maxHr: Double?, kcal: Double?) -> HealthPatch {
        func heartRate(_ value: Double?) -> Int? {
            guard let value, value.isFinite else { return nil }
            let rounded = Int(value.rounded())
            return (20...260).contains(rounded) ? rounded : nil
        }
        var energy: Int?
        if let kcal, kcal.isFinite {
            let rounded = Int(kcal.rounded())
            if (1...20_000).contains(rounded) { energy = rounded }
        }
        return HealthPatch(avgHr: heartRate(avgHr), maxHr: heartRate(maxHr), kcal: energy)
    }

    /// Bouwt de body voor `PUT /api/sessions/:id`. Zonder `visibility` gebruikt
    /// de server de standaard van de gebruiker.
    public static func makeInput(
        plan: WorkoutPlan,
        logged: [LoggedSet],
        startedAt: Date,
        endedAt: Date,
        activeDurationSec: Int? = nil,
        avgHr: Double? = nil,
        maxHr: Double? = nil,
        kcal: Double? = nil,
        source: Source,
        visibility: Visibility? = nil
    ) -> SessionInput {
        let end = max(endedAt, startedAt)
        let wallClock = Int(end.timeIntervalSince(startedAt).rounded())
        let duration = min(max(activeDurationSec ?? wallClock, 0), 86_400)
        let health = SessionBuilder.health(avgHr: avgHr, maxHr: maxHr, kcal: kcal)

        // Overgeslagen sets laten gaten achter; nummer de sets per oefening opnieuw.
        let ordered = logged.sorted { ($0.position, $0.setIndex) < ($1.position, $1.setIndex) }
        var nextIndex: [Int: Int] = [:]
        var sets: [LoggedSet] = []
        for original in ordered {
            var entry = original
            let index = nextIndex[entry.position] ?? 0
            entry.setIndex = index
            nextIndex[entry.position] = index + 1
            sets.append(entry)
        }

        return SessionInput(
            workoutId: plan.workoutId,
            name: plan.name,
            startedAt: ISO8601.string(from: startedAt),
            endedAt: ISO8601.string(from: end),
            durationSec: duration,
            avgHr: health.avgHr,
            maxHr: health.maxHr,
            kcal: health.kcal,
            source: source,
            notes: nil,
            visibility: visibility,
            sets: sets
        )
    }
}
