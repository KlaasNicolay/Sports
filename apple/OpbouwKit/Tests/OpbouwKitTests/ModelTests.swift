import XCTest
@testable import OpbouwKit

final class ModelTests: XCTestCase {
    /// Dezelfde vorm als het antwoord van `GET /api/programs`.
    private let programsJSON = """
    {
      "programs": [
        { "id": "p1", "name": "Kracht 3×/week", "description": "", "position": 0, "updatedAt": "2026-11-01T10:00:00.000Z" }
      ],
      "workouts": [
        {
          "id": "w1", "programId": "p1", "name": "Dag A", "position": 0, "updatedAt": "2026-11-01T10:00:00.000Z",
          "blocks": [
            { "id": "b1", "type": "warmup", "note": "", "items": [
              { "id": "i1", "exerciseId": "bw-air-squat", "note": "", "sets": [
                { "reps": 15, "weightKg": null, "timeSec": null },
                { "reps": 15, "weightKg": null, "timeSec": null }
              ] }
            ] },
            { "id": "b2", "type": "strength", "items": [
              { "id": "i2", "exerciseId": "bb-back-squat", "sets": [
                { "reps": 5, "weightKg": 82.5, "timeSec": null }
              ] }
            ] }
          ]
        },
        { "id": "w2", "programId": null, "name": "Los", "position": 0, "updatedAt": "2026-11-01T10:00:00.000Z", "blocks": [] }
      ]
    }
    """

    func testDecodesProgramsResponse() throws {
        let response = try JSONDecoder().decode(ProgramsResponse.self, from: Data(programsJSON.utf8))
        XCTAssertEqual(response.programs.map { $0.name }, ["Kracht 3×/week"])
        XCTAssertEqual(response.workouts.count, 2)

        let workout = response.workouts[0]
        XCTAssertEqual(workout.programId, "p1")
        XCTAssertEqual(workout.blocks.map { $0.type }, [.warmup, .strength])
        XCTAssertEqual(workout.blocks[0].items[0].sets, [SetValues(reps: 15), SetValues(reps: 15)])
        XCTAssertEqual(workout.blocks[1].items[0].sets[0].weightKg, 82.5)
        XCTAssertNil(workout.blocks[1].note)
        XCTAssertNil(response.workouts[1].programId)
    }

    func testUnknownEnumValuesFallBack() throws {
        let json = """
        [{ "id": "x", "name": "Sled Push", "category": "strongman", "measure": "distance", "custom": true }]
        """
        let exercises = try JSONDecoder().decode([Exercise].self, from: Data(json.utf8))
        XCTAssertEqual(exercises[0].category, .other)
        XCTAssertEqual(exercises[0].measure, .reps)
        XCTAssertTrue(exercises[0].custom)
    }

    func testMeasureUsesServerSpelling() throws {
        let json = """
        { "id": "bb-back-squat", "name": "Back Squat", "category": "barbell", "measure": "weight_reps", "custom": false }
        """
        let exercise = try JSONDecoder().decode(Exercise.self, from: Data(json.utf8))
        XCTAssertEqual(exercise.measure, .weightReps)
    }

    func testSessionInputLeavesOutEmptyFields() throws {
        let input = SessionInput(
            name: "Vrije training",
            startedAt: "2026-11-02T18:00:00.000Z",
            endedAt: "2026-11-02T18:30:00.000Z",
            durationSec: 1800,
            source: .watch,
            sets: [LoggedSet(exerciseId: "bw-plank", blockType: .finisher, position: 0, setIndex: 0, timeSec: 60)]
        )
        let data = try JSONEncoder().encode(input)
        let object = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])

        XCTAssertEqual(object["source"] as? String, "watch")
        XCTAssertEqual(object["durationSec"] as? Int, 1800)
        // Zonder deze velden kiest de server zelf (zichtbaarheid) of blijft het leeg.
        XCTAssertNil(object["visibility"])
        XCTAssertNil(object["avgHr"])
        XCTAssertNil(object["workoutId"])

        let sets = try XCTUnwrap(object["sets"] as? [[String: Any]])
        XCTAssertEqual(sets[0]["blockType"] as? String, "finisher")
        XCTAssertEqual(sets[0]["timeSec"] as? Int, 60)
        XCTAssertNil(sets[0]["reps"])
    }

    func testDecodesSavedSessionAndIgnoresOtherFields() throws {
        let json = """
        { "id": "s1", "name": "Dag A", "volumeKg": 1200, "kudosCount": 0,
          "prs": [{ "exerciseId": "bb-back-squat", "exerciseName": "Back Squat", "kind": "weight", "value": 85, "previous": 80 }] }
        """
        let session = try JSONDecoder().decode(SavedSession.self, from: Data(json.utf8))
        XCTAssertEqual(session.id, "s1")
        XCTAssertEqual(session.prs.first?.value, 85)
    }
}
