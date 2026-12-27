import SwiftUI
import VisionKit
import Vision
import AVFoundation
import PhotosUI

let endpoint = URL(string:"https://kosher-lens-ver3-production.up.railway.app")!

struct Product: Decodable, Identifiable {
    let code, name, status, conditions, expiry, source: String
    var id: String { code }
    var color: Color { status == "Kosher" ? .green : status == "Not kosher" ? .red : .orange }
}

func normalized(_ text: String) -> String {
    text.lowercased().split { !$0.isLetter && !$0.isNumber }.joined(separator:" ")
}

@MainActor final class Scanner: ObservableObject {
    @Published var mode = "Barcode"
    @Published var results = [String:Product]()
    @Published var message = ""
    @Published var selected: Product?
    @Published var catalog = [Product]()
    @Published var candidates = [Product]()
    var pending = Set<String>()
    var session = UUID()

    func reset() {
        session = UUID()
        pending.removeAll()
        results.removeAll()
        candidates = []
        message = ""
        selected = nil
    }

    func suggest(_ text: String) -> [Product] {
        let line = " " + normalized(text) + " "
        return catalog.filter {
            let name = normalized($0.name)
            return name.count >= 5 && line.contains(" " + name + " ")
        }
    }

    func scan(_ code: String) {
        if results[code] != nil || pending.contains(code) { return }
        if mode == "Barcode" && (!pending.isEmpty || selected != nil) { return }
        let ticket = session
        pending.insert(code)
        message = "Checking…"
        Task {
            defer { if ticket == session { pending.remove(code) } }
            do {
                var req = URLRequest(url:endpoint.appendingPathComponent("scan"),timeoutInterval:10)
                req.httpMethod = "POST"
                req.setValue("application/json",forHTTPHeaderField:"Content-Type")
                req.httpBody = try JSONEncoder().encode(["code":code,"mode":mode])
                let (data,response) = try await URLSession.shared.data(for:req)
                guard ticket == session else { return }
                if (response as? HTTPURLResponse)?.statusCode == 400 {
                    message = "Check the barcode digits."
                    return
                }
                let p = try JSONDecoder().decode(Product.self,from:data)
                results[code] = p
                message = ""
                if mode == "Barcode" { selected = p }
            } catch {
                if ticket == session { message = "Lookup failed. Check your connection and retry." }
            }
        }
    }

    func photo(_ image: UIImage) async {
        reset()
        let ticket = session
        message = "Reading package…"
        let data = UIGraphicsImageRenderer(size:image.size,format: {
            let f = UIGraphicsImageRendererFormat()
            f.scale = 1
            return f
        }()).jpegData(withCompressionQuality:0.92) { _ in
            image.draw(at:.zero)
        }
        let (codes,text) = await Task.detached {
            let bars = VNDetectBarcodesRequest()
            bars.symbologies = [.ean8,.ean13]
            let words = VNRecognizeTextRequest()
            try? VNImageRequestHandler(data:data).perform([bars,words])
            return (bars.results?.compactMap(\.payloadStringValue) ?? [],
                    words.results?.compactMap{$0.topCandidates(1).first?.string}.joined(separator:" ") ?? "")
        }.value
        guard ticket == session else { return }
        for code in codes { scan(code) }
        if codes.isEmpty {
            candidates = suggest(text)
            message = candidates.isEmpty ? "Unverified. Try a clear photo of the barcode." : "Possible matches · Compare the barcode before selecting."
        }
    }
}

struct Camera: UIViewControllerRepresentable {
    @ObservedObject var model: Scanner
    let capture: Bool
    @Binding var shutter: Bool

    func makeUIViewController(context: Context) -> DataScannerViewController {
        let bar = DataScannerViewController.RecognizedDataType.barcode(symbologies:[.ean8,.ean13])
        let vc = DataScannerViewController(recognizedDataTypes:model.mode == "Live" ? [bar,.text()] : [bar],
            recognizesMultipleItems:model.mode == "Live",isHighFrameRateTrackingEnabled:true,
            isHighlightingEnabled:!capture)
        let ticket = model.session
        context.coordinator.work = Task { @MainActor in
            do {
                try vc.startScanning()
                for await items in vc.recognizedItems {
                    if Task.isCancelled { break }
                    context.coordinator.items = items
                    if !capture && ticket == model.session {
                        for item in items {
                            if case .barcode(let b) = item, let code = b.payloadStringValue { model.scan(code) }
                        }
                        context.coordinator.render(vc,model)
                    }
                }
            } catch { model.message = "Camera unavailable. Try a saved photo." }
        }
        return vc
    }
    func updateUIViewController(_ vc:DataScannerViewController,context:Context) {
        context.coordinator.render(vc,model)
        if capture && shutter && !context.coordinator.busy {
            context.coordinator.busy = true
            Task { @MainActor in
                shutter = false
                if let image = try? await vc.capturePhoto(), model.mode == "Photo" { await model.photo(image) }
                else { model.message = "Couldn’t capture. Try again." }
                context.coordinator.busy = false
            }
        }
    }
    func makeCoordinator() -> Delegate { Delegate() }
    static func dismantleUIViewController(_ vc:DataScannerViewController,coordinator:Delegate) {
        coordinator.work?.cancel()
        vc.stopScanning()
    }
    @MainActor final class Delegate {
        var work: Task<Void,Never>?
        var items = [RecognizedItem]()
        var busy = false
        func render(_ vc:DataScannerViewController,_ model:Scanner) {
            guard model.mode == "Live" else { return }
            let view = vc.overlayContainerView
            view.subviews.forEach{$0.removeFromSuperview()}
            for item in items {
                var title = ""
                var color = UIColor.systemOrange
                switch item {
                case .barcode(let b):
                    guard let code = b.payloadStringValue, let p = model.results[code] else { continue }
                    title = p.status + (p.conditions.isEmpty ? "" : " • Check limits")
                    color = UIColor(p.color)
                case .text(let t):
                    guard let p = model.suggest(t.transcript).first else { continue }
                    title = "Possible • " + p.name
                @unknown default: continue
                }
                let label = UILabel()
                label.text = "  " + title + "  "
                label.font = .boldSystemFont(ofSize:14)
                label.textColor = .black
                label.backgroundColor = color
                label.layer.cornerRadius = 8
                label.clipsToBounds = true
                label.sizeToFit()
                let pt = item.bounds.topLeft
                label.frame = CGRect(x:max(0,min(pt.x,view.bounds.width-label.bounds.width)),y:max(0,pt.y-30),width:min(view.bounds.width,label.bounds.width),height:26)
                view.addSubview(label)
            }
        }
    }
}

