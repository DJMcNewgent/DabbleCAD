import Capacitor
import UIKit
import WebKit

/// The one screen of the app: the web view that runs DabbleCAD, with the plugin it talks to.
class DabbleViewController: CAPBridgeViewController {

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(DabbleNativePlugin())

        #if targetEnvironment(simulator)
        // The build check starts the app in the simulator with "-dabbleCheck <name>"; the page
        // then tests itself (src/renderer/ioscheck.js). This is not part of the app on an iPad.
        let arguments = ProcessInfo.processInfo.arguments
        if let at = arguments.firstIndex(of: "-dabbleCheck"), at + 1 < arguments.count {
            let name = arguments[at + 1].filter { $0.isLetter || $0.isNumber }
            let script = WKUserScript(source: "window.dabbleCheck = '\(name)';", injectionTime: .atDocumentStart, forMainFrameOnly: true)
            webView?.configuration.userContentController.addUserScript(script)
        }
        #endif
    }

    /// The status bar, or the buttons of the window on iPadOS 26, take room at the top. The page
    /// is told how much, so nothing of it lies under them (src/renderer/platform.js).
    override func viewSafeAreaInsetsDidChange() {
        super.viewSafeAreaInsetsDidChange()
        let top = Int(view.safeAreaInsets.top.rounded(.up))
        // (plain script, so that it also runs, and does nothing, before the page has loaded)
        webView?.evaluateJavaScript("window.dispatchEvent(Object.assign(new Event('dabbleInsets'), { top: \(top) }))", completionHandler: nil)
    }
}
