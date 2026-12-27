import SwiftUI
import Vision
import VisionKit

struct BarcodeView: View {
    @Environment(Store.self) private var store
    @State private var typed = ""
    @State private var busy = false
    @State private var error: String?
    @State private var found: Found?
    @State private var photoFor: Found?
    @State private var visible = false
    @FocusState private var typing: Bool

    struct Found: Identifiable { let id = UUID(); let code: String; let lookup: Lookup }

    var body: some View {
        VStack(spacing: 0) {
            ZStack {
                Color.black
                if DataScannerViewController.isSupported && DataScannerViewController.isAvailable {
                    if visible { BarcodeScanner(paused: busy || found != nil || photoFor != nil || typing) { look($0, $1) } }
                } else {
                    ContentUnavailableView("Camera not available", systemImage: "barcode.viewfinder", description: Text("Allow camera access in Settings, or type the barcode below.")).environment(\.colorScheme, .dark)
                }
                if busy { ProgressView().controlSize(.large).tint(.white).padding(24).background(.black.opacity(0.6), in: .rect(cornerRadius: 16)) }
            }
            VStack(alignment: .leading, spacing: 8) {
                if let error { Text(verbatim: error).font(.callout).foregroundStyle(.red) }
                HStack {
                    TextField("Type a barcode", text: $typed).keyboardType(.numberPad).textFieldStyle(.roundedBorder).focused($typing)
                    Button("Look up") { typing = false; look(typed, nil) }.buttonStyle(.borderedProminent).disabled(typed.count < 8 || busy)
                }
            }.padding()
        }
        .onAppear { visible = true }.onDisappear { visible = false }
        .sheet(item: $found) { f in ResultView(lookup: f.lookup) { photoFor = f } }
        .sheet(item: $photoFor) { f in ConsentGate { PhotoView(barcode: f.code) } }
    }

    private func look(_ code: String, _ symbology: String?) {
        guard !busy, found == nil else { return }
        busy = true; error = nil
        Task {
            do {
                let l = try await API.shared.barcode(code, symbology: symbology, country: store.country)
                store.remember(l)
                found = Found(code: code, lookup: l)
                typed = ""
            } catch { self.error = error.localizedDescription }
            busy = false
        }
    }
}

struct BarcodeScanner: UIViewControllerRepresentable {
    static let symbologies: [VNBarcodeSymbology] = [.ean13, .ean8, .upce, .itf14]
    let paused: Bool
    let onCode: (String, String?) -> Void

    func makeUIViewController(context: Context) -> DataScannerViewController {
        let c = DataScannerViewController(recognizedDataTypes: [.barcode(symbologies: Self.symbologies)], qualityLevel: .balanced, isHighlightingEnabled: true)
        c.delegate = context.coordinator
        return c
    }
    func updateUIViewController(_ c: DataScannerViewController, context: Context) {
        context.coordinator.onCode = onCode
        if paused { c.stopScanning() } else if !c.isScanning { try? c.startScanning() }
    }
    static func dismantleUIViewController(_ c: DataScannerViewController, coordinator: Coordinator) { c.stopScanning() }
    func makeCoordinator() -> Coordinator { Coordinator(onCode: onCode) }

    final class Coordinator: NSObject, DataScannerViewControllerDelegate {
        var onCode: (String, String?) -> Void
        init(onCode: @escaping (String, String?) -> Void) { self.onCode = onCode }
        func dataScanner(_ s: DataScannerViewController, didAdd added: [RecognizedItem], allItems: [RecognizedItem]) {
            for case .barcode(let b) in added {
                guard let code = b.payloadStringValue else { continue }
                onCode(code, b.observation.symbology == .upce ? "upce" : nil)
                return
            }
        }
    }
}
