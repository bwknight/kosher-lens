import AVFoundation
import SwiftUI
import Vision

@MainActor struct LiveView: View {
    let active: Bool
    @Environment(Store.self) private var store
    @Environment(\.scenePhase) private var phase
    @State private var model = LiveModel()
    @State private var open: HistoryEntry?

    var body: some View {
        GeometryReader { geo in
            ZStack {
                Color.black
                if let problem = model.problem {
                    ContentUnavailableView { Label("Live scanning isn't available", systemImage: "camera.metering.unknown") } description: { Text(verbatim: problem) }.environment(\.colorScheme, .dark)
                } else {
                    CameraPreview(source: model.source)
                    ForEach(model.badges.visible, id: \.badge.id) { b, rect in
                        let r = Self.onScreen(rect, frame: model.frameSize, view: geo.size)
                        Button { open = HistoryEntry(lookup: Lookup(product: b.product, result: b.result), date: .now) } label: { LiveBadge(badge: b) }
                            .position(x: r.midX, y: r.midY)
                    }
                }
                VStack { Spacer(); if model.problem == nil { status.padding(.bottom, 16) } }
            }.clipped()
        }
        .environment(\.layoutDirection, .leftToRight) // Badge positions follow the camera picture, not the language.
        .onChange(of: running, initial: true) { _, on in if on { model.start(country: store.country) { store.remember($0) } } else { model.stop() } }
        .onDisappear { model.stop() }
        .sheet(item: $open) { ResultView(lookup: $0.lookup) }
    }
    private var running: Bool { active && phase == .active && open == nil }

    private var status: some View {
        HStack(spacing: 8) {
            if model.busy { ProgressView().tint(.white).controlSize(.small) }
            if let e = model.error { Text(verbatim: e) } else if model.badges.visible.isEmpty { Text("Move slowly along the shelf") } else { Text("Move closer to read small symbols") }
        }.font(.callout).foregroundStyle(.white).padding(.horizontal, 16).padding(.vertical, 10).background(.black.opacity(0.65), in: .capsule).padding(.horizontal)
    }

    /// Converts a frame fraction to view points for an aspect-fill preview.
    nonisolated static func onScreen(_ r: CGRect, frame: CGSize, view: CGSize) -> CGRect {
        guard frame.width > 0, frame.height > 0 else { return .zero }
        let s = max(view.width / frame.width, view.height / frame.height), w = frame.width * s, h = frame.height * s
        return CGRect(x: r.minX * w - (w - view.width) / 2, y: r.minY * h - (h - view.height) / 2, width: r.width * w, height: r.height * h)
    }
}

struct LiveBadge: View {
    let badge: Badges.Badge
    var body: some View {
        VStack(spacing: 2) {
            HStack(spacing: 4) {
                if badge.checking { ProgressView().controlSize(.mini).tint(badge.result.verdict.ink) } else { Image(systemName: badge.result.verdict.icon) }
                if badge.checking { Text("Checking symbol") } else { Text(badge.result.verdict.title) }
            }.font(.footnote.bold())
            if let n = badge.product.name { Text(verbatim: n).font(.caption2).lineLimit(1) }
        }
        .foregroundStyle(badge.result.verdict.ink).padding(.horizontal, 10).padding(.vertical, 6).frame(maxWidth: 150)
        .background(badge.result.verdict.color, in: .rect(cornerRadius: 10)).shadow(radius: 3).accessibilityElement(children: .combine)
    }
}

@MainActor @Observable final class LiveModel {
    private(set) var badges = Badges()
    private(set) var frameSize = CGSize.zero
    private(set) var busy = false
    private(set) var error: String?
    private(set) var problem: String?
    let source: FrameSource = {
        #if DEBUG
        if let p = UserDefaults.standard.string(forKey: "liveVideo") { return VideoSource(url: URL(fileURLWithPath: p)) }
        #endif
        return CameraSource()
    }()
    @ObservationIgnored private var scan = UUID()
    @ObservationIgnored private var country = "US"
    @ObservationIgnored private var remember: (Lookup) -> Void = { _ in }
    @ObservationIgnored private var codes: Set<String> = []
    @ObservationIgnored private var polling: Set<UUID> = []
    @ObservationIgnored private var running = false
    @ObservationIgnored private var session = 0
    @ObservationIgnored private var nextSend = Date.distantPast

