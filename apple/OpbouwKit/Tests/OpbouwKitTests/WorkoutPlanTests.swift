import XCTest
@testable import OpbouwKit

final class WorkoutPlanTests: XCTestCase {
    private let exercises = [
        Exercise(id: "bw-air-squat", name: "Air Squat", category: .bodyweight, measure: .reps),
        Exercise(id: "gy-handstand-hold", name: "Handstand Hold", category: .gymnastics, measure: .time),
        Exercise(id: "bb-back-squat", name: "Back Squat", category: .barbell, measure: .weightReps),
    ]

    private var workout: Workout {
        Workout(
            id: "w1",
            programId: nil,
            name: "Dag A",
            position: 0,
            blocks: [
                Block(id: "b1", type: .warmup, items: [
                    WorkoutItem(id: "i1", exerciseId: "bw-air-squat", sets: [SetValues(reps: 15), SetValues(reps: 15)]),
                    WorkoutItem(id: "i0", exerciseId: "verwijderd", sets: [SetValues(reps: 1)]),
                ]),
                Block(id: "b2", type: .skill, note: "Rustig opbouwen", items: [
                    WorkoutItem(id: "i2", exerciseId: "gy-handstand-hold", sets: [SetValues(timeSec: 30)]),
                ]),
                Block(id: "b3", type: .strength, items: [
                    WorkoutItem(id: "i3", exerciseId: "bb-back-squat", sets: [
                        SetValues(reps: 5, weightKg: 80),
                        SetValues(reps: 5, weightKg: 80),
                        SetValues(reps: 5, weightKg: 80),
                    ]),
                ]),
            ],
            updatedAt: "2026-11-01T10:00:00.000Z"
        )
    }

    private var plan: WorkoutPlan { WorkoutPlan(workout: workout, exercises: exercises) }

    func testFlattensBlocksIntoSetsAndSkipsUnknownExercises() {
        let plan = self.plan
        XCTAssertEqual(plan.sets.count, 6)
        XCTAssertEqual(plan.exerciseCount, 3)
        XCTAssertEqual(plan.sets.map { $0.id }, [0, 1, 2, 3, 4, 5])
        XCTAssertEqual(plan.sets.map { $0.position }, [0, 0, 1, 2, 2, 2])
        XCTAssertEqual(plan.sets.map { $0.setIndex }, [0, 1, 0, 0, 1, 2])
        XCTAssertEqual(plan.sets[2].blockType, .skill)
        XCTAssertEqual(plan.sets[2].blockNote, "Rustig opbouwen")
        XCTAssertEqual(plan.sets[3].exerciseName, "Back Squat")
        XCTAssertEqual(plan.sets[3].setCount, 3)
    }

    func testRunCompletesSkipsAndGoesBack() {
        var run = WorkoutRun(plan: plan)
        XCTAssertFalse(run.canGoBack)

        run.complete(SetValues(reps: 15))
        run.skip()
        // Alleen de tijd hoort bij deze oefening; herhalingen gaan niet mee.
        run.complete(SetValues(reps: 3, timeSec: 42))
        XCTAssertEqual(run.index, 3)
        XCTAssertEqual(run.logged.count, 2)
        XCTAssertEqual(run.logged[1].timeSec, 42)
        XCTAssertNil(run.logged[1].reps)

        run.back()
        XCTAssertEqual(run.current?.exerciseId, "gy-handstand-hold")
        XCTAssertEqual(run.logged.count, 1)

        // Terug over een overgeslagen set heen haalt niets weg.
        run.back()
        XCTAssertEqual(run.logged.count, 1)
        XCTAssertEqual(run.current?.setIndex, 1)
    }

    func testSuggestsWeightOfPreviousSetOfSameExercise() {
        var run = WorkoutRun(plan: plan)
        run.skip()
        run.skip()
        run.skip()
        XCTAssertEqual(run.suggestedValues(), SetValues(reps: 5, weightKg: 80))

        run.complete(SetValues(reps: 5, weightKg: 82.5))
        XCTAssertEqual(run.suggestedValues(), SetValues(reps: 5, weightKg: 82.5))

        run.complete(SetValues(reps: 4, weightKg: 85))
        run.complete(SetValues(reps: 3, weightKg: 85))
        XCTAssertTrue(run.isFinished)
        XCTAssertNil(run.current)
        XCTAssertEqual(run.suggestedValues(), SetValues())

        // Voorbij het einde gebeurt er niets meer.
        run.complete(SetValues(reps: 1))
        run.skip()
        XCTAssertEqual(run.logged.count, 3)
        XCTAssertEqual(run.index, 6)
    }

