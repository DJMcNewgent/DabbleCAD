import Capacitor
import Foundation
import UIKit
import WebKit

/// The native side of src/renderer/platform.js on iPad: designs are kept as files in the app's
/// own storage, exports are saved through the system "save to" screen, and a double tap or a
/// squeeze of the Apple Pencil is passed on to the page.
@objc(DabbleNativePlugin)
public class DabbleNativePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "DabbleNativePlugin"
    public let jsName = "DabbleNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "readText", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeText", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stageFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openUrl", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "minimize", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "insets", returnType: CAPPluginReturnPromise)
    ]

    private struct Failure: LocalizedError {
        let message: String
        var errorDescription: String? { message }
    }

    /// The call that opened the save screen, answered when that screen closes.
    private var saveCall: CAPPluginCall?
    /// The folder holding the copy that the save screen was given.
    private var exportFolder: URL?

    override public func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(appDidEnterBackground), name: UIApplication.didEnterBackgroundNotification, object: nil)
        DispatchQueue.main.async { [weak self] in
            guard let self = self, let view = self.webView else { return }
            let pencil = UIPencilInteraction()
            pencil.delegate = self
            view.addInteraction(pencil)
        }
    }

    // MARK: - Designs

    /// Resolve a relative path inside the app's storage, refusing anything that would leave it.
    private func resolve(_ path: String?) throws -> URL {
        guard let path = path, !path.isEmpty else { throw Failure(message: "No path given") }
        let support = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        let base = support.appendingPathComponent("dabblecad", isDirectory: true).standardizedFileURL
        let file = base.appendingPathComponent(path).standardizedFileURL
        guard file.path.hasPrefix(base.path + "/") else { throw Failure(message: "Path is outside the app's storage") }
        return file
    }

    private func isFile(_ url: URL) -> Bool {
        var folder: ObjCBool = false
        return FileManager.default.fileExists(atPath: url.path, isDirectory: &folder) && !folder.boolValue
    }

    @objc func readText(_ call: CAPPluginCall) {
        do {
            let file = try resolve(call.getString("path"))
            guard isFile(file) else {
                call.resolve(["text": NSNull()])
                return
            }
            call.resolve(["text": try String(contentsOf: file, encoding: .utf8)])
        } catch {
            call.reject(error.localizedDescription, nil, error)
        }
    }

    @objc func writeText(_ call: CAPPluginCall) {
        guard let text = call.getString("text") else {
            call.reject("No text given")
            return
        }
        do {
            let file = try resolve(call.getString("path"))
            try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
            // written beside the file and swapped in, so a crash never leaves half a design behind
            try Data(text.utf8).write(to: file, options: .atomic)
            call.resolve()
        } catch {
            call.reject(error.localizedDescription, nil, error)
        }
    }

    @objc func remove(_ call: CAPPluginCall) {
        do {
            let file = try resolve(call.getString("path"))
            if isFile(file) { try FileManager.default.removeItem(at: file) }
            call.resolve()
        } catch {
            call.reject(error.localizedDescription, nil, error)
        }
    }

    // MARK: - Saving an export

    /// The export that is waiting for its owner to choose where to save it.
    private var stagedFile: URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("dabblecad-export.tmp")
    }

    /// Add a piece ({ data: base64, first }) to the file that saveFile will save; "first" starts it afresh.
    @objc func stageFile(_ call: CAPPluginCall) {
        guard let text = call.getString("data"), let data = Data(base64Encoded: text, options: .ignoreUnknownCharacters) else {
            call.reject("The file data is not valid")
            return
        }
        do {
            if call.getBool("first", false) || !isFile(stagedFile) {
                try data.write(to: stagedFile)
            } else {
                let handle = try FileHandle(forWritingTo: stagedFile)
                defer { try? handle.close() }
                _ = try handle.seekToEnd()
                try handle.write(contentsOf: data)
            }
            call.resolve()
        } catch {
            call.reject("Could not prepare the file: " + error.localizedDescription, nil, error)
        }
    }

    /// Ask where to save the staged file ({ name }); resolves to { name }, or nothing when dismissed.
    @objc func saveFile(_ call: CAPPluginCall) {
        guard isFile(stagedFile) else {
            call.reject("There is nothing to save")
            return
        }
        let staged = stagedFile
        DispatchQueue.main.async {
            self.finishSave(named: nil) // an earlier screen that never answered
            guard let host = self.bridge?.viewController else {
                call.reject("The save screen could not be opened")
                return
            }
            // the save screen names the copy after the file it is given, so the staged file takes its name first
            let folder = FileManager.default.temporaryDirectory.appendingPathComponent("dabblecad-export", isDirectory: true)
            let file = folder.appendingPathComponent(Self.fileName(call.getString("name")))
            do {
                try? FileManager.default.removeItem(at: folder)
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                try FileManager.default.moveItem(at: staged, to: file)
            } catch {
                call.reject("Could not prepare the file: " + error.localizedDescription, nil, error)
                return
            }
            self.saveCall = call
            self.exportFolder = folder
            let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
            picker.delegate = self
            host.present(picker, animated: true) {
                // dragging the sheet down closes it without telling the picker's own delegate on every version
                picker.presentationController?.delegate = self
            }
        }
    }

    /// A name that is safe as one path component; the letters, spaces and dots of an ordinary name are kept.
    private static func fileName(_ wanted: String?) -> String {
        let cleaned = (wanted ?? "").components(separatedBy: CharacterSet(charactersIn: "/\\:\0")).joined(separator: "_").trimmingCharacters(in: .whitespacesAndNewlines)
        return cleaned.isEmpty || cleaned == "." || cleaned == ".." ? "design" : cleaned
    }

    private func finishSave(named name: String?) {
        guard let call = saveCall else { return }
        saveCall = nil
        if let folder = exportFolder { try? FileManager.default.removeItem(at: folder) }
        exportFolder = nil
        if let name = name {
            call.resolve(["name": name])
        } else {
            call.resolve()
        }
    }

    // MARK: - The rest

    @objc func openUrl(_ call: CAPPluginCall) {
        guard let text = call.getString("url"), let url = URL(string: text), let scheme = url.scheme?.lowercased(),
              ["https", "http", "mailto"].contains(scheme) else {
            call.reject("Only web and mail links can be opened")
            return
        }
        DispatchQueue.main.async {
            UIApplication.shared.open(url, options: [:]) { opened in
                if opened {
                    call.resolve()
                } else {
                    call.reject("No app can open this link")
                }
            }
        }
    }

    /// There is no Back button to leave the app with on an iPad; the page may still ask.
    @objc func minimize(_ call: CAPPluginCall) {
        call.resolve()
    }

    /// How much of the top of the screen belongs to the system: the status bar, or the buttons
    /// of the window on iPadOS 26. DabbleViewController tells the page when it changes.
    @objc func insets(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let top = self.bridge?.viewController?.view.safeAreaInsets.top ?? 0
            call.resolve(["top": Int(top.rounded(.up))])
        }
    }

    /// The page saves the open design when it is told the app is being left. iPadOS is asked
    /// for a few more seconds so that the save reaches the disk before the app is suspended.
    @objc private func appDidEnterBackground() {
        let app = UIApplication.shared
        var task = UIBackgroundTaskIdentifier.invalid
        let finish = {
            guard task != .invalid else { return }
            app.endBackgroundTask(task)
            task = .invalid
        }
        task = app.beginBackgroundTask(withName: "Save the open design", expirationHandler: finish)
        bridge?.triggerWindowJSEvent(eventName: "dabblePause")
        DispatchQueue.main.asyncAfter(deadline: .now() + 6, execute: finish)
    }
}

