import CoreImage
import XCTest
@testable import KosherLens

final class KosherLensTests: XCTestCase {
    private let ruling = #"{"verdict":"VERDICT","basis":"none","reason":"no_evidence","source":null,"certifier":null,"category":null,"conditions":null,"date":null,"concerns":[],"nearMatches":[]}"#
    private func item(_ id: UUID = UUID(), x: Double = 0.4, y: Double = 0.4, verdict: String = "unverified") throws -> LiveItem {
        let json = #"{"product":{"id":"\#(id)","name":"A","nameAlt":null,"brand":"B","size":null,"ingredients":null},"checking":false,"box":{"x":\#(x),"y":\#(y),"width":0.2,"height":0.2},"result":\#(ruling.replacingOccurrences(of: "VERDICT", with: verdict))}"#
        return try JSONDecoder().decode(LiveItem.self, from: Data(json.utf8))
    }

    func testUnknownVerdictIsNeverKosher() throws {
        XCTAssertEqual(try item(verdict: "something_new").result.verdict, .unverified)
        XCTAssertEqual(try item(verdict: "not_kosher").result.verdict, .notKosher)
        XCTAssertEqual(try item(verdict: "kosher").result.verdict, .kosher)
    }

    func testLateAnswerFollowsTheScene() throws {
        var b = Badges()
        let sent = b.offset
        b.move(by: CGVector(dx: -0.1, dy: 0.05))
        b.apply([try item()], frameOffset: sent)
        let r = try XCTUnwrap(b.visible.first).rect
        XCTAssertEqual(r.minX, 0.3, accuracy: 0.001)
        XCTAssertEqual(r.minY, 0.45, accuracy: 0.001)
    }

    func testBadgeSurvivesOneMissAndReturnsAfterPanning() throws {
        var b = Badges()
        b.apply([try item()], frameOffset: b.offset)
        b.move(by: CGVector(dx: 0.8, dy: 0)); XCTAssertTrue(b.visible.isEmpty)
        b.apply([], frameOffset: b.offset); b.apply([], frameOffset: b.offset)
        b.move(by: CGVector(dx: -0.8, dy: 0)); XCTAssertEqual(b.visible.count, 1, "off-screen products are not misses")
        b.apply([], frameOffset: b.offset); XCTAssertEqual(b.visible.count, 1)
        b.apply([], frameOffset: b.offset); XCTAssertTrue(b.visible.isEmpty)
    }

    func testNewReadingReplacesTheOldOneOnTheSamePack() throws {
        var b = Badges()
        let new = UUID(), beside = UUID()
        b.apply([try item(), try item(beside, x: 0.7)], frameOffset: b.offset)
        b.apply([try item(new, x: 0.42)], frameOffset: b.offset)
        XCTAssertEqual(Set(b.all.keys), [new, beside])
    }

    func testDistantBadgesAreDropped() throws {
        var b = Badges()
        b.apply([try item()], frameOffset: b.offset)
        b.move(by: CGVector(dx: 2.5, dy: 0))
        XCTAssertTrue(b.all.isEmpty)
    }

    /// Checks the direction and size of measured motion against a picture shifted by a known amount.
    func testMotionDirection() throws {
        let a = try picture(dx: 0, dy: 0), b = try picture(dx: 24, dy: 32)
        let m = try XCTUnwrap(FrameAnalyzer.motion(from: a, to: b))
        XCTAssertEqual(m.dx, 24 / 240, accuracy: 0.015)
        XCTAssertEqual(m.dy, 32 / 426, accuracy: 0.015)
    }

    func testAnalyzerSendsOnlyNewViews() throws {
        let f = FrameAnalyzer(), a = try picture(dx: 0, dy: 0)
        XCTAssertEqual(f.read(a)?.changed, true)
        f.markSent()
        let same = try XCTUnwrap(f.read(a))
        XCTAssertFalse(same.changed); XCTAssertTrue(same.steady); XCTAssertFalse(same.cut)
        XCTAssertEqual(f.read(try picture(dx: 60, dy: 0))?.changed, true)
    }

    /// Vision reports a leap of most of the frame here, because the packs repeat.
    func testImplausibleJumpDoesNotMoveOrClearBadges() throws {
        let f = FrameAnalyzer()
        _ = f.read(try picture(dx: 0, dy: 0, shelf: true))
        let r = try XCTUnwrap(f.read(try picture(dx: 24, dy: 32, shelf: true)))
        XCTAssertLessThan(hypot(r.motion.dx, r.motion.dy), 0.2)
        XCTAssertFalse(r.cut)
    }

    func testAspectFillMapping() {
        let r = LiveView.onScreen(CGRect(x: 0.5, y: 0.5, width: 0, height: 0), frame: CGSize(width: 1080, height: 1920), view: CGSize(width: 390, height: 700))
        XCTAssertEqual(r.midX, 195, accuracy: 0.01); XCTAssertEqual(r.midY, 350, accuracy: 0.01)
        let corner = LiveView.onScreen(.zero, frame: CGSize(width: 1080, height: 1920), view: CGSize(width: 390, height: 700))
        XCTAssertLessThanOrEqual(corner.minX, 0); XCTAssertEqual(corner.minY, 0, accuracy: 0.01)
    }

    func testHistoryKeepsOneEntryPerProduct() throws {
        let file = FileManager.default.temporaryDirectory.appending(path: "\(UUID()).json")
        defer { try? FileManager.default.removeItem(at: file) }
        let defaults = try XCTUnwrap(UserDefaults(suiteName: UUID().uuidString))
        let s = Store(defaults: defaults, file: file), i = try item(), other = try item()
        for x in [i, other, i] { s.remember(Lookup(product: x.product, result: x.result)) }
        XCTAssertEqual(s.history.map(\.id), [i.product.id, other.product.id])
        XCTAssertEqual(Store(defaults: defaults, file: file).history.count, 2)
    }

    private static func noise(_ a: Int, _ b: Int) -> UInt64 {
        var z = UInt64(bitPattern: Int64(a &* 1_000_003 &+ b)) &+ 0x9E37_79B9_7F4A_7C15
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        return z ^ (z >> 31)
    }

    /// Random blocks at a 240 by 426 size; dx and dy move the content right and down.
    private func picture(dx: Int, dy: Int, shelf: Bool = false) throws -> CVPixelBuffer {
        var buffer: CVPixelBuffer?
        CVPixelBufferCreate(nil, 240, 426, kCVPixelFormatType_32BGRA, [kCVPixelBufferIOSurfacePropertiesKey: [:]] as CFDictionary, &buffer)
        let b = try XCTUnwrap(buffer)
        CVPixelBufferLockBaseAddress(b, []); defer { CVPixelBufferUnlockBaseAddress(b, []) }
        let p = CVPixelBufferGetBaseAddress(b)!.assumingMemoryBound(to: UInt8.self), row = CVPixelBufferGetBytesPerRow(b)
        for y in 0..<426 { for x in 0..<240 {
            let u = x - dx + 960, w = y - dy + 960
            var v = UInt8(Self.noise(u / 13, w / 17) & 255)
            if shelf { v = u % 60 < 6 || w % 90 < 8 ? 200 : UInt8(Self.noise(u / 60, w / 90) & 127) + (Self.noise(u / 4, w / 4) & 7 == 0 ? 60 : 0) }
            for c in 0..<3 { p[y * row + x * 4 + c] = v }
            p[y * row + x * 4 + 3] = 255
        } }
        return b
    }
}