    func testBuildsSessionInput() throws {
        var run = WorkoutRun(plan: plan)
        run.skip()
        run.complete(SetValues(reps: 12))
        run.complete(SetValues(timeSec: 35))
        run.complete(SetValues(reps: 5, weightKg: 80))

        let start = Date(timeIntervalSince1970: 1_800_000_000)
        let input = SessionBuilder.makeInput(
            plan: run.plan,
            logged: run.logged,
            startedAt: start,
            endedAt: start.addingTimeInterval(3_000),
            activeDurationSec: 2_700,
            avgHr: 128.4,
            maxHr: 171.6,
            kcal: 410.2,
            source: .watch
        )

        XCTAssertEqual(input.workoutId, "w1")
        XCTAssertEqual(input.name, "Dag A")
        XCTAssertEqual(input.durationSec, 2_700)
        XCTAssertEqual(input.avgHr, 128)
        XCTAssertEqual(input.maxHr, 172)
        XCTAssertEqual(input.kcal, 410)
        XCTAssertEqual(input.source, .watch)
        XCTAssertNil(input.visibility)

        // De tweede air squat-set is de enige gelogde en krijgt dus nummer 0.
        XCTAssertEqual(input.sets.map { $0.position }, [0, 1, 2])
        XCTAssertEqual(input.sets.map { $0.setIndex }, [0, 0, 0])
        XCTAssertEqual(input.sets[2].weightKg, 80)

        let started = try XCTUnwrap(ISO8601.date(from: input.startedAt))
        XCTAssertEqual(started.timeIntervalSince1970, 1_800_000_000, accuracy: 0.001)
        XCTAssertTrue(input.startedAt.hasSuffix("Z"))
    }

    func testFreeWorkoutWithoutHealthData() {
        let start = Date(timeIntervalSince1970: 1_800_000_000)
        let input = SessionBuilder.makeInput(
            plan: .free(),
            logged: [],
            startedAt: start,
            endedAt: start.addingTimeInterval(600),
            avgHr: 0,
            maxHr: nil,
            kcal: 0,
            source: .watch
        )
        XCTAssertNil(input.workoutId)
        XCTAssertEqual(input.name, "Vrije training")
        XCTAssertEqual(input.durationSec, 600)
        // Nul betekent: geen meting. De API zou een hartslag van 0 weigeren.
        XCTAssertNil(input.avgHr)
        XCTAssertNil(input.maxHr)
        XCTAssertNil(input.kcal)
        XCTAssertTrue(input.sets.isEmpty)
    }

    func testHealthValuesOutsideApiRangeAreDropped() {
        XCTAssertEqual(SessionBuilder.health(avgHr: 12, maxHr: 300, kcal: -5), HealthPatch())
        XCTAssertTrue(SessionBuilder.health(avgHr: nil, maxHr: nil, kcal: nil).isEmpty)
        XCTAssertEqual(
            SessionBuilder.health(avgHr: 131.5, maxHr: 170, kcal: 388.4),
            HealthPatch(avgHr: 132, maxHr: 170, kcal: 388)
        )
    }

    func testFormatting() {
        XCTAssertEqual(Format.weight(80), "80")
        XCTAssertEqual(Format.weight(82.5), "82,5")
        XCTAssertEqual(Format.duration(45), "0:45")
        XCTAssertEqual(Format.duration(725), "12:05")
        XCTAssertEqual(Format.duration(3723), "1:02:03")
        XCTAssertEqual(Format.values(SetValues(reps: 5, weightKg: 82.5), measure: .weightReps), "5 × 82,5 kg")
        XCTAssertEqual(Format.values(SetValues(reps: 12), measure: .reps), "12 herh.")
        XCTAssertEqual(Format.values(SetValues(timeSec: 30), measure: .time), "0:30")
        XCTAssertEqual(Format.values(SetValues(), measure: .reps), "–")
        XCTAssertEqual(Format.target(plan.sets[3]), "5 × 80 kg")
        XCTAssertEqual(BlockType.warmup.label, "Warming-up")
    }
}
