import Foundation
import HealthKit

struct HealthSummary {
    var averageHeartRate: Double?
    var maxHeartRate: Double?
    var activeEnergy: Double?
}

/// Leest hartslag en actieve energie uit Apple Health over een tijdvak.
final class HealthReader {
    private let store = HKHealthStore()

    private var heartRateType: HKQuantityType? { HKObjectType.quantityType(forIdentifier: .heartRate) }
    private var energyType: HKQuantityType? { HKObjectType.quantityType(forIdentifier: .activeEnergyBurned) }

    /// Vraagt leestoegang. iOS toont het toestemmingsscherm alleen de eerste keer.
    /// Geeft `false` terug als Gezondheid op dit toestel niet beschikbaar is.
    func requestAccess() async -> Bool {
        guard HKHealthStore.isHealthDataAvailable(),
              let heartRateType = heartRateType,
              let energyType = energyType
        else { return false }
        let read: Set<HKObjectType> = [heartRateType, energyType, HKObjectType.workoutType()]
        let share: Set<HKSampleType> = []
        do {
            try await store.requestAuthorization(toShare: share, read: read)
            return true
        } catch {
            return false
        }
    }

    /// Velden blijven leeg als er in het tijdvak geen metingen zijn, of als de
    /// gebruiker geen leestoegang heeft gegeven (HealthKit maakt daartussen
    /// bewust geen onderscheid).
    func summary(from start: Date, to end: Date) async -> HealthSummary {
        var summary = HealthSummary()
        let beatsPerMinute = HKUnit.count().unitDivided(by: HKUnit.minute())

        if let heartRateType = heartRateType,
           let stats = await statistics(heartRateType, options: [.discreteAverage, .discreteMax], from: start, to: end) {
            summary.averageHeartRate = stats.averageQuantity()?.doubleValue(for: beatsPerMinute)
            summary.maxHeartRate = stats.maximumQuantity()?.doubleValue(for: beatsPerMinute)
        }
        if let energyType = energyType,
           let stats = await statistics(energyType, options: .cumulativeSum, from: start, to: end) {
            summary.activeEnergy = stats.sumQuantity()?.doubleValue(for: HKUnit.kilocalorie())
        }
        return summary
    }

    private func statistics(
        _ type: HKQuantityType,
        options: HKStatisticsOptions,
        from start: Date,
        to end: Date
    ) async -> HKStatistics? {
        await withCheckedContinuation { (continuation: CheckedContinuation<HKStatistics?, Never>) in
            let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: [])
            let query = HKStatisticsQuery(
                quantityType: type,
                quantitySamplePredicate: predicate,
                options: options
            ) { _, statistics, _ in
                // Bij een fout (meestal: geen data in dit tijdvak) is `statistics` nil.
                continuation.resume(returning: statistics)
            }
            store.execute(query)
        }
    }
}
