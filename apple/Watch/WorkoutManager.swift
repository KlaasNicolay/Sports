import Foundation
import HealthKit

/// Wat er aan het eind van een training uit Apple Health komt.
struct WorkoutResult {
    var startedAt: Date
    var endedAt: Date
    var durationSec: Int
    var averageHeartRate: Double?
    var maxHeartRate: Double?
    var activeEnergy: Double?
}

/// Start en stopt de training in Apple Health en houdt hartslag, calorieën en
/// tijd live bij. Opgezet zoals Apple's voorbeeld voor workout-apps.
///
/// Lukt het starten in Health niet (geen toestemming, simulator), dan loopt de
/// training door zonder hartslag: sets loggen moet altijd kunnen.
final class WorkoutManager: NSObject, ObservableObject {
    private let healthStore = HKHealthStore()
    private var session: HKWorkoutSession?
    private var builder: HKLiveWorkoutBuilder?
    private var timer: Timer?

    @Published var isActive = false
    @Published var isPaused = false
    /// `false` als de training zonder Apple Health loopt.
    @Published var healthAvailable = false
    @Published var startDate: Date?
    @Published var elapsed: TimeInterval = 0
    @Published var heartRate: Double = 0
    @Published var averageHeartRate: Double = 0
    @Published var maxHeartRate: Double = 0
    @Published var activeEnergy: Double = 0

    private func requestAuthorization() async -> Bool {
        guard HKHealthStore.isHealthDataAvailable(),
              let heartRate = HKObjectType.quantityType(forIdentifier: .heartRate),
              let energy = HKObjectType.quantityType(forIdentifier: .activeEnergyBurned)
        else { return false }
        let share: Set<HKSampleType> = [HKObjectType.workoutType()]
        let read: Set<HKObjectType> = [heartRate, energy, HKObjectType.workoutType()]
        do {
            try await healthStore.requestAuthorization(toShare: share, read: read)
            return true
        } catch {
            return false
        }
    }

    @MainActor
    func begin() async {
        reset()
        let authorized = await requestAuthorization()
        let start = Date()

        if authorized {
            let configuration = HKWorkoutConfiguration()
            configuration.activityType = .traditionalStrengthTraining
            configuration.locationType = .indoor
            do {
                let session = try HKWorkoutSession(healthStore: healthStore, configuration: configuration)
                let builder = session.associatedWorkoutBuilder()
                session.delegate = self
                builder.delegate = self
                builder.dataSource = HKLiveWorkoutDataSource(
                    healthStore: healthStore,
                    workoutConfiguration: configuration
                )
                session.startActivity(with: start)
                builder.beginCollection(withStart: start) { _, _ in }
                self.session = session
                self.builder = builder
                healthAvailable = true
            } catch {
                healthAvailable = false
            }
        }

        startDate = start
        isActive = true
        startTimer()
    }

    @MainActor
    func togglePause() {
        guard let session = session else { return }
        if isPaused {
            session.resume()
        } else {
            session.pause()
        }
    }

    /// Beëindigt de training en bewaart hem in Apple Health.
    @MainActor
    func end() async -> WorkoutResult {
        stopTimer()
        let endDate = Date()
        var duration = currentElapsed(at: endDate)

        if let session = session, let builder = builder {
            session.end()
            await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
                builder.endCollection(withEnd: endDate) { _, _ in
                    builder.finishWorkout { _, _ in
                        continuation.resume()
                    }
                }
            }
            duration = builder.elapsedTime
        }

        let result = WorkoutResult(
            startedAt: startDate ?? endDate,
            endedAt: endDate,
            durationSec: Int(duration.rounded()),
            averageHeartRate: averageHeartRate > 0 ? averageHeartRate : nil,
            maxHeartRate: maxHeartRate > 0 ? maxHeartRate : nil,
            activeEnergy: activeEnergy > 0 ? activeEnergy : nil
        )
        reset()
        return result
    }

    /// Stopt zonder iets in Apple Health te bewaren.
    @MainActor
    func discard() {
        stopTimer()
        session?.end()
        builder?.discardWorkout()
        reset()
    }

    @MainActor
    private func reset() {
        session = nil
        builder = nil
        isActive = false
        isPaused = false
        healthAvailable = false
        startDate = nil
        elapsed = 0
        heartRate = 0
        averageHeartRate = 0
        maxHeartRate = 0
        activeEnergy = 0
    }

    // MARK: - Tijd

    @MainActor
    private func startTimer() {
        stopTimer()
        timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
            guard let self else { return }
            DispatchQueue.main.async {
                self.elapsed = self.currentElapsed(at: Date())
            }
        }
    }

    @MainActor
    private func stopTimer() {
        timer?.invalidate()
        timer = nil
    }

    /// De tijd van de Health-sessie (zonder pauzes); zonder Health de kloktijd.
    private func currentElapsed(at date: Date) -> TimeInterval {
        if let builder = builder { return builder.elapsedTime }
        if let startDate = startDate { return date.timeIntervalSince(startDate) }
        return 0
    }

    private func update(with statistics: HKStatistics?) {
        guard let statistics else { return }
        let beatsPerMinute = HKUnit.count().unitDivided(by: HKUnit.minute())

        DispatchQueue.main.async {
            switch statistics.quantityType {
            case HKQuantityType.quantityType(forIdentifier: .heartRate):
                self.heartRate = statistics.mostRecentQuantity()?.doubleValue(for: beatsPerMinute) ?? 0
                self.averageHeartRate = statistics.averageQuantity()?.doubleValue(for: beatsPerMinute) ?? 0
                self.maxHeartRate = statistics.maximumQuantity()?.doubleValue(for: beatsPerMinute) ?? 0
            case HKQuantityType.quantityType(forIdentifier: .activeEnergyBurned):
                self.activeEnergy = statistics.sumQuantity()?.doubleValue(for: HKUnit.kilocalorie()) ?? 0
            default:
                break
            }
        }
    }
}

extension WorkoutManager: HKWorkoutSessionDelegate {
    func workoutSession(
        _ workoutSession: HKWorkoutSession,
        didChangeTo toState: HKWorkoutSessionState,
        from fromState: HKWorkoutSessionState,
        date: Date
    ) {
        DispatchQueue.main.async {
            self.isPaused = toState == .paused
        }
    }

    func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {}
}

extension WorkoutManager: HKLiveWorkoutBuilderDelegate {
    func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {}

    func workoutBuilder(_ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>) {
        for type in collectedTypes {
            guard let quantityType = type as? HKQuantityType else { continue }
            update(with: workoutBuilder.statistics(for: quantityType))
        }
    }
}