    func start(country: String, remember: @escaping (Lookup) -> Void) {
        guard !running else { return }
        running = true; session += 1; self.country = country; self.remember = remember
        scan = UUID(); codes = []; badges = Badges(); error = nil; busy = false; nextSend = .distantPast
        let analyzer = FrameAnalyzer(), mine = session
        var n = 0
        source.onFrame = { [weak self] frame in
            // Runs on the source's queue. Only small values cross to the main actor.
            guard let r = analyzer.read(frame) else { return }
            n += 1
            let found = n % 8 == 0 ? Self.barcodes(frame) : []
            let size = CGSize(width: CVPixelBufferGetWidth(frame), height: CVPixelBufferGetHeight(frame))
            let wants = DispatchQueue.main.sync { MainActor.assumeIsolated { self?.took(r, size, found, mine) ?? false } }
            guard wants, let jpeg = analyzer.jpeg(frame) else { return }
            analyzer.markSent()
            DispatchQueue.main.async { MainActor.assumeIsolated { self?.send(jpeg, mine) } }
        }
        Task {
            do { try await source.start(); problem = nil } catch { problem = error.localizedDescription }
            if !running { source.stop() }
        }
    }

    func stop() {
        guard running else { return }
        running = false; busy = false
        source.stop()
    }

    /// Updates positions and says whether this frame should be sent.
    private func took(_ r: FrameAnalyzer.Reading, _ size: CGSize, _ found: [(String, String?, CGRect)], _ mine: Int) -> Bool {
        guard running, mine == session else { return false }
        if frameSize != size { frameSize = size }
        if r.cut { badges.clear() } else if r.motion != .zero { badges.move(by: r.motion) }
        for (code, symbology, box) in found where codes.insert(code).inserted { look(code, symbology, box, mine) }
        guard !busy, r.steady, r.changed, Date.now >= nextSend else { return false }
        busy = true
        sentAt = badges.offset
        nextSend = .now + 2
        return true
    }
    @ObservationIgnored private var sentAt = CGPoint.zero

    private func send(_ jpeg: Data, _ mine: Int) {
        let at = sentAt, scan = scan, country = country
        Task {
            do {
                let items = try await API.shared.frame(jpeg, scan: scan, country: country)
                guard mine == session, running else { return }
                error = nil
                badges.apply(items, frameOffset: at)
                for i in items { remember(Lookup(product: i.product, result: i.result)); if i.checking { poll(i.product.id, mine) } }
            } catch {
                guard mine == session, running else { return }
                self.error = error.localizedDescription
                nextSend = .now + 10 // Give a struggling server or connection time to recover.
            }
            busy = false
        }
    }

    private func look(_ code: String, _ symbology: String?, _ box: CGRect, _ mine: Int) {
        let at = badges.offset, scan = scan, country = country
        Task {
            do {
                let l = try await API.shared.barcode(code, symbology: symbology, country: country, scan: scan)
                guard mine == session, running else { return }
                badges.add(l, box: box, frameOffset: at); remember(l)
            } catch APIError.offline { codes.remove(code) } catch {}
        }
    }

    /// Waits for the second check of a symbol, then updates the badge.
    private func poll(_ id: UUID, _ mine: Int) {
        guard polling.insert(id).inserted else { return }
        Task {
            defer { polling.remove(id) }
            for _ in 0..<12 {
                try? await Task.sleep(for: .seconds(1.5))
                guard mine == session, running else { return }
                guard let l = try? await API.shared.product(id, country: country) else { continue }
                badges.update(l)
                if l.checking != true { remember(l); return }
            }
        }
    }

    private nonisolated static func barcodes(_ frame: CVPixelBuffer) -> [(String, String?, CGRect)] {
        let r = VNDetectBarcodesRequest()
        r.symbologies = BarcodeScanner.symbologies
        try? VNImageRequestHandler(cvPixelBuffer: frame).perform([r])
        return (r.results ?? []).compactMap { o in
            guard let c = o.payloadStringValue, o.confidence > 0.8 else { return nil }
            let b = o.boundingBox // Vision's origin is the bottom left.
            return (c, o.symbology == .upce ? "upce" : nil, CGRect(x: b.minX, y: 1 - b.maxY, width: b.width, height: b.height))
        }
    }
}

// MARK: - Frame sources

protocol FrameSource: AnyObject {
    var onFrame: ((CVPixelBuffer) -> Void)? { get set }
    var layer: CALayer { get }
    func start() async throws
    func stop()
}

