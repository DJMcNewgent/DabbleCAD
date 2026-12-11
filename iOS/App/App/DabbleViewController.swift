import Capacitor
import UIKit
import WebKit

/// The one screen of the app: the web view that runs DabbleCAD, with the plugin it talks to.
class DabbleViewController: CAPBridgeViewController {

    #if targetEnvironment(simulator)
    private var checkName: String?
    #endif

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(DabbleNativePlugin())

        #if targetEnvironment(simulator)
        // The build check starts the app in the simulator with "-dabbleCheck <name>"; the page
        // then tests itself (src/renderer/ioscheck.js). This is not part of the app on an iPad.
        let arguments = ProcessInfo.processInfo.arguments
        if let at = arguments.firstIndex(of: "-dabbleCheck"), at + 1 < arguments.count {
            let name = arguments[at + 1].filter { $0.isLetter || $0.isNumber }
            checkName = name
            let script = WKUserScript(source: "window.dabbleCheck = '\(name)';", injectionTime: .atDocumentStart, forMainFrameOnly: true)
            webView?.configuration.userContentController.addUserScript(script)
        }
        #endif
    }

    #if targetEnvironment(simulator)
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        // the pictures for the App Store are taken with the iPad lying on its side, if the simulator agrees
        if checkName == "shots", let scene = view.window?.windowScene {
            scene.requestGeometryUpdate(.iOS(interfaceOrientations: .landscapeRight)) { error in
                print("The simulator stays upright: \(error.localizedDescription)")
            }
        }
    }
    #endif
}