@main struct Lens: App {
    @StateObject var model = Scanner()
    @State var enabled = false
    @State var shutter = false
    @State var photo: PhotosPickerItem?
    @State var digits = ""
    var body: some Scene {
        WindowGroup {
            VStack(spacing:14) {
                HStack {
                    Label("KosherLens",systemImage:"viewfinder.circle.fill").font(.title.bold())
                    Spacer()
                    Button("Reset") { model.reset(); digits = "" }
                }
                Picker("Mode",selection:$model.mode) {
                    ForEach(["Barcode","Photo","Live"],id:\.self){ Text($0) }
                }.pickerStyle(.segmented).onChange(of:model.mode) { model.reset(); shutter = false }
                ZStack(alignment:.bottom) {
                    if enabled {
                        Camera(model:model,capture:model.mode == "Photo",shutter:$shutter).id(model.session)
                    } else {
                        ContentUnavailableView("Camera unavailable",systemImage:"camera",description:Text("Allow camera access on a supported iPhone or use a saved photo."))
                    }
                    if model.mode == "Photo" {
                        HStack {
                            PhotosPicker(selection:$photo,matching:.images){ Label("Library",systemImage:"photo") }
                            if enabled { Button("Take photo"){ shutter = true } }
                        }.buttonStyle(.borderedProminent).padding()
                    }
                }.frame(maxWidth:.infinity,maxHeight:.infinity).background(.thinMaterial).clipShape(RoundedRectangle(cornerRadius:24))
                Text(model.message.isEmpty ? (model.mode == "Live" ? "Pan slowly over barcodes. Tap a result for restrictions." : "Show a product barcode or enter its digits.") : model.message).font(.callout)
                if !model.results.isEmpty || !model.candidates.isEmpty {
                    ScrollView(.horizontal) {
                        HStack {
                            ForEach(Array(model.results.values).sorted{$0.code<$1.code}) { p in
                                Button { model.selected = p } label: {
                                    VStack { Text(p.status).bold().foregroundStyle(p.color); Text(p.name.isEmpty ? p.code : p.name) }
                                }.buttonStyle(.bordered)
                            }
                            ForEach(model.candidates) { p in
                                Button(p.name+" · "+p.code){ model.scan(p.code); model.candidates=[] }
                            }
                        }
                    }.fixedSize(horizontal:false,vertical:true)
                }
                HStack {
                    TextField("Barcode number",text:$digits).keyboardType(.numberPad).textFieldStyle(.roundedBorder)
                    Button("Check"){ model.scan(digits) }.buttonStyle(.borderedProminent).disabled(digits.isEmpty)
                }
                Text("Images stay on this iPhone. Barcodes and scan mode go to KosherLens.").font(.caption).foregroundStyle(.secondary)
            }.padding().tint(.teal)
            .task {
                enabled = await AVCaptureDevice.requestAccess(for:.video) && DataScannerViewController.isSupported && DataScannerViewController.isAvailable
                do {
                    let (data,_) = try await URLSession.shared.data(from:endpoint.appendingPathComponent("catalog"))
                    model.catalog = try JSONDecoder().decode([Product].self,from:data)
                } catch { model.message = "Label catalog unavailable. Try a barcode." }
            }
            .task(id:photo) {
                guard let photo else { return }
                if let data = try? await photo.loadTransferable(type:Data.self), let image = UIImage(data:data), model.mode == "Photo" {
                    await model.photo(image)
                }
                self.photo = nil
            }
            .sheet(item:$model.selected) { p in
                ScrollView {
                    VStack(spacing:16) {
                        Text(p.status).font(.largeTitle.bold()).foregroundStyle(p.color)
                        Text(p.name.isEmpty ? "Awaiting review" : p.name).font(.title2)
                        Text(p.code).monospacedDigit()
                        if p.status != "Unverified" {
                            Text(p.conditions).bold()
                            if p.status == "Listed" { Text("Regional list match only. Verify current eligibility with the source.") } else { Text("Valid through "+p.expiry+" UTC") }
                            if let url = URL(string:p.source) { Link("Check source",destination:url) }
                        }
                        Text("Confirm the exact variant, region and package markings.")
                        Button("Done"){ model.selected = nil }.buttonStyle(.borderedProminent)
                    }.padding(32)
                }.presentationDetents([.medium,.large])
            }
        }
    }
}
