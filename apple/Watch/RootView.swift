import OpbouwKit
import SwiftUI

/// Kiest het scherm bij de toestand van de app. Een lopende training gaat
/// altijd voor, ook als de koppeling met de iPhone intussen wegvalt.
struct RootView: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        if model.isSaving {
            ProgressView("Opslaan…")
        } else if let summary = model.summary {
            SummaryView(summary: summary)
        } else if model.run != nil {
            ActiveWorkoutView()
        } else if model.isStarting {
            ProgressView("Starten…")
        } else if model.credentials == nil {
            PairingView()
        } else {
            NavigationStack {
                WorkoutListView()
            }
        }
    }
}

/// Zonder token kan de Watch niets ophalen; inloggen gebeurt op de iPhone.
struct PairingView: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        ScrollView {
            VStack(spacing: 10) {
                Image(systemName: "iphone")
                    .font(.title2)
                    .foregroundStyle(.secondary)
                Text("Open Exposure op je iPhone en log in")
                    .font(.headline)
                    .multilineTextAlignment(.center)
                Text("Je trainingen verschijnen daarna hier.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                Button("Opnieuw proberen") {
                    model.requestCredentials()
                }
            }
            .padding(.horizontal, 4)
        }
    }
}
