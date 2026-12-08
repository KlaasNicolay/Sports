import OpbouwKit
import SwiftUI

/// De trainingen uit de app, per programma. Tik om te starten.
struct WorkoutListView: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        List {
            if let message = model.loadError {
                Text(message)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }

            Section {
                Button {
                    start(WorkoutPlan.free())
                } label: {
                    Label("Vrije training", systemImage: "stopwatch")
                }
            }

            if let library = model.library {
                ForEach(library.groups) { group in
                    Section(group.title) {
                        ForEach(group.workouts) { workout in
                            WorkoutRow(plan: library.plan(for: workout)) { plan in
                                start(plan)
                            }
                        }
                    }
                }
                if library.workouts.isEmpty {
                    Text("Nog geen trainingen. Bouw er een in de app op je iPhone of op het web.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
            } else if model.isLoading {
                ProgressView()
            }

            if model.pendingCount > 0 {
                Section {
                    Text("\(model.pendingCount) nog niet verstuurd")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                    Button("Nu versturen") {
                        Task { await model.flushPending() }
                    }
                }
            }
        }
        .navigationTitle("Exposure")
        .task {
            await model.refresh()
        }
    }

    private func start(_ plan: WorkoutPlan) {
        Task { await model.start(plan) }
    }
}

private struct WorkoutRow: View {
    let plan: WorkoutPlan
    let onStart: (WorkoutPlan) -> Void

    private var subtitle: String {
        if plan.sets.isEmpty { return "Geen sets" }
        let exercises = plan.exerciseCount == 1 ? "1 oefening" : "\(plan.exerciseCount) oefeningen"
        let sets = plan.sets.count == 1 ? "1 set" : "\(plan.sets.count) sets"
        return "\(exercises) · \(sets)"
    }

    var body: some View {
        Button {
            onStart(plan)
        } label: {
            VStack(alignment: .leading, spacing: 2) {
                Text(plan.name)
                Text(subtitle)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
        }
    }
}
