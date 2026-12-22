import UIKit
import WebKit
import VisionKit
import AVFoundation
import Vision

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = ScannerApp()
        window.makeKeyAndVisible()
        self.window = window
        return true
    }
}

final class ScannerApp: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, DataScannerViewControllerDelegate {
    private let site = DeviceSite()
    private let purchases = Purchases()
    private var updating = false
    private var checkedAtLaunch = false
    private var pendingCatalog: URL?
    private var endpoint: URL? {
        let configured = UserDefaults.standard.string(forKey:"catalogURL") ?? Bundle.main.object(forInfoDictionaryKey:"CatalogUpdateURL") as? String
        guard let configured, let url = URL(string:configured), url.scheme == "https", url.host != nil else { return nil }
        return url
    }
    private let home = URL(string: "http://127.0.0.1:43871/")!
    private var web: WKWebView!
    private let retry = UIButton(type: .system)
    private var handlingCode = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.userContentController.addScriptMessageHandler(purchases, contentWorld: .page, name: "billing")
        config.userContentController.add(self, name: "shareExamples")
        config.userContentController.add(self, name: "catalogUpdate")
        if DataScannerViewController.isSupported {
            config.userContentController.add(self, name: "scanProduct")
            let script = """
                const scanButton = document.querySelector('button[onclick="scan()"]');
                if (scanButton) scanButton.onclick = () => {
                    if (!document.querySelector('#country')?.value) { scan(); return }
                    window.webkit.messageHandlers.scanProduct.postMessage(document.documentElement.lang);
                };
                """
            config.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        }
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        purchases.web = web
        purchases.start()
        web.uiDelegate = self
        view.addSubview(web)
        web.translatesAutoresizingMaskIntoConstraints = false
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([web.topAnchor.constraint(equalTo: safe.topAnchor), web.bottomAnchor.constraint(equalTo: safe.bottomAnchor), web.leadingAnchor.constraint(equalTo: safe.leadingAnchor), web.trailingAnchor.constraint(equalTo: safe.trailingAnchor)])
        retry.setTitle("Couldn’t load KosherLens. Tap to retry.", for: .normal)
        retry.addTarget(self, action: #selector(loadHome), for: .touchUpInside)
        retry.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(retry)
        NSLayoutConstraint.activate([retry.centerXAnchor.constraint(equalTo: safe.centerXAnchor), retry.centerYAnchor.constraint(equalTo: safe.centerYAnchor)])
        loadHome()
    }
    @objc private func loadHome() {
        retry.isHidden = true
        site.start { [weak self] ready in
            guard let self else { return }
            if ready {
                self.web.load(URLRequest(url:self.home))
                if !self.checkedAtLaunch {
                    self.checkedAtLaunch = true
                    if let url = self.endpoint { self.refresh(url,manual:false) }
                }
            }
            else { self.retry.isHidden = false }
        }
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { retry.isHidden = false }
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { loadHome() }
    private func trusted(_ url: URL?) -> Bool {
        url?.scheme == home.scheme && url?.host == home.host && url?.port == home.port
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        if trusted(url) && action.targetFrame != nil {
            if action.targetFrame?.isMainFrame == true, let pendingCatalog, url?.path == "/" {
                site.activate(pendingCatalog)
                self.pendingCatalog = nil
            }
            decisionHandler(.allow); return
        }
        decisionHandler(.cancel)
        if action.navigationType == .linkActivated, let url, ["https","http"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
    }
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(origin.protocol == "http" && origin.host == home.host && origin.port == Int(DeviceSite.port) && frame.isMainFrame && type == .camera ? .prompt : .deny)
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "shareExamples", message.frameInfo.isMainFrame, trusted(message.frameInfo.request.url),
           presentedViewController == nil, let payload = message.body as? String, payload.utf8.count <= 500000 {
            let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            do {
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                let file = folder.appendingPathComponent("KosherLens-examples.json")
                try Data(payload.utf8).write(to: file, options: .atomic)
                let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
                sheet.popoverPresentationController?.sourceView = view
                sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
                sheet.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: folder) }
                present(sheet, animated: true)
            } catch { try? FileManager.default.removeItem(at: folder); notice("Could not export examples.") }
            return
        }
        if message.name == "catalogUpdate", message.frameInfo.isMainFrame, trusted(message.frameInfo.request.url) {
            configureUpdates()
            return
        }
        guard message.name == "scanProduct", message.frameInfo.isMainFrame, trusted(message.frameInfo.request.url), presentedViewController == nil else { return }
        let scanLanguage = message.body as? String ?? "en"
        AVCaptureDevice.requestAccess(for: .video) { [weak self] allowed in
            DispatchQueue.main.async {
                guard let self, self.presentedViewController == nil else { return }
                if allowed && DataScannerViewController.isAvailable { self.startNativeScan(language: scanLanguage) }
                else { self.web.evaluateJavaScript("manual()") }
            }
        }
    }
    private func configureUpdates() {
        guard !updating, presentedViewController == nil else { return }
        let dialog = UIAlertController(title: "Catalog updates", message: "Enter your server’s HTTPS catalog URL.", preferredStyle: .alert)
        dialog.addTextField { field in
            field.keyboardType = .URL
            field.autocapitalizationType = .none
            field.text = self.endpoint?.absoluteString
            field.placeholder = "https://your-domain/catalog/v1.json"
        }
        dialog.addAction(UIAlertAction(title:"Cancel",style:.cancel))
        dialog.addAction(UIAlertAction(title:"Update",style:.default) { _ in
            guard let url = URL(string: dialog.textFields?.first?.text ?? ""), url.scheme == "https", url.host != nil else {
                self.notice("Enter an HTTPS catalog URL."); return
            }
            UserDefaults.standard.set(url.absoluteString,forKey:"catalogURL")
            self.configureScanSharing()
            self.refresh(url,manual:true)
        })
        present(dialog,animated:true)
    }
    private func refresh(_ url:URL, manual:Bool) {
        guard !updating else { return }
        updating = true
        var request = URLRequest(url:url,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:12)
        let bundled = try? String(contentsOf:site.bundle.appendingPathComponent("bundled-revision.txt"),encoding:.utf8)
        if let revision = site.current()?.lastPathComponent ?? bundled {
            request.setValue("\""+revision+"\"",forHTTPHeaderField:"If-None-Match")
        }
        URLSession.shared.dataTask(with:request) { data,response,error in
            var message = "Update unavailable. Using the saved catalog."
            var installed:URL?
            if let reply = response as? HTTPURLResponse, reply.url?.scheme == "https", error == nil {
                if reply.statusCode == 304 { message = "Your catalog is up to date." }
                if reply.statusCode == 200, let data {
                    installed = try? CatalogInstaller.install(data,into:self.site)
                    if installed != nil { message = "Updated catalog downloaded." }
                }
            }
            DispatchQueue.main.async {
                self.updating = false
                if let installed {
                    self.pendingCatalog = installed
                    self.reloadWhenIdle()
                }
                if manual { self.notice(message) }
            }
        }.resume()
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        configureScanSharing()
        reloadWhenIdle()
    }
    private func configureScanSharing() {
        guard trusted(web.url) else { return }
        web.callAsyncJavaScript("globalThis.scanLog?.configure(url)", arguments: ["url": endpoint?.absoluteString ?? "https://kosher-lens-production.up.railway.app/"], in: nil, contentWorld: .page) { _ in }
    }
    private func reloadWhenIdle() {
        guard pendingCatalog != nil, presentedViewController == nil, trusted(web.url) else { return }
        web.evaluateJavaScript("if(document.readyState==='complete'){ const reload=()=>location.reload(); const dialog=document.querySelector('dialog'); if(dialog?.open){dialog.addEventListener('close',reload,{once:true})}else{reload()} }")
    }
    private func notice(_ text:String) {
        let dialog = UIAlertController(title:"Catalog",message:text,preferredStyle:.alert)
        dialog.addAction(UIAlertAction(title:"OK",style:.default))
        present(dialog,animated:true)
    }
    private func startNativeScan(language: String) {
        handlingCode = false
        let scanner = DataScannerViewController(recognizedDataTypes: [.barcode(symbologies: [.ean8,.ean13,.itf14])], recognizesMultipleItems: false, isHighlightingEnabled: true)
        scanner.delegate = self
        scanner.navigationItem.title = ["he": "הקישו על הברקוד של המוצר", "es": "Toca el código de barras del producto"][language] ?? "Tap the product barcode"
        scanner.navigationItem.leftBarButtonItem = UIBarButtonItem(barButtonSystemItem: .cancel, target: self, action: #selector(cancelScan))
        present(UINavigationController(rootViewController: scanner), animated: true) {
            do { try scanner.startScanning() } catch { self.fallbackToEntry(scanner) }
        }
    }
    @objc private func cancelScan() {
        (presentedViewController as? UINavigationController)?.viewControllers.compactMap { $0 as? DataScannerViewController }.first?.stopScanning()
        dismiss(animated: true)
    }
    private func fallbackToEntry(_ scanner: DataScannerViewController) {
        scanner.stopScanning()
        dismiss(animated: true) { self.web.evaluateJavaScript("manual()") }
    }
    func dataScanner(_ dataScanner: DataScannerViewController, becameUnavailableWithError error: DataScannerViewController.ScanningUnavailable) {
        fallbackToEntry(dataScanner)
    }
    func dataScanner(_ dataScanner: DataScannerViewController, didTapOn item: RecognizedItem) {
        guard !handlingCode, case .barcode(let barcode) = item, let value = barcode.payloadStringValue,
              value.range(of: "^(?:[0-9]{8}|[0-9]{12,14})$", options: .regularExpression) != nil else { return }
        handlingCode = true
        dataScanner.stopScanning()
        dismiss(animated: true) {
            guard self.trusted(self.web.url) else { return }
            self.web.callAsyncJavaScript("if (document.querySelector('#country')?.value) await lookup(code);", arguments: ["code":value], in: nil, contentWorld: .page) { _ in }
        }
    }
}
