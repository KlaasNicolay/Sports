import OpbouwKit
import SwiftUI

/// Kort overzicht na het afronden.
struct SummaryView: View {
    @EnvironmentObject private var model: AppModel
    let summary: FinishedSummary

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                Text(summary.name)
                    .font(.headline)

                row("Duur", Format.duration(summary.durationSec))
                if let heartRate = summary.averageHeartRate {
                    row("Gem. hartslag", "\(heartRate) sl/min")
                }
                if let kcal = summary.kcal {
                    row("Calorieën", "\(kcal) kcal")
                }
                if summary.setCount > 0 {
                    row("Sets", "\(summary.setCount)")
                }
                if summary.prCount > 0 {
                    row("PR's", "\(summary.prCount)")
                }

                Text(deliveryText)
                    .font(.footnote)
                    .foregroundStyle(.secondary)

                Button("Klaar") {
                    model.summary = nil
                }
                .buttonStyle(.borderedProminent)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private var deliveryText: String {
        switch summary.delivery {
        case .saved: return "Opgeslagen"
        case .queued: return "Wordt verstuurd zodra er verbinding is"
        case .rejected: return "Niet opgeslagen in Exposure. De training staat wel in Gezondheid."
        }
    }

    private func row(_ label: String, _ value: String) -> some View {
        HStack {
            Text(label)
                .foregroundStyle(.secondary)
            Spacer()
            Text(value)
                .monospacedDigit()
        }
        .font(.body)
    }
}
