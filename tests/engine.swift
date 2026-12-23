// Checks ios/Core/InkEngine.swift against the shared fixtures. Run with `yarn test:swift`.
import Foundation

struct Fixture: Decodable {
  let name: String
  let stroke: Stroke
  let curves: [[String: Double]]
}

@main
enum EngineTest {
  static func main() throws {
    let data = try Data(contentsOf: URL(fileURLWithPath: "fixtures/strokes.json"))
    for fixture in try JSONDecoder().decode([Fixture].self, from: data) {
      let actual = fixture.stroke.curves
      precondition(actual.count == fixture.curves.count, "\(fixture.name): \(actual.count) curves")
      for (curve, expected) in zip(actual, fixture.curves) {
        for child in Mirror(reflecting: curve).children {
          let (key, value) = (child.label!, child.value as! Double)
          precondition(abs(value - expected[key]!) < 1e-9, "\(fixture.name).\(key): \(value) != \(expected[key]!)")
        }
      }
      print("ok \(fixture.name)")
    }
  }
}
