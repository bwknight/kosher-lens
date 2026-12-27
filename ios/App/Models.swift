import Foundation
import SwiftUI

enum Verdict: String, Codable {
    case kosher, unverified
    case notKosher = "not_kosher"

    /// A verdict this version does not know is never shown as kosher.
    init(from decoder: Decoder) throws {
        self = Verdict(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unverified
    }

    var title: LocalizedStringKey {
        switch self { case .kosher: "Kosher"; case .notKosher: "Not kosher"; case .unverified: "Unverified" }
    }
    var icon: String {
        switch self { case .kosher: "checkmark.circle.fill"; case .notKosher: "xmark.octagon.fill"; case .unverified: "questionmark.circle.fill" }
    }
    var color: Color {
        switch self {
        case .kosher: Color(red: 0.05, green: 0.45, blue: 0.16)
        case .notKosher: Color(red: 0.72, green: 0.12, blue: 0.12)
        case .unverified: Color(red: 1, green: 0.76, blue: 0.2)
        }
    }
    var ink: Color { self == .unverified ? .black : .white }
}

struct Product: Codable, Hashable {
    let id: UUID
    let name: String?, nameAlt: String?, brand: String?, size: String?, ingredients: String?

    var title: String? {
        let text = [brand, name].compactMap { $0 }.joined(separator: " · ")
        return text.isEmpty ? nil : text
    }
}

struct Concern: Codable, Hashable { let ingredient: String, severity: String }

struct Ruling: Codable, Hashable {
    let verdict: Verdict
    let reason: String
    let source: String?, certifier: String?, category: String?, conditions: String?, date: String?
    let concerns: [Concern], nearMatches: [String]

    var explanation: LocalizedStringKey {
        switch reason {
        case "admin_kosher", "admin_not_kosher": "Checked by our team."
        case "admin_unverified": "Our team looked at this product and couldn't confirm it."
        case "listed_kosher": "Listed as kosher by a kashrut organization."
        case "listed_not_kosher": "Listed as not kosher by a kashrut organization."
        case "symbol": "A recognized kosher symbol was read on the package."
        case "sources_disagree": "Our sources disagree about this product."
        case "ingredient_conflict": "A non-kosher ingredient was read on this package, despite other signs that it's kosher."
        case "lot_restricted": "Only certain lots of this product are listed. Check the lot details below."
        case "listing_expired": "This product was listed, but the listing has expired."
        case "forbidden_ingredient": "A non-kosher ingredient was read on this package."
        default: "We found no certification for this product. It has been sent for review."
        }
    }
}

struct Lookup: Codable, Hashable {
    let product: Product
    var result: Ruling
    var needsSymbolPhoto: Bool?
    var checking: Bool?
}

struct LiveItem: Codable {
    struct Box: Codable { let x, y, width, height: Double; var rect: CGRect { CGRect(x: x, y: y, width: width, height: height) } }
    let product: Product, result: Ruling, checking: Bool, box: Box
}

struct HistoryEntry: Codable, Identifiable, Hashable {
    var id: UUID { lookup.product.id }
    var lookup: Lookup
    var date: Date
}
