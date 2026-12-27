import SwiftUI

@main
struct KosherLensApp: App {
    @State private var store = Store()
    var body: some Scene { WindowGroup { RootView().environment(store) } }
}

/// Settings and scan history, kept on this phone.
@Observable final class Store {
    static let markets = ["IL", "US", "CA", "GB", "FR", "IT", "DE", "AT", "BE", "CH", "ES", "NL", "HU", "PL", "SE"]

    var country: String { didSet { defaults.set(country, forKey: "country") } }
    var aiConsent: Bool { didSet { defaults.set(aiConsent, forKey: "aiConsent") } }
    private(set) var history: [HistoryEntry] = []
    @ObservationIgnored private let defaults: UserDefaults
    @ObservationIgnored private let file: URL

    init(defaults: UserDefaults = .standard, file: URL = .applicationSupportDirectory.appending(path: "history.json")) {
        self.defaults = defaults
        self.file = file
        let region = Locale.current.region?.identifier ?? "US"
        country = defaults.string(forKey: "country") ?? (Self.markets.contains(region) ? region : "US")
        aiConsent = defaults.bool(forKey: "aiConsent")
        if let d = try? Data(contentsOf: file) { history = (try? JSONDecoder().decode([HistoryEntry].self, from: d)) ?? [] }
    }

    func remember(_ l: Lookup) {
        history.removeAll { $0.id == l.product.id }
        history.insert(HistoryEntry(lookup: l, date: .now), at: 0)
        if history.count > 200 { history.removeLast(history.count - 200) }
        save()
    }

    /// Updates a stored result without moving it to the top.
    func refresh(_ l: Lookup) {
        guard let i = history.firstIndex(where: { $0.id == l.product.id }) else { return }
        history[i].lookup = l
        save()
    }

    func clear() { history = []; save() }

    private func save() {
        try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? JSONEncoder().encode(history).write(to: file, options: .atomic)
    }
}

struct RootView: View {
    @State private var tab = UserDefaults.standard.string(forKey: "startTab") ?? "barcode"
    var body: some View {
        TabView(selection: $tab) {
            BarcodeView().tabItem { Label("Barcode", systemImage: "barcode.viewfinder") }.tag("barcode")
            ConsentGate { PhotoView() }.tabItem { Label("Photo", systemImage: "camera") }.tag("photo")
            ConsentGate { LiveView(active: tab == "live") }.tabItem { Label("Live shelf", systemImage: "square.stack.3d.up") }.tag("live")
            HistoryView().tabItem { Label("History", systemImage: "clock") }.tag("history")
            SettingsView().tabItem { Label("Settings", systemImage: "gearshape") }.tag("settings")
        }
    }
}

/// Photos leave the phone only after the user agrees.
struct ConsentGate<Content: View>: View {
    @Environment(Store.self) private var store
    @ViewBuilder let content: () -> Content
    var body: some View {
        if store.aiConsent { content() } else {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Image(systemName: "camera.badge.ellipsis").font(.system(size: 44)).foregroundStyle(.tint)
                    Text("Before you use the camera").font(.title2.bold())
                    PrivacyText()
                    Button { store.aiConsent = true } label: { Text("Agree and continue").frame(maxWidth: .infinity) }.buttonStyle(.borderedProminent).controlSize(.large)
                    Text("Barcode scanning works without this.").font(.footnote).foregroundStyle(.secondary)
                }.padding(24)
            }
        }
    }
}

struct PrivacyText: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Photos and live camera frames are sent to our server and to Anthropic, an AI company, to read product names, ingredients and kosher symbols.")
            Text("Product photos are kept on our server for review. Anthropic may keep them for up to 30 days. Location data is removed.")
            Text("You don't need an account. Scans are linked only to a random ID for this phone. Avoid photographing people.")
        }.font(.callout)
    }
}
