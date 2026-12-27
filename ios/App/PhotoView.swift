import PhotosUI
import SwiftUI

struct PhotoView: View {
    var barcode: String?
    @Environment(Store.self) private var store
    @State private var photos: [UIImage] = []
    @State private var picked: [PhotosPickerItem] = []
    @State private var camera = false
    @State private var busy = false
    @State private var error: String?
    @State private var result: Lookup?

    private var hint: LocalizedStringKey {
        switch photos.count {
        case 0: "1. Photograph the front of the package."
        case 1: "2. Photograph the kosher symbol up close."
        case 2: "3. Photograph the ingredients (optional)."
        default: "Ready to check."
        }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 20) {
                    Text(hint).font(.headline).frame(maxWidth: .infinity, alignment: .leading)
                    HStack(spacing: 12) {
                        ForEach(0..<3, id: \.self) { i in
                            Color(.secondarySystemBackground).aspectRatio(0.75, contentMode: .fit)
                                .overlay { if i < photos.count { Image(uiImage: photos[i]).resizable().scaledToFill() } else { Image(systemName: ["shippingbox", "seal", "list.bullet"][i]).font(.title).foregroundStyle(.secondary) } }
                                .clipShape(.rect(cornerRadius: 12))
                                .overlay(alignment: .topTrailing) { if i < photos.count { Button { photos.remove(at: i) } label: { Image(systemName: "xmark.circle.fill").font(.title2).symbolRenderingMode(.palette).foregroundStyle(.white, .black.opacity(0.6)) }.padding(6).accessibilityLabel("Remove photo") } }
                        }
                    }
                    if photos.count < 3 {
                        HStack {
                            if UIImagePickerController.isSourceTypeAvailable(.camera) { Button { camera = true } label: { Label("Take photo", systemImage: "camera").frame(maxWidth: .infinity) } }
                            PhotosPicker(selection: $picked, maxSelectionCount: 3 - photos.count, matching: .images) { Label("Choose photos", systemImage: "photo").frame(maxWidth: .infinity) }
                        }.buttonStyle(.bordered).controlSize(.large)
                    }
                    if let error { Text(verbatim: error).foregroundStyle(.red).frame(maxWidth: .infinity, alignment: .leading) }
                    Button { check() } label: { Group { if busy { ProgressView() } else { Text("Check product") } }.frame(maxWidth: .infinity) }.buttonStyle(.borderedProminent).controlSize(.large).disabled(photos.isEmpty || busy)
                }.padding(20)
            }
            .navigationTitle("Product photo")
            .fullScreenCover(isPresented: $camera) { CameraPicker { photos.append($0) }.ignoresSafeArea() }
            .sheet(item: Binding(get: { result.map { HistoryEntry(lookup: $0, date: .now) } }, set: { if $0 == nil { result = nil } })) { ResultView(lookup: $0.lookup) }
            .onChange(of: picked) { _, items in
                guard !items.isEmpty else { return }
                picked = []
                Task { for i in items { if let d = try? await i.loadTransferable(type: Data.self), let image = UIImage(data: d), photos.count < 3 { photos.append(image) } } }
            }
        }
    }

    private func check() {
        busy = true; error = nil
        let images = photos, country = store.country
        Task {
            do {
                let jpegs = await Task.detached { images.compactMap { $0.jpeg(maxEdge: 2400) } }.value
                let l = try await API.shared.photo(jpegs, barcode: barcode, country: country)
                store.remember(l)
                result = l
                // Keep the photos if a picture of the symbol could still help.
                if l.result.verdict != .unverified { photos = [] }
            } catch { self.error = error.localizedDescription }
            busy = false
        }
    }
}

extension UIImage {
    func jpeg(maxEdge: CGFloat) -> Data? {
        let scale = min(1, maxEdge / max(size.width, size.height))
        let target = CGSize(width: size.width * scale, height: size.height * scale)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        return UIGraphicsImageRenderer(size: target, format: format).jpegData(withCompressionQuality: 0.85) { _ in draw(in: CGRect(origin: .zero, size: target)) }
    }
}

struct CameraPicker: UIViewControllerRepresentable {
    let onImage: (UIImage) -> Void
    @Environment(\.dismiss) private var dismiss
    func makeUIViewController(context: Context) -> UIImagePickerController {
        let c = UIImagePickerController()
        c.sourceType = .camera
        c.delegate = context.coordinator
        return c
    }
    func updateUIViewController(_ c: UIImagePickerController, context: Context) {}
    func makeCoordinator() -> Coordinator { Coordinator(self) }
    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let parent: CameraPicker
        init(_ p: CameraPicker) { parent = p }
        func imagePickerController(_ c: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            if let i = info[.originalImage] as? UIImage { parent.onImage(i) }
            parent.dismiss()
        }
        func imagePickerControllerDidCancel(_ c: UIImagePickerController) { parent.dismiss() }
    }
}
