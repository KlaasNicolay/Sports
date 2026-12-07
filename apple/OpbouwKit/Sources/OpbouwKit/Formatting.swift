import Foundation

/// Datums gaan als ISO 8601-tekst over de lijn, net als in de webapp.
public enum ISO8601 {
    public static func string(from date: Date) -> String {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter.string(from: date)
    }

    public static func date(from string: String) -> Date? {
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = fractional.date(from: string) { return date }
        let plain = ISO8601DateFormatter()
        plain.formatOptions = [.withInternetDateTime]
        return plain.date(from: string)
    }
}

public enum Format {
    /// "80", "82,5" — met een komma, zoals in de rest van de app.
    public static func weight(_ kg: Double) -> String {
        let rounded = (kg * 100).rounded() / 100
        if rounded == rounded.rounded() { return String(Int(rounded)) }
        return String(rounded).replacingOccurrences(of: ".", with: ",")
    }

    /// "0:45", "12:05", "1:02:03".
    public static func duration(_ seconds: Int) -> String {
        let total = max(0, seconds)
        let hours = total / 3600
        let minutes = (total % 3600) / 60
        let secs = total % 60
        func two(_ n: Int) -> String { n < 10 ? "0\(n)" : "\(n)" }
        if hours > 0 { return "\(hours):\(two(minutes)):\(two(secs))" }
        return "\(minutes):\(two(secs))"
    }

    /// "5 × 80 kg", "12 herh.", "0:30"; een streepje als er niets is ingevuld.
    public static func values(_ values: SetValues, measure: Measure) -> String {
        switch measure {
        case .weightReps:
            let reps = values.reps ?? 0
            let weight = values.weightKg ?? 0
            if reps > 0 && weight > 0 { return "\(reps) × \(Format.weight(weight)) kg" }
            if reps > 0 { return "\(reps) herh." }
            if weight > 0 { return "\(Format.weight(weight)) kg" }
            return "–"
        case .reps:
            guard let reps = values.reps, reps > 0 else { return "–" }
            return "\(reps) herh."
        case .time:
            guard let seconds = values.timeSec, seconds > 0 else { return "–" }
            return duration(seconds)
        }
    }

    public static func target(_ planned: PlannedSet) -> String {
        values(planned.target, measure: planned.measure)
    }
}
