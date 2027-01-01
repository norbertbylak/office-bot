import CryptoKit
import ExpoModulesCore
import Foundation
import Security

// Trust only the leaf shown in the QR, even on an already trusted network.
// Keep this policy out of URLSession.shared and all proxy connections.
private final class OfficeTrust: NSObject, URLSessionTaskDelegate {
  let fingerprint: String

  init(_ fingerprint: String) {
    self.fingerprint = fingerprint
  }

  func urlSession(
    _ session: URLSession,
    didReceive challenge: URLAuthenticationChallenge,
    completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void
  ) {
    guard challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust,
          let trust = challenge.protectionSpace.serverTrust,
          let chain = SecTrustCopyCertificateChain(trust) as? [SecCertificate],
          let leaf = chain.first else {
      completionHandler(.cancelAuthenticationChallenge, nil)
      return
    }

    let digest = SHA256.hash(data: SecCertificateCopyData(leaf) as Data)
    guard digest.map({ String(format: "%02x", $0) }).joined() == fingerprint,
          SecTrustSetAnchorCertificates(trust, [leaf] as CFArray) == errSecSuccess,
          SecTrustSetAnchorCertificatesOnly(trust, true) == errSecSuccess,
          SecTrustSetPolicies(trust, SecPolicyCreateBasicX509()) == errSecSuccess,
          SecTrustEvaluateWithError(trust, nil) else {
      completionHandler(.cancelAuthenticationChallenge, nil)
      return
    }
    completionHandler(.useCredential, URLCredential(trust: trust))
  }

  func urlSession(
    _ session: URLSession, task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest,
    completionHandler: @escaping (URLRequest?) -> Void
  ) {
    completionHandler(nil)
  }
}

private func connection(_ pin: String, pairing: Bool = false) -> URLSession {
  let config = URLSessionConfiguration.ephemeral
  config.httpCookieStorage = nil
  config.urlCredentialStorage = nil
  config.urlCache = nil
  config.timeoutIntervalForRequest = 20
  if pairing {
    // The first scan can trigger the system local network permission prompt.
    config.waitsForConnectivity = true
    config.timeoutIntervalForResource = 30
  }
  return URLSession(configuration: config, delegate: OfficeTrust(pin), delegateQueue: nil)
}

public final class OfficeLanModule: Module {
  private var streams: [String: URLSession] = [:]

  public func definition() -> ModuleDefinition {
    Name("OfficeLan")
    Events("stream")

    AsyncFunction("post") { (address: String, pin: String, body: String, token: String?) async throws -> [String: Any] in
      guard let url = URL(string: address), url.scheme == "https" else {
        throw URLError(.badURL)
      }
      var request = URLRequest(url: url)
      request.httpMethod = "POST"
      request.httpBody = Data(body.utf8)
      request.setValue("application/json", forHTTPHeaderField: "Content-Type")
      if let token {
        request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
      }

      let session = connection(pin, pairing: token == nil)
      defer { session.finishTasksAndInvalidate() }
      let (data, response) = try await session.data(for: request)
      let ok = (response as? HTTPURLResponse)?.statusCode == 200
      return ["ok": ok, "body": String(decoding: data, as: UTF8.self)]
    }

    Function("open") { (id: String, address: String, pin: String, token: String) in
      guard let url = URL(string: address), url.scheme == "wss" else {
        throw URLError(.badURL)
      }
      let session = connection(pin)
      self.streams[id] = session
      let socket = session.webSocketTask(with: url)
      socket.resume()
      Task { [weak self] in
        do {
          try await socket.send(.string(token))
          while case let .string(text) = try await socket.receive() {
            self?.sendEvent("stream", ["id": id, "data": text])
          }
        } catch {
          // The shared client handles reconnects and revocation.
        }
        self?.sendEvent("stream", ["id": id, "code": socket.closeCode.rawValue])
      }
    }

    Function("close") { (id: String) -> Void in
      self.streams.removeValue(forKey: id)?.invalidateAndCancel()
    }

    OnDestroy {
      self.streams.values.forEach { $0.invalidateAndCancel() }
      self.streams.removeAll()
    }
  }
}
