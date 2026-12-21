import Foundation
import Network
import CryptoKit

// Serve bundled web workers, models and language packs from the iPhone's loopback interface.
final class DeviceSite {
    static let port: UInt16 = 43871
    let bundle = Bundle.main.url(forResource: "Web", withExtension: nil)!
    let cache = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("KosherLens-v1")
    private let queue = DispatchQueue(label: "KosherLens.localAssets")
    private var listener: NWListener?
    private var active: URL?
    private var clients: [ObjectIdentifier: NWConnection] = [:]

    func start(_ ready: @escaping (Bool) -> Void) {
        listener?.cancel()
        let config = NWParameters.tcp
        config.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: Self.port)!)
        do {
            let server = try NWListener(using: config)
            listener = server
            active = current()
            server.stateUpdateHandler = { state in
                switch state {
                case .ready: DispatchQueue.main.async { ready(true) }
                case .failed: DispatchQueue.main.async { ready(false) }
                default: break
                }
            }
            server.newConnectionHandler = { [weak self] client in
                guard let self else { client.cancel(); return }
                let id = ObjectIdentifier(client)
                self.clients[id] = client
                client.stateUpdateHandler = { [weak self] state in
                    switch state {
                    case .cancelled, .failed: self?.clients.removeValue(forKey: id)
                    default: break
                    }
                }
                client.start(queue: self.queue)
                self.receive(client, Data())
                self.queue.asyncAfter(deadline: .now()+30) { [weak client] in client?.cancel() }
            }
            server.start(queue: queue)
        } catch { ready(false) }
    }

    func current() -> URL? {
        guard let id = try? String(contentsOf: cache.appendingPathComponent("current"), encoding: .utf8),
              id.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil else { return nil }
        return cache.appendingPathComponent(id)
    }
    func activate(_ directory: URL) { queue.sync { active = directory } }

    private func receive(_ c: NWConnection, _ partial: Data) {
        c.receive(minimumIncompleteLength: 1, maximumLength: 8192) { bytes, _, done, error in
            var data = partial
            if let bytes { data.append(bytes) }
            guard error == nil, data.count <= 16384 else { c.cancel(); return }
            guard let end = data.range(of: Data("\r\n\r\n".utf8)) else {
                if done { c.cancel() } else { self.receive(c, data) }
                return
            }
            let headers = String(decoding: data[..<end.lowerBound], as: UTF8.self).components(separatedBy: "\r\n")
            let line = headers[0].split(separator: " ")
            guard line.count == 3, line[0] == "GET",
                  headers.dropFirst().contains(where: { $0.lowercased() == "host: 127.0.0.1:\(Self.port)" }),
                  let path = line[1].split(separator: "?").first?.removingPercentEncoding,
                  path.hasPrefix("/") else { c.cancel(); return }
            let name = path == "/" ? "index.html" : String(path.dropFirst())
            guard name.range(of: "^[A-Za-z0-9_-]+(?:[./-][A-Za-z0-9_-]+)*$", options: .regularExpression) != nil else { c.cancel(); return }
            let override = self.active?.appendingPathComponent(name)
            let file = override.flatMap { FileManager.default.fileExists(atPath: $0.path) ? $0 : nil } ?? self.bundle.appendingPathComponent(name)
            let bytes = try? Data(contentsOf: file, options: .mappedIfSafe)
            let mime = ["html":"text/html", "js":"text/javascript", "mjs":"text/javascript", "wasm":"application/wasm","css":"text/css","json":"application/json","svg":"image/svg+xml","woff2":"font/woff2"][file.pathExtension] ?? "application/octet-stream"
            var response = Data("HTTP/1.1 \(bytes == nil ? "404 Not Found" : "200 OK")\r\nContent-Type: \(mime)\r\nContent-Length: \(bytes?.count ?? 0)\r\nConnection: close\r\nCache-Control: no-store\r\n\r\n".utf8)
            if let bytes { response.append(bytes) }
            c.send(content: response, completion: .contentProcessed { _ in c.cancel() })
        }
    }
}

