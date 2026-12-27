import SwiftUI

struct VerdictBadge: View {
    let verdict: Verdict
    var body: some View {
        Label(verdict.title, systemImage: verdict.icon).font(.subheadline.bold()).foregroundStyle(verdict.ink)
            .padding(.horizontal, 10).padding(.vertical, 5).background(verdict.color, in: .capsule)
    }
}

struct ResultView: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State var lookup: Lookup
    var takePhoto: (() -> Void)?
    @State private var reporting = false
    private var r: Ruling { lookup.result }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    HStack(spacing: 12) {
                        Image(systemName: r.verdict.icon).font(.system(size: 40))
                        Text(r.verdict.title).font(.largeTitle.bold())
                        Spacer()
                    }.foregroundStyle(r.verdict.ink).padding(20).background(r.verdict.color, in: .rect(cornerRadius: 16)).accessibilityElement(children: .combine)
                    VStack(alignment: .leading, spacing: 4) {
                        if let t = lookup.product.title { Text(verbatim: t).font(.title3.bold()) } else { Text("Unknown product").font(.title3.bold()) }
                        if let s = lookup.product.size { Text(verbatim: s).foregroundStyle(.secondary) }
                    }
                    Text(r.explanation)
                    if lookup.needsSymbolPhoto == true { Label("Add a photo of the side with the kosher symbol for a better answer.", systemImage: "camera.viewfinder") }
                    details
                    if let takePhoto, r.verdict == .unverified {
                        Button { dismiss(); takePhoto() } label: { Label("Take a photo of the package", systemImage: "camera").frame(maxWidth: .infinity) }.buttonStyle(.borderedProminent).controlSize(.large)
                    }
                    Button { reporting = true } label: { Label("Report a wrong result", systemImage: "flag") }
                    Text("Always check the symbol on the package yourself. Certification can change.").font(.footnote).foregroundStyle(.secondary)
                }.padding(20)
            }
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .sheet(isPresented: $reporting) { ReportView(product: lookup.product) }
        }
        .task {
            // A result opened from history or a live badge may have changed since.
            guard let fresh = try? await API.shared.product(lookup.product.id, country: store.country) else { return }
            lookup.result = fresh.result
            store.refresh(lookup)
        }
    }

    @ViewBuilder private var details: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let c = r.certifier { row("Certified by", c) }
            if let c = r.category { row("Category", c.split(separator: ",").map { Self.category(String($0)) }.joined(separator: ", ")) }
            if let s = r.source { row("Source", s) }
            if let d = r.date { row("Date", d) }
            if let c = r.conditions { row("Conditions", c) }
            if !r.concerns.isEmpty { row("Ingredients to check", r.concerns.map(\.ingredient).joined(separator: ", ")) }
            if r.verdict == .unverified, !r.nearMatches.isEmpty { row("Similar products on kosher lists (not a match)", r.nearMatches.joined(separator: "\n")) }
        }
    }

    private func row(_ title: LocalizedStringKey, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title).font(.caption).foregroundStyle(.secondary)
            Text(verbatim: value).textSelection(.enabled)
        }
    }

    static func category(_ c: String) -> String {
        switch c {
        case "meat": String(localized: "Meat")
        case "dairy": String(localized: "Dairy")
        case "pareve": String(localized: "Pareve")
        case "fish": String(localized: "Fish")
        case "passover": String(localized: "Kosher for Passover")
        case "passover-kitniyot": String(localized: "Kosher for Passover (kitniyot)")
        default: c
        }
    }
}

struct ReportView: View {
    let product: Product
    @Environment(\.dismiss) private var dismiss
    @State private var message = ""
    @State private var error: String?
    @State private var sending = false
    var body: some View {
        NavigationStack {
            Form {
                Section { TextField("What is wrong?", text: $message, axis: .vertical).lineLimit(4...8) } footer: { if let error { Text(verbatim: error).foregroundStyle(.red) } }
            }
            .navigationTitle("Report a wrong result").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Send") { send() }.disabled(sending || message.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty) }
            }
        }.presentationDetents([.medium])
    }
    private func send() {
        sending = true
        Task {
            do { try await API.shared.report(product.id, message: String(message.prefix(1000))); dismiss() }
            catch { self.error = error.localizedDescription; sending = false }
        }
    }
}

struct HistoryView: View {
    @Environment(Store.self) private var store
    @State private var open: HistoryEntry?
    var body: some View {
        NavigationStack {
            List(store.history) { e in
                Button { open = e } label: {
                    HStack {
                        VStack(alignment: .leading) {
                            if let t = e.lookup.product.title { Text(verbatim: t) } else { Text("Unknown product") }
                            Text(e.date, format: .dateTime.day().month().hour().minute()).font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                        VerdictBadge(verdict: e.lookup.result.verdict)
                    }
                }.tint(.primary)
            }
            .overlay { if store.history.isEmpty { ContentUnavailableView("No scans yet", systemImage: "clock", description: Text("Products you scan appear here.")) } }
            .navigationTitle("History")
            .toolbar { if !store.history.isEmpty { Button("Clear") { store.clear() } } }
            .sheet(item: $open) { ResultView(lookup: $0.lookup) }
        }
    }
}

struct SettingsView: View {
    @Environment(Store.self) private var store
    var body: some View {
        @Bindable var store = store
        NavigationStack {
            Form {
                Section {
                    Picker("Country", selection: $store.country) { ForEach(Store.markets, id: \.self) { Text(verbatim: Locale.current.localizedString(forRegionCode: $0) ?? $0).tag($0) } }
                } footer: { Text("Published kosher lists apply only in their own country, so choose where you are shopping.") }
                Section("Privacy") { PrivacyText(); Toggle("Allow photo and live scanning", isOn: $store.aiConsent) }
                Section("Sources") {
                    Link("Product names: Open Food Facts (ODbL)", destination: URL(string: "https://world.openfoodfacts.org")!)
                    Link("Israel: Chief Rabbinate open data", destination: URL(string: "https://data.gov.il/he/datasets/rabanot/mazon")!)
                }
            }.navigationTitle("Settings")
        }
    }
}
