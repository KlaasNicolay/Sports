import Combine
import OpbouwKit
import SwiftUI
import WatchKit

/// Eén set loggen: het doel staat klaar, pas aan wat anders ging en tik op Klaar.
/// Tik op een waarde en draai aan de Digital Crown om hem te veranderen.
struct SetEntryView: View {
    @EnvironmentObject private var model: AppModel

    let planned: PlannedSet
    let canGoBack: Bool

    @State private var reps: Int
    @State private var weight: Double
    @State private var seconds: Int
    @State private var timerStart: Date?

    private let tick = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

    init(planned: PlannedSet, initial: SetValues, canGoBack: Bool) {
        self.planned = planned
        self.canGoBack = canGoBack
        _reps = State(initialValue: initial.reps ?? 0)
        _weight = State(initialValue: initial.weightKg ?? 0)
        _seconds = State(initialValue: initial.timeSec ?? 0)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                header

                switch planned.measure {
                case .weightReps:
                    repsStepper
                    weightStepper
                case .reps:
                    repsStepper
                case .time:
                    timeControls
                }

                Button("Klaar") {
                    complete()
                }
                .buttonStyle(.borderedProminent)
                .tint(.green)

                HStack {
                    if canGoBack {
                        Button("Vorige") {
                            model.back()
                        }
                    }
                    Button("Sla over") {
                        model.skip()
                    }
                }
                .font(.footnote)
            }
        }
        .onReceive(tick) { now in
            updateTimer(at: now)
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("\(planned.blockType.label) · Set \(planned.setIndex + 1) van \(planned.setCount)")
                .font(.caption2)
                .foregroundStyle(.secondary)
            Text(planned.exerciseName)
                .font(.headline)
            Text("Doel: \(Format.target(planned))")
                .font(.footnote)
                .foregroundStyle(.secondary)
            if !planned.blockNote.isEmpty {
                Text(planned.blockNote)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
        }
    }

    private var repsStepper: some View {
        Stepper(value: $reps, in: 0...999, step: 1) {
            Text("\(reps) herh.")
                .monospacedDigit()
        }
    }

    private var weightStepper: some View {
        Stepper(value: $weight, in: 0...500, step: 2.5) {
            Text("\(Format.weight(weight)) kg")
                .monospacedDigit()
        }
    }

    private var timeControls: some View {
        VStack(alignment: .leading, spacing: 6) {
            if timerStart == nil {
                Stepper(value: $seconds, in: 0...7200, step: 5) {
                    Text(Format.duration(seconds))
                        .monospacedDigit()
                }
            } else {
                Text(Format.duration(seconds))
                    .font(.system(.title2, design: .rounded).monospacedDigit())
            }
            Button(timerStart == nil ? "Start timer" : "Stop") {
                toggleTimer()
            }
        }
    }

    // MARK: - Acties

    private func toggleTimer() {
        if timerStart == nil {
            seconds = 0
            timerStart = Date()
        } else {
            timerStart = nil
        }
    }

    /// Telt op vanaf nul; een tik op de pols zodra het doel gehaald is.
    private func updateTimer(at now: Date) {
        guard let timerStart = timerStart else { return }
        let elapsed = max(0, Int(now.timeIntervalSince(timerStart)))
        let target = planned.target.timeSec ?? 0
        if target > 0, seconds < target, elapsed >= target {
            WKInterfaceDevice.current().play(.success)
        }
        seconds = elapsed
    }

    private func complete() {
        timerStart = nil
        switch planned.measure {
        case .weightReps:
            model.complete(SetValues(reps: reps, weightKg: weight > 0 ? weight : nil))
        case .reps:
            model.complete(SetValues(reps: reps))
        case .time:
            model.complete(SetValues(timeSec: seconds))
        }
    }
}