struct CameraProblem: LocalizedError { let errorDescription: String? }

final class CameraSource: NSObject, FrameSource, AVCaptureVideoDataOutputSampleBufferDelegate {
    var onFrame: ((CVPixelBuffer) -> Void)?
    private let session = AVCaptureSession(), queue = DispatchQueue(label: "camera"), control = DispatchQueue(label: "camera.control")
    private var ready = false
    let layer: CALayer
    override init() {
        let l = AVCaptureVideoPreviewLayer(session: session)
        l.videoGravity = .resizeAspectFill
        layer = l
    }

    func start() async throws {
        guard await AVCaptureDevice.requestAccess(for: .video) else { throw CameraProblem(errorDescription: String(localized: "Allow camera access for KosherLens in the Settings app.")) }
        try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, Error>) in
            control.async {
                do { try self.configure(); self.session.startRunning(); done.resume() } catch { done.resume(throwing: error) }
            }
        }
    }
    func stop() { control.async { self.session.stopRunning() } }

    private func configure() throws {
        guard !ready else { return }
        guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back), let input = try? AVCaptureDeviceInput(device: device), session.canAddInput(input) else {
            throw CameraProblem(errorDescription: String(localized: "This device has no camera that KosherLens can use."))
        }
        session.beginConfiguration()
        defer { session.commitConfiguration() }
        session.sessionPreset = .hd1920x1080
        session.addInput(input)
        let out = AVCaptureVideoDataOutput()
        out.alwaysDiscardsLateVideoFrames = true
        out.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
        out.setSampleBufferDelegate(self, queue: queue)
        session.addOutput(out)
        if let c = out.connection(with: .video), c.isVideoRotationAngleSupported(90) { c.videoRotationAngle = 90 }
        if (try? device.lockForConfiguration()) != nil {
            if device.isFocusModeSupported(.continuousAutoFocus) { device.focusMode = .continuousAutoFocus }
            device.unlockForConfiguration()
        }
        ready = true
    }
    func captureOutput(_ o: AVCaptureOutput, didOutput s: CMSampleBuffer, from c: AVCaptureConnection) {
        if let b = CMSampleBufferGetImageBuffer(s) { onFrame?(b) }
    }
}

#if DEBUG
/// Plays a recorded shelf video in place of the camera, for the simulator: -liveVideo /path/to/video.mp4
final class VideoSource: FrameSource {
    var onFrame: ((CVPixelBuffer) -> Void)?
    let layer = CALayer()
    private let url: URL, queue = DispatchQueue(label: "video"), context = CIContext()
    private var playing = false
    init(url: URL) { self.url = url; layer.contentsGravity = .resizeAspectFill }

    func start() async throws {
        let asset = AVURLAsset(url: url)
        guard let track = try await asset.loadTracks(withMediaType: .video).first else { throw CameraProblem(errorDescription: "No video track in \(url.lastPathComponent)") }
        playing = true
        queue.async { [self] in
            while playing {
                guard let reader = try? AVAssetReader(asset: asset) else { return }
                let out = AVAssetReaderTrackOutput(track: track, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
                reader.add(out); reader.startReading()
                while playing, let s = out.copyNextSampleBuffer(), let b = CMSampleBufferGetImageBuffer(s) {
                    let began = Date.now, image = CIImage(cvPixelBuffer: b)
                    let shown = context.createCGImage(image, from: image.extent)
                    onFrame?(b)
                    DispatchQueue.main.async { CATransaction.begin(); CATransaction.setDisableActions(true); self.layer.contents = shown; CATransaction.commit() }
                    Thread.sleep(forTimeInterval: max(0, 1.0 / 15 - Date.now.timeIntervalSince(began)))
                }
            }
        }
    }
    func stop() { playing = false }
}
#endif

struct CameraPreview: UIViewRepresentable {
    let source: FrameSource
    final class Host: UIView {
        var content: CALayer? { didSet { oldValue?.removeFromSuperlayer(); if let content { layer.addSublayer(content) } } }
        override func layoutSubviews() { super.layoutSubviews(); CATransaction.begin(); CATransaction.setDisableActions(true); content?.frame = bounds; CATransaction.commit() }
    }
    func makeUIView(context: Context) -> Host { let v = Host(); v.clipsToBounds = true; v.content = source.layer; return v }
    func updateUIView(_ v: Host, context: Context) {}
}
