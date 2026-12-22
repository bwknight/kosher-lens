import StoreKit
import WebKit

@MainActor
final class Purchases: NSObject, WKScriptMessageHandlerWithReply {
    static let ids = ["travel":"com.yakovabrams.kosherlens.travel14",
                      "monthly":"com.yakovabrams.kosherlens.pro.monthly",
                      "annual":"com.yakovabrams.kosherlens.pro.annual"]
    private var products: [String:Product] = [:]
    private var busy = false
    private var listener: Task<Void,Never>?
    weak var web: WKWebView?

    func start() {
        listener = Task { [weak self] in
            for await result in Transaction.updates {
                guard case .verified(let tx) = result, Self.ids.values.contains(tx.productID) else { continue }
                self?.web?.evaluateJavaScript("globalThis.plans?.refresh()")
                await tx.finish()
            }
        }
    }
    deinit { listener?.cancel() }

    private func access() async -> [String:Any] {
        var pass: Date?
        for await result in Transaction.currentEntitlements {
            guard case .verified(let tx) = result, tx.revocationDate == nil, !tx.isUpgraded,
                  let key = Self.ids.first(where: { $0.value == tx.productID })?.key else { continue }
            if key == "travel" && tx.productType == .nonRenewable {
                let end = tx.purchaseDate.addingTimeInterval(14*86400)
                if end > Date() { pass = end }
            } else if tx.productType == .autoRenewable {
                // currentEntitlements includes customers in billing grace.
                return ["tier":"pro", "period":key]
            }
        }
        if let end = pass { return ["tier":"travel", "until":end.timeIntervalSince1970*1000] }
        return ["tier":"free"]
    }

    private func valid(_ p: Product, key: String) -> Bool {
        if key == "travel" { return p.type == .nonRenewable }
        guard let period = p.subscription?.subscriptionPeriod else { return false }
        return p.type == .autoRenewable && period.value == 1 && period.unit == (key == "monthly" ? .month : .year)
    }

    private func request(_ action:String) async throws -> [String:Any] {
        if action == "status" { return await access() }
        guard !busy else { return ["notice":"A purchase request is already open."] }
        busy = true
        defer { busy = false }
        if action == "restore" {
            try await AppStore.sync()
            return await access()
        }
        if action == "manage", let scene = web?.window?.windowScene {
            try await AppStore.showManageSubscriptions(in:scene)
            return await access()
        }
        if action == "offers" {
            let available = try await Product.products(for: Array(Self.ids.values))
            var prices = [String:String]()
            products.removeAll()
            for (key,id) in Self.ids {
                if let p = available.first(where: { $0.id == id }), valid(p,key:key) {
                    products[key] = p
                    prices[key] = p.displayPrice
                }
            }
            var state = await access()
            state["prices"] = prices
            return state
        }
        let state = await access()
        guard state["tier"] as? String == "free", let product = products[action] else { return state }
        switch try await product.purchase() {
        case .success(.verified(let tx)):
            guard tx.productID == product.id else { throw StoreKitError.unknown }
            let updated = await access()
            await tx.finish()
            return updated
        case .success(.unverified(_, _)): return ["notice":"Purchase could not be verified. Try Restore purchases."]
        case .pending: return ["notice":"Awaiting approval. Access starts after verification."]
        case .userCancelled: return ["notice":"Purchase cancelled."]
        @unknown default: throw StoreKitError.unknown
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, message.webView === web, origin.protocol == "http",
              origin.host == "127.0.0.1", origin.port == Int(DeviceSite.port),
              let action = message.body as? String else { replyHandler(nil,"Unavailable"); return }
        Task {
            do { replyHandler(try await request(action),nil) }
            catch { replyHandler(nil,"App Store unavailable. Please try again.") }
        }
    }
}
