import CoreImage
import Vision

/// Measures how the scene moved between frames and whether a frame is worth sending.
final class FrameAnalyzer {
    struct Reading { let motion: CGVector, steady: Bool, cut: Bool, changed: Bool }

    private let context = CIContext(options: [.cacheIntermediates: false])
    private var previous: CVPixelBuffer?, previousGrid: [Float] = []
    private var sentGrid: [Float]?, travelled = CGVector.zero

    func read(_ frame: CVPixelBuffer) -> Reading? {
        guard let small = shrink(frame, width: 240) else { return nil }
        let grid = Self.grid(small)
        defer { previous = small; previousGrid = grid }
        guard let previous else { return Reading(motion: .zero, steady: false, cut: false, changed: true) }
        let measured = Self.motion(from: previous, to: small)
        // Rows of identical packs can look like a huge jump. Real panning moves a few percent per frame,
        // so an implausible value is ignored and the next answer from the server corrects the positions.
        let speed = measured.map { hypot($0.dx, $0.dy) } ?? 1
        let motion = speed < 0.2 ? measured! : .zero
        travelled.dx += motion.dx; travelled.dy += motion.dy
        let cut = Self.difference(grid, previousGrid) > 0.25
        let changed = sentGrid.map { Self.difference(grid, $0) > 0.05 } ?? true
        return Reading(motion: cut ? .zero : motion, steady: speed < 0.012, cut: cut, changed: changed || hypot(travelled.dx, travelled.dy) > 0.12)
    }

    func markSent() { sentGrid = previousGrid; travelled = .zero }

    func jpeg(_ frame: CVPixelBuffer) -> Data? {
        context.jpegRepresentation(of: CIImage(cvPixelBuffer: frame), colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!, options: [kCGImageDestinationLossyCompressionQuality as CIImageRepresentationOption: 0.75])
    }

    private func shrink(_ b: CVPixelBuffer, width: Int) -> CVPixelBuffer? {
        let scale = CGFloat(width) / CGFloat(CVPixelBufferGetWidth(b))
        let height = Int(CGFloat(CVPixelBufferGetHeight(b)) * scale)
        var out: CVPixelBuffer?
        CVPixelBufferCreate(nil, width, height, kCVPixelFormatType_32BGRA, [kCVPixelBufferIOSurfacePropertiesKey: [:]] as CFDictionary, &out)
        guard let out else { return nil }
        context.render(CIImage(cvPixelBuffer: b).transformed(by: .init(scaleX: scale, y: scale)), to: out)
        return out
    }

    /// Movement of the scene as fractions of the frame, y pointing down.
    static func motion(from a: CVPixelBuffer, to b: CVPixelBuffer) -> CGVector? {
        let r = VNTranslationalImageRegistrationRequest(targetedCVPixelBuffer: a)
        try? VNImageRequestHandler(cvPixelBuffer: b).perform([r])
        guard let t = (r.results?.first as? VNImageTranslationAlignmentObservation)?.alignmentTransform else { return nil }
        return CGVector(dx: t.tx / CGFloat(CVPixelBufferGetWidth(a)), dy: -t.ty / CGFloat(CVPixelBufferGetHeight(a)))
    }

    /// Average brightness on a 12 by 16 grid.
    static func grid(_ b: CVPixelBuffer) -> [Float] {
        CVPixelBufferLockBaseAddress(b, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(b, .readOnly) }
        let w = CVPixelBufferGetWidth(b), h = CVPixelBufferGetHeight(b), row = CVPixelBufferGetBytesPerRow(b)
        let p = CVPixelBufferGetBaseAddress(b)!.assumingMemoryBound(to: UInt8.self)
        var sums = [Float](repeating: 0, count: 192), counts = sums
        for y in stride(from: 0, to: h, by: 3) { for x in stride(from: 0, to: w, by: 3) {
            let i = (y * 16 / h) * 12 + x * 12 / w
            sums[i] += Float(p[y * row + x * 4 + 1]) / 255; counts[i] += 1
        } }
        return zip(sums, counts).map { $0 / max(1, $1) }
    }
    static func difference(_ a: [Float], _ b: [Float]) -> Float {
        guard a.count == b.count, !a.isEmpty else { return 1 }
        return zip(a, b).reduce(0) { $0 + abs($1.0 - $1.1) } / Float(a.count)
    }
}
