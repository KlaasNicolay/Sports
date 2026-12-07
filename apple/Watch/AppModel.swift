import Foundation
import OpbouwKit
import WatchKit

/// Wat het samenvattingsscherm na een training toont.
struct FinishedSummary {
    var name: String
    var durationSec: Int
    var averageHeartRate: Int?
    var kcal: Int?
    var setCount: Int
    var prCount: Int
    var delivery: Delivery

    enum Delivery {
        /// Bij de server aangekomen.
        case saved
        /// Staat in de wachtrij en wordt later verstuurd.
        case queued
        /// Door de server afgewezen; staat alleen in Apple Health.
        case rejected
    }
}

/// De toestand van de Watch-app: koppeling met de iPhone, de lijst met
/// trainingen, de lopende training en de wachtrij met uploads.
@MainActor
final class AppModel: ObservableObject {
    @Published private(set) var credentials: Credentials?
    @Published private(set) var library: Library?
    @Published private(set) var isLoading = false
    @Published private(set) var loadError: String?
    @Published private(set) var pendingCount = 0
    @Published private(set) var run: WorkoutRun?
    @Published private(set) var isStarting = false
    @Published private(set) var isSaving = false
    @Published var summary: FinishedSummary?

    let health = WorkoutManager()

    private let phone = PhoneLink()
    private let tokens = TokenStore()
    private let libraryStore: DiskStore<Library>
    private let pending: PendingUploads
    private var sessionId = ""
    /// Een token dat de server heeft geweigerd; negeren als de iPhone het opnieuw stuurt.
    private var rejectedToken: String?

    init() {
        let directory = FileManager.default
            .urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Opbouw", isDirectory: true)
        libraryStore = DiskStore(directory: directory, name: "library.json")
        pending = PendingUploads(directory: directory)

        credentials = tokens.load()
        library = libraryStore.load()
        pendingCount = pending.all().count

        phone.onContext = { [weak self] context in
            self?.apply(context)
        }
        phone.activate()
    }

    private var client: APIClient? {
        guard let credentials = credentials else { return nil }
        let base = credentials.baseURL.flatMap { URL(string: $0) } ?? AppConfig.baseURL
        return APIClient(baseURL: base, token: credentials.token)
    }

    // MARK: - Koppeling met de iPhone

    func requestCredentials() {
        phone.requestCredentials()
    }

    private func apply(_ context: [String: Any]) {
        if let token = context["token"] as? String, !token.isEmpty,
           let userId = context["userId"] as? String {
            guard token != rejectedToken, token != credentials?.token else { return }
            if let current = credentials, current.userId != userId {
                // Een ander account: de bewaarde lijst hoort daar niet bij.
                library = nil
                libraryStore.clear()
            }
            let new = Credentials(token: token, userId: userId, baseURL: context["baseURL"] as? String)
            credentials = new
            tokens.save(new)
            Task { await self.refresh() }
        } else if context["signedOut"] as? Bool == true {
            signOut()
        }
    }

    private func signOut() {
        credentials = nil
        tokens.clear()
        library = nil
        libraryStore.clear()
        loadError = nil
    }

    // MARK: - Trainingen ophalen

    func refresh() async {
        guard let client = client, !isLoading else { return }
        isLoading = true
        do {
            let programs = try await client.programs()
            let exercises = try await client.exercises()
            let fresh = Library(programs: programs.programs, workouts: programs.workouts, exercises: exercises)
            library = fresh
            try? libraryStore.save(fresh)
            loadError = nil
        } catch APIError.unauthorized {
            // Token verlopen of ingetrokken: ontkoppelen en de iPhone om een nieuw vragen.
            rejectedToken = credentials?.token
            signOut()
            phone.requestCredentials()
        } catch {
            loadError = library == nil
                ? "Geen verbinding. Probeer het later opnieuw."
                : "Geen verbinding. Je ziet de laatst opgehaalde trainingen."
        }
        isLoading = false
        await flushPending()
    }

    func flushPending() async {
        if let client = client {
            await pending.flush { id, input in
                _ = try await client.saveSession(id: id, input: input)
            }
        }
        pendingCount = pending.all().count
    }

    // MARK: - Training

    func start(_ plan: WorkoutPlan) async {
        guard run == nil, !isStarting else { return }
        isStarting = true
        await health.begin()
        sessionId = UUID().uuidString.lowercased()
        run = WorkoutRun(plan: plan)
        isStarting = false
    }

    func complete(_ values: SetValues) {
        run?.complete(values)
        WKInterfaceDevice.current().play(.click)
    }

    func skip() {
        run?.skip()
    }

    func back() {
        run?.back()
    }

    /// Rondt af: bewaart in Apple Health, stuurt naar de server en toont de samenvatting.
    func finish() async {
        guard let run = run, !isSaving else { return }
        isSaving = true
        let result = await health.end()
        let input = SessionBuilder.makeInput(
            plan: run.plan,
            logged: run.logged,
            startedAt: result.startedAt,
            endedAt: result.endedAt,
            activeDurationSec: result.durationSec,
            avgHr: result.averageHeartRate,
            maxHr: result.maxHeartRate,
            kcal: result.activeEnergy,
            source: .watch
        )

        var delivery = FinishedSummary.Delivery.queued
        var prCount = 0
        if let client = client {
            do {
                let saved = try await client.saveSession(id: sessionId, input: input)
                delivery = .saved
                prCount = saved.prs.count
            } catch let error as APIError where error.isPermanent {
                // De server wijst de training af; opnieuw sturen helpt niet.
                // Hij staat wel in Apple Health.
                delivery = .rejected
            } catch {
                try? pending.add(id: sessionId, input: input)
            }
        } else {
            try? pending.add(id: sessionId, input: input)
        }
        pendingCount = pending.all().count

        summary = FinishedSummary(
            name: input.name,
            durationSec: input.durationSec,
            averageHeartRate: input.avgHr,
            kcal: input.kcal,
            setCount: input.sets.count,
            prCount: prCount,
            delivery: delivery
        )
        self.run = nil
        isSaving = false
        WKInterfaceDevice.current().play(.success)
    }

    /// Stopt de training zonder iets te bewaren.
    func discard() {
        health.discard()
        run = nil
    }
}
