import Foundation
import Security

enum APIError: LocalizedError, Equatable {
    case offline, server(String)

    var errorDescription: String? {
        switch self {
        case .offline: String(localized: "Can't reach KosherLens. Check your connection and try again.")
        case .server("invalid_barcode"): String(localized: "That barcode wasn't read correctly. Try again.")
        case .server("store_barcode"): String(localized: "This barcode was printed by the store, so it can't identify the product. Take a photo instead.")
        case .server("ai_budget_reached"): String(localized: "Photo reading has reached its daily limit. Barcode scanning still works.")
        case .server("ai_unavailable"): String(localized: "Photo reading isn't available right now. Barcode scanning still works.")
        case .server("bad_image"): String(localized: "That photo couldn't be read. Try another one.")
        case .server("too_many_requests"): String(localized: "Too many scans at once. Wait a minute and try again.")
        case .server: String(localized: "Something went wrong. Try again.")
        }
    }
}

/// Talks to the KosherLens server using an anonymous device token.
actor API {
    static let shared = API()
    private let base = URL(string: Bundle.main.object(forInfoDictionaryKey: "APIBaseURL") as! String)!
    private let session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.timeoutIntervalForRequest = 90
        return URLSession(configuration: c)
    }()
    private var registration: Task<String, Error>?

    func barcode(_ code: String, symbology: String?, country: String, scan: UUID? = nil) async throws -> Lookup {
        var q = ["country": country]
        if let symbology { q["symbology"] = symbology }
        if let scan { q["scan"] = scan.uuidString.lowercased(); q["mode"] = "live" }
        return try await send("GET", "barcode/\(code)", query: q)
    }

    func product(_ id: UUID, country: String) async throws -> Lookup {
        try await send("GET", "products/\(id.uuidString.lowercased())", query: ["country": country])
    }

    func photo(_ jpegs: [Data], barcode: String?, country: String) async throws -> Lookup {
        var fields = ["country": country]
        if let barcode { fields["barcode"] = barcode }
        return try await send("POST", "photo", form: Multipart(fields: fields, jpegs: jpegs))
    }

    func frame(_ jpeg: Data, scan: UUID, country: String) async throws -> [LiveItem] {
        struct Reply: Decodable { let items: [LiveItem] }
        let r: Reply = try await send("POST", "live/frame", query: ["country": country, "scan": scan.uuidString.lowercased()], form: Multipart(fields: [:], jpegs: [jpeg]))
        return r.items
    }

    func report(_ id: UUID, message: String) async throws {
        struct Reply: Decodable { let ok: Bool }
        let body = try JSONSerialization.data(withJSONObject: ["productId": id.uuidString.lowercased(), "message": message])
        let _: Reply = try await send("POST", "reports", json: body)
    }

    private func send<T: Decodable>(_ method: String, _ path: String, query: [String: String] = [:], json: Data? = nil, form: Multipart? = nil, retry: Bool = true) async throws -> T {
        let token = try await deviceToken()
        var url = base.appending(path: "v1/\(path)")
        if !query.isEmpty { url.append(queryItems: query.map { URLQueryItem(name: $0.key, value: $0.value) }) }
        var req = URLRequest(url: url)
        req.httpMethod = method
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        if let json { req.httpBody = json; req.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        if let form { req.httpBody = form.body; req.setValue(form.contentType, forHTTPHeaderField: "Content-Type") }
        let (data, status) = try await perform(req)
        if status == 401, retry {
            Keychain.token = nil
            registration = nil
            return try await send(method, path, query: query, json: json, form: form, retry: false)
        }
        return try Self.decode(data, status)
    }

    private func perform(_ req: URLRequest) async throws -> (Data, Int) {
        do {
            let (data, res) = try await session.data(for: req)
            return (data, (res as? HTTPURLResponse)?.statusCode ?? 0)
        } catch let e as URLError where e.code == .cancelled { throw CancellationError() }
        catch is URLError { throw APIError.offline }
    }

    private struct Failure: Decodable { let error: String }
    private static func decode<T: Decodable>(_ data: Data, _ status: Int) throws -> T {
        guard (200..<300).contains(status) else { throw APIError.server((try? JSONDecoder().decode(Failure.self, from: data))?.error ?? "http_\(status)") }
        do { return try JSONDecoder().decode(T.self, from: data) } catch { throw APIError.server("bad_reply") }
    }

    /// Registers once, even when several requests start together.
    private func deviceToken() async throws -> String {
        if let t = Keychain.token { return t }
        if let registration { return try await registration.value }
        let task = Task {
            struct Reply: Decodable { let token: String }
            var req = URLRequest(url: base.appending(path: "v1/devices"))
            req.httpMethod = "POST"
            let (data, status) = try await perform(req)
            let reply: Reply = try Self.decode(data, status)
            Keychain.token = reply.token
            return reply.token
        }
        registration = task
        defer { registration = nil }
        return try await task.value
    }
}

struct Multipart {
    let body: Data, contentType: String
    init(fields: [String: String], jpegs: [Data]) {
        let boundary = "kl-\(UUID().uuidString)"
        var d = Data()
        for (k, v) in fields { d.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(k)\"\r\n\r\n\(v)\r\n".utf8)) }
        for (i, jpeg) in jpegs.enumerated() {
            d.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"photo\"; filename=\"\(i).jpg\"\r\nContent-Type: image/jpeg\r\n\r\n".utf8))
            d.append(jpeg)
            d.append(Data("\r\n".utf8))
        }
        d.append(Data("--\(boundary)--\r\n".utf8))
        body = d
        contentType = "multipart/form-data; boundary=\(boundary)"
    }
}

enum Keychain {
    private static let query: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: "com.kosherlens.device", kSecAttrAccount: "token"]
    private static var fallback: String? // Used only if the keychain refuses the write.
    static var token: String? {
        get {
            var out: AnyObject?
            let q = query.merging([kSecReturnData: true]) { $1 }
            guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return fallback }
            return String(data: d, encoding: .utf8)
        }
        set {
            SecItemDelete(query as CFDictionary)
            fallback = newValue
            guard let newValue else { return }
            SecItemAdd(query.merging([kSecValueData: Data(newValue.utf8), kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]) { $1 } as CFDictionary, nil)
        }
    }
}
