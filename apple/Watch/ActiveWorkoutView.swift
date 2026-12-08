import OpbouwKit
import SwiftUI

/// De lopende training: veeg tussen bediening, loggen en meetwaarden.
struct ActiveWorkoutView: View {
    @EnvironmentObject private var model: AppModel
    @State private var page = Page.log

    enum Page: Hashable {
        case controls, log, metrics
    }

    private var hasSets: Bool {
        !(model.run?.plan.sets.isEmpty ?? true)
    }

    var body: some View {
        TabView(selection: $page) {
            ControlsView()
                .tag(Page.controls)
            if hasSets {
                LogView()
                    .tag(Page.log)
            }
            MetricsView()
                .tag(Page.metrics)
        }
        .onAppear {
            page = hasSets ? .log : .metrics
        }
    }
}

/// Pauzeren, afronden of weggooien.
private struct ControlsView: View {
    @EnvironmentObject private var model: AppModel
    @EnvironmentObject private var health: WorkoutManager
    @State private var confirmDiscard = false

    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                Button {
                    Task { await model.finish() }
                } label: {
                    Label("Afronden", systemImage: "checkmark")
                }
                .buttonStyle(.borderedProminent)
                .tint(.green)

                if health.healthAvailable {
                    Button {
                        health.togglePause()
                    } label: {
                        Label(
                            health.isPaused ? "Hervatten" : "Pauze",
                            systemImage: health.isPaused ? "play.fill" : "pause.fill"
                        )
                    }
                }

                Button(role: .destructive) {
                    confirmDiscard = true
                } label: {
                    Label("Weggooien", systemImage: "trash")
                }
            }
        }
        .confirmationDialog("Training weggooien?", isPresented: $confirmDiscard) {
            Button("Weggooien", role: .destructive) {
                model.discard()
            }
            Button("Annuleren", role: .cancel) {}
        }
    }
}

/// Tijd, hartslag en calorieën, live uit Apple Health.
private struct MetricsView: View {
    @EnvironmentObject private var model: AppModel
    @EnvironmentObject private var health: WorkoutManager

    private var heartRateText: String {
        health.heartRate > 0 ? "\(Int(health.heartRate.rounded()))" : "--"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(Format.duration(Int(health.elapsed)))
                .font(.system(.title, design: .rounded).monospacedDigit())
                .foregroundStyle(.yellow)

            if health.healthAvailable {
                Label("\(heartRateText) sl/min", systemImage: "heart.fill")
                Label("\(Int(health.activeEnergy.rounded())) kcal", systemImage: "flame.fill")
            } else {
                Text("Geen hartslag: Exposure heeft geen toegang tot Gezondheid.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }

            if health.isPaused {
                Text("Gepauzeerd")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }

            if let run = model.run, !run.plan.sets.isEmpty {
                Text("\(run.logged.count) van \(run.plan.sets.count) sets")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 4)
    }
}

/// De set die aan de beurt is, of de afsluiting als alles gedaan is.
private struct LogView: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        if let run = model.run, let planned = run.current {
            SetEntryView(planned: planned, initial: run.suggestedValues(), canGoBack: run.canGoBack)
                // Elke set krijgt een vers scherm met zijn eigen startwaarden.
                .id(planned.id)
        } else {
            VStack(spacing: 8) {
                Image(systemName: "checkmark.circle.fill")
                    .font(.title)
                    .foregroundStyle(.green)
                Text("Alle sets gedaan")
                    .font(.headline)
                Button("Afronden") {
                    Task { await model.finish() }
                }
                .buttonStyle(.borderedProminent)
                .tint(.green)
                Button("Vorige set") {
                    model.back()
                }
                .font(.footnote)
            }
        }
    }
}
