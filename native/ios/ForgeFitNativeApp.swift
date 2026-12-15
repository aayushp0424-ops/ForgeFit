import SwiftUI
import WebKit
import UIKit

@main
struct ForgeFitNativeApp: App {
    var body: some Scene {
        WindowGroup { ForgeFitHealthWebView().ignoresSafeArea() }
    }
}

struct ForgeFitHealthWebView: UIViewRepresentable {
    fileprivate static let host = (Bundle.main.object(forInfoDictionaryKey: "WKAppBoundDomains") as? [String])?.first ?? ""
    static func trusted(_ url: URL?) -> Bool {
        guard let url, !host.isEmpty else { return false }
        return url.scheme == "https" && url.host == host && (url.port == nil || url.port == 443) && url.user == nil && url.password == nil
    }
    func makeCoordinator() -> Coordinator { Coordinator() }
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.limitsNavigationsToAppBoundDomains = true
        config.userContentController.addScriptMessageHandler(context.coordinator, contentWorld: .page, name: "forgefitHealth")
        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = context.coordinator
        if let url = URL(string: "https://\(Self.host)"), Self.trusted(url) { view.load(URLRequest(url: url)) }
        return view
    }
    func updateUIView(_ view: WKWebView, context: Context) {}
    static func dismantleUIView(_ view: WKWebView, coordinator: Coordinator) {
        coordinator.reset()
        view.configuration.userContentController.removeScriptMessageHandler(forName: "forgefitHealth", contentWorld: .page)
        view.navigationDelegate = nil
    }

    @MainActor final class Coordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
        private let reader = HealthKitStepsReader()
        private var optedIn = false
        private var prompting = false
        private var reading = false
        private var generation = 0
        fileprivate func reset() { optedIn = false; generation += 1 }
        private var active: Bool { UIApplication.shared.applicationState == .active }

        func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            if ForgeFitHealthWebView.trusted(action.request.url), action.targetFrame != nil {
                decisionHandler(.allow)
                return
            }
            decisionHandler(.cancel)
            if action.sourceFrame.isMainFrame, action.navigationType == .linkActivated,
               let url = action.request.url, url.scheme == "https", !ForgeFitHealthWebView.trusted(url) {
                UIApplication.shared.open(url)
            }
        }
        func webView(_ view: WKWebView, decidePolicyFor response: WKNavigationResponse,
                     decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
            decisionHandler(ForgeFitHealthWebView.trusted(response.response.url) ? .allow : .cancel)
        }
        private func confirm(in view: WKWebView?) async -> Bool {
            guard var controller = view?.window?.rootViewController else { return false }
            while let next = controller.presentedViewController { controller = next }
            return await withCheckedContinuation { continuation in
                let alert = UIAlertController(title: "Connect Apple Health?", message: "Allow ForgeFit to import daily step totals for the last seven days while this app is open. No other Health data is requested.", preferredStyle: .alert)
                alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in continuation.resume(returning: false) })
                alert.addAction(UIAlertAction(title: "Continue", style: .default) { _ in continuation.resume(returning: true) })
                controller.present(alert, animated: true)
            }
        }
        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                                   replyHandler: @escaping (Any?, String?) -> Void) {
            let origin = message.frameInfo.securityOrigin
            let view = message.webView
            func fail(_ code: String, _ detail: String) { replyHandler(["ok": false, "code": code, "error": detail], nil) }
            guard message.name == "forgefitHealth", message.frameInfo.isMainFrame, origin.protocol == "https",
                  origin.host == ForgeFitHealthWebView.host, origin.port == 0 || origin.port == 443,
                  ForgeFitHealthWebView.trusted(view?.url), let request = message.body as? [String: Any],
                  let operation = request["action"] as? String else {
                fail("untrusted", "Untrusted Health request."); return
            }
            switch operation {
            case "disconnect": reset(); replyHandler(["ok": true], nil)
            case "getStatus": replyHandler(["ok": true, "optedIn": optedIn], nil)
            case "requestPermission":
                guard active, !prompting else { fail("busy", "Open ForgeFit and try again."); return }
                if optedIn { replyHandler(["ok": true], nil); return }
                prompting = true
                let token = generation
                Task { @MainActor in
                    defer { prompting = false }
                    guard await confirm(in: view), generation == token else { fail("cancelled", "Connection cancelled."); return }
                    do {
                        try await reader.requestReadPermission()
                        guard generation == token else { fail("cancelled", "Connection cancelled."); return }
                        optedIn = true
                        replyHandler(["ok": true], nil)
                    } catch { fail("healthUnavailable", "Apple Health could not open permissions.") }
                }
            case "readRecentSteps":
                guard optedIn else { fail("notConnected", "Connect Apple Health for this session first."); return }
                guard active, !reading else { fail("busy", "Open ForgeFit and try again."); return }
                reading = true
                let token = generation
                Task { @MainActor in
                    defer { reading = false }
                    do {
                        let values = try await reader.recentSteps()
                        guard active, optedIn, generation == token, ForgeFitHealthWebView.trusted(view?.url) else {
                            fail("cancelled", "Apple Health import cancelled."); return
                        }
                        replyHandler(["ok": true, "steps": values], nil)
                    } catch { fail("readFailed", "Apple Health could not read steps right now.") }
                }
            default: fail("unsupported", "Unsupported Health request.")
            }
        }
    }
}