struct CatalogInstaller {
    static func install(_ bytes: Data, into site: DeviceSite) throws -> URL {
        let invalid = NSError(domain:"Invalid catalog release", code:1)
        guard bytes.count <= 32_000_000,
              let obj = try JSONSerialization.jsonObject(with: bytes) as? [String:Any],
              obj["schema"] as? Int == 1, let files = obj["files"] as? [String:String],
              let versions = obj["versions"] as? [String:[String:Any]],
              ["IT","IL","CO"].allSatisfy({ versions[$0]?["date"] is String }),
              let date = obj["ajDate"] as? String, date.range(of:"^\\d{4}-\\d{2}-\\d{2}$",options:.regularExpression) != nil,
              let rows = obj["ajRows"] as? [[Any]], !rows.isEmpty,
              Set(["italy.json","colombia.json","vision/index.json","index.bin","r0.bin"]).isSubset(of:Set(files.keys)) else { throw invalid }
        let fm = FileManager.default
        try fm.createDirectory(at: site.cache, withIntermediateDirectories:true)
        let hash = SHA256.hash(data: bytes).map { String(format:"%02x",$0) }.joined()
        let dest = site.cache.appendingPathComponent(hash)
        let stage = site.cache.appendingPathComponent(UUID().uuidString)
        defer { try? fm.removeItem(at:stage) }
        try fm.createDirectory(at:stage.appendingPathComponent("vision"),withIntermediateDirectories:true)
        for (name,encoded) in files {
            guard ["italy.json","colombia.json","vision/index.json","index.bin"].contains(name) ||
                    name.range(of:"^r[0-9]{1,4}\\.bin$",options:.regularExpression) != nil,
                  let data = Data(base64Encoded:encoded), !data.isEmpty else { throw invalid }
            if name.hasSuffix(".json") { _ = try JSONSerialization.jsonObject(with:data) }
            else if !data.starts(with:[0x1f,0x8b]) { throw invalid }
            try data.write(to:stage.appendingPathComponent(name))
        }
        // Optional data section keeps the original catalog format readable by older apps.
        if let local = obj["israelLocal"] as? [String:Any], !local.isEmpty {
            let data = try JSONSerialization.data(withJSONObject:local)
            try data.write(to:stage.appendingPathComponent("israel-local.json"),atomically:true)
        }
        // Only the bundled templates execute. Downloaded values are serialized as JSON data.
        func value(_ key:String) throws -> String {
            guard let object = obj[key], JSONSerialization.isValidJSONObject(object) else { throw invalid }
            let data = try JSONSerialization.data(withJSONObject:object)
            return "JSON.parse(new TextDecoder().decode(Uint8Array.from(atob('" + data.base64EncodedString() + "'),c=>c.charCodeAt(0))))"
        }
        let scripts = [
            "versions.js":try "const listVersions=" + value("versions") + ";const byGTIN=" + value("codes") + ";",
            "catalog.js":try "const coCatalog=" + value("coCatalog") + ";",
            "country-data.js":try "const identities=" + value("identities") + ";",
            "ajdut.js":try "const ajdutLookup=(()=>{const m=new Map(" + value("ajRows") + ");return n=>{const r=m.get(n.padStart(14,'0'));return r?{name:r[1],note:r[2],source:'https://kosher.org.ar/producto/'+encodeURIComponent(r[0]),date:'" + date + "',authority:'Ajdut'}:null}})();"
        ]
        for (name,script) in scripts { try script.write(to:stage.appendingPathComponent(name),atomically:true,encoding:.utf8) }
        if !fm.fileExists(atPath:dest.path) { try fm.moveItem(at:stage,to:dest) }
        try hash.write(to:site.cache.appendingPathComponent("current"),atomically:true,encoding:.utf8)
        return dest
    }
}
