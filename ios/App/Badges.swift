import CoreGraphics
import Foundation

/// Badge positions for the live view. All coordinates are fractions of the frame, with the origin at the top left.
///
/// The camera keeps moving while the server works. `offset` is the total motion of the scene so far, so an answer
/// about an old frame is shifted by however far the scene has moved since that frame.
struct Badges {
    struct Badge: Identifiable {
        let id: UUID
        var product: Product, result: Ruling, checking: Bool
        fileprivate var box: CGRect, seenAt: CGPoint
        fileprivate var misses = 0
    }
    private(set) var all: [UUID: Badge] = [:]
    private(set) var offset = CGPoint.zero

    mutating func move(by d: CGVector) {
        offset.x += d.dx; offset.y += d.dy
        // Badges a little way off screen come back when the user pans back. Distant ones are dropped.
        all = all.filter { CGRect(x: -1, y: -1, width: 3, height: 3).intersects(position($0.value)) }
    }

    func position(_ b: Badge) -> CGRect { b.box.offsetBy(dx: offset.x - b.seenAt.x, dy: offset.y - b.seenAt.y) }

    var visible: [(badge: Badge, rect: CGRect)] {
        all.values.map { ($0, position($0)) }.filter { CGRect(x: 0, y: 0, width: 1, height: 1).contains(CGPoint(x: $0.1.midX, y: $0.1.midY)) }.sorted { $0.0.id.uuidString < $1.0.id.uuidString }
    }

    mutating func apply(_ items: [LiveItem], frameOffset: CGPoint) {
        let ids = Set(items.map(\.product.id))
        for (id, b) in all where !ids.contains(id) {
            let then = b.box.offsetBy(dx: frameOffset.x - b.seenAt.x, dy: frameOffset.y - b.seenAt.y)
            // The same pack was read differently this time. Only the newest answer may stay on it.
            if items.contains(where: { Self.samePlace($0.box.rect, then) }) { all[id] = nil; continue }
            guard CGRect(x: 0.1, y: 0.1, width: 0.8, height: 0.8).contains(then) else { continue }
            // It should have been in that frame. One miss can be a blurred frame; two means it's gone.
            all[id]!.misses += 1
            if all[id]!.misses >= 2 { all[id] = nil }
        }
        for i in items { all[i.product.id] = Badge(id: i.product.id, product: i.product, result: i.result, checking: i.checking, box: i.box.rect, seenAt: frameOffset) }
    }

    /// True when two boxes cover mostly the same area, so they are the same pack.
    private static func samePlace(_ a: CGRect, _ b: CGRect) -> Bool {
        let shared = a.intersection(b)
        return !shared.isNull && shared.width * shared.height > 0.5 * min(a.width * a.height, b.width * b.height)
    }

    mutating func add(_ l: Lookup, box: CGRect, frameOffset: CGPoint) {
        all[l.product.id] = Badge(id: l.product.id, product: l.product, result: l.result, checking: false, box: box, seenAt: frameOffset)
    }

    mutating func update(_ l: Lookup) {
        all[l.product.id]?.result = l.result
        all[l.product.id]?.checking = l.checking ?? false
    }

    mutating func clear() { all = [:] }
}