extension DabbleNativePlugin: UIDocumentPickerDelegate, UIAdaptivePresentationControllerDelegate {
    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        finishSave(named: urls.first?.lastPathComponent ?? "file")
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        finishSave(named: nil)
    }

    public func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        finishSave(named: nil)
    }
}

/// Apple Pencil (2nd generation and Pro): a double tap on its side, and a squeeze of the Pro,
/// reach the page as a "dabblePencil" event. The page decides what they do.
extension DabbleNativePlugin: UIPencilInteractionDelegate {
    /// Before iPadOS 17.5, which cannot say where the pencil is.
    public func pencilInteractionDidTap(_ interaction: UIPencilInteraction) {
        pencil("tap", wanted: UIPencilInteraction.preferredTapAction, at: nil)
    }

    @available(iOS 17.5, *)
    public func pencilInteraction(_ interaction: UIPencilInteraction, didReceiveTap tap: UIPencilInteraction.Tap) {
        pencil("tap", wanted: UIPencilInteraction.preferredTapAction, at: tap.hoverPose?.location)
    }

    @available(iOS 17.5, *)
    public func pencilInteraction(_ interaction: UIPencilInteraction, didReceiveSqueeze squeeze: UIPencilInteraction.Squeeze) {
        guard squeeze.phase == .ended else { return }
        pencil("squeeze", wanted: UIPencilInteraction.preferredSqueezeAction, at: squeeze.hoverPose?.location)
    }

    private func pencil(_ kind: String, wanted: UIPencilPreferredAction, at point: CGPoint?) {
        // "Off" in Settings > Apple Pencil is off here too, and a shortcut chosen there is run by iPadOS itself
        if wanted == .ignore { return }
        if #available(iOS 17.5, *), wanted == .runSystemShortcut { return }
        var data = "{\"kind\":\"\(kind)\""
        if let point = point { data += ",\"x\":\(Double(point.x)),\"y\":\(Double(point.y))" }
        data += "}"
        bridge?.triggerWindowJSEvent(eventName: "dabblePencil", data: data)
    }
}
