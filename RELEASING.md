# Preparing and publishing releases

The release process builds a Windows x64 installer and no-install ZIP, separate
macOS Intel and Apple Silicon DMGs/ZIPs, and a Linux x64 AppImage. Desktop editing works offline; dependency
installation, build-tool downloads, and GitHub publishing require internet.

## Local builds

Use Node.js 24.x and run `npm ci`. Build on the target operating system:

```sh
# Windows: installer + portable ZIP
npm run test:all
npm run package:win
npm run test:packaged

# macOS: DMG + ZIP for Intel and Apple Silicon
npm run test:all
npm run package:mac
npm run test:packaged

# Linux: x64 AppImage (prefix the test commands with xvfb-run -a when headless)
npm run test:all
npm run package:linux
npm run test:packaged
```

Output is `release/<package.json version>/`. `test:packaged` tests the unpacked app
matching the host CPU; building both Mac architectures on one Mac does not prove
that both run. CI uses separate native runners for that reason.

To test an extracted Windows ZIP rather than the unpacked build directory:

```powershell
node tools\test.js --app="C:\path\to\extracted\DabbleCAD.exe"
```

The renderer is bundled by Vite. electron-builder's explicit file list includes
only runtime files, the icon, metadata, and licenses. Development dependencies,
source test fixtures, local designs, and credentials are not release content.
`private: true` in package.json prevents accidental npm publication; it does not
make the GitHub repository private.

## Android

The Android app wraps the same renderer with [Capacitor](https://capacitorjs.com). The native
project is in `android/`; `src/renderer/platform.js` talks to its one plugin
(`DabbleNativePlugin.java`) for design storage and the system "save as" screen, and
`src/renderer/touch.js` turns finger gestures into the mouse input the editor already handles.

To build it you need JDK 21 and the Android SDK (install Android Studio, or the command-line
tools with `platforms;android-36` and `build-tools;36.0.0`). Set `ANDROID_HOME`, or put
`sdk.dir=...` in `android/local.properties`.

```sh
npm ci
npm run package:android            # release/<version>/DabbleCAD-<version>-android-debug.apk
node tools/android.js --release    # signed when the DABBLECAD_KEYSTORE variables are set
```

A debug APK installs on any device that allows apps from unknown sources, but each machine
signs it with its own debug key, so it cannot update an APK built elsewhere. Releases need one
permanent key. Create it once and keep it and its passwords safe; if it is lost, existing
installs can never be updated again:

```sh
keytool -genkeypair -v -keystore dabblecad-release.jks -alias dabblecad -keyalg RSA -keysize 4096 -validity 10000
```

For CI, add the repository variable `ANDROID_SIGNING` = `true` and the secrets
`ANDROID_KEYSTORE_BASE64` (the output of `base64 -w0 dabblecad-release.jks`),
`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`. A release tag then
builds, signs and verifies `DabbleCAD-<version>-android.apk` and adds it to the draft release.
Without the variable the workflow only builds a debug APK as a check, and releases contain the
desktop files alone. A failed Android build never blocks a desktop release.

The touch gestures are covered by `npm run test:touch` in the desktop harness. The APK itself
is not tested in CI; install it on a device or emulator before publishing a release with it.

## iPad (App Store)

The iPad app is the same renderer in a second Capacitor shell. The Xcode project is in `iOS/`:
`DabbleNativePlugin.swift` stores designs in the app's own folder, opens the Files screen for
**Export**, and passes on the Apple Pencil's double tap and squeeze; `src/renderer/platform.js`
and `src/renderer/touch.js` are shared with Android. It is built for iPad only (iPadOS 17 or
newer), with the bundle identifier `io.github.djmcnewgent.dabblecad`.

An iPad app can only be built on a Mac. You do not need one: the **iPad app** workflow
(`.github/workflows/ios.yml`) builds it on GitHub's Mac runners. On every pull request and every
push to `main` it

1. builds the app for the iPad simulator (`node tools/ios.js --simulator`),
2. starts it in a simulator, where the app tests itself (`node tools/ios-check.js`: storage,
   the 3D view, the modeller, export, the safe areas, the pencil's undo) and pictures of the
   screen are taken, and
3. checks that the App Store version compiles (`node tools/ios.js --archive`).

The results, the app's log and the pictures are in the run's `ipad-check` artifact. On a Mac
with Xcode the same commands work locally, and `npx cap open ios` opens the project in Xcode.

Every build takes its version from package.json, so there is nothing to change by hand for a
release (`npm version` also writes it into the Xcode project, for people who open that in Xcode).
The build number is the date and time of the build, so every upload has a higher one.

### Sending it to Apple, once

These steps need an Apple account and are done by hand, once. Nothing here is stored in the
repository.

1. **Join the Apple Developer Program** at <https://developer.apple.com/programs/enroll/>
   (99 USD a year; Apple may take a day or two to confirm your identity).
2. **Register the app's identifier.** At <https://developer.apple.com/account/resources/identifiers/list>
   press **+**, choose **App IDs**, then **App**. Description `DabbleCAD`, Bundle ID **Explicit**:
   `io.github.djmcnewgent.dabblecad`. No capabilities need to be ticked.
3. **Create the app.** At <https://appstoreconnect.apple.com/apps> press **+**, **New App**:
   platform **iOS**, the name as it should appear in the store, your language, the bundle ID
   from step 2, and any SKU (`dabblecad-ipad`).
4. **Make an API key** so the workflow can sign and upload. In App Store Connect open **Users
   and Access**, **Integrations**, **App Store Connect API**, **Team Keys**, press **+**, give it
   the **Admin** role (Apple's signing in the cloud needs an Admin key), and
   download the `.p8` file. It can be downloaded once only. Note the **Key ID** and the
   **Issuer ID** shown on that page, and your **Team ID** from
   <https://developer.apple.com/account> under Membership details.
5. **Give them to GitHub.** In the repository open **Settings**, **Secrets and variables**,
   **Actions**:

   | Kind | Name | Value |
   | --- | --- | --- |
   | Secret | `APPSTORE_KEY_ID` | The Key ID |
   | Secret | `APPSTORE_ISSUER_ID` | The Issuer ID |
   | Secret | `APPSTORE_KEY_P8` | The whole text of the `.p8` file, with its BEGIN and END lines |
   | Variable | `APPLE_TEAM_ID` | The Team ID |

   Then delete the `.p8` file from your computer or keep it somewhere safe. Never commit it
   (`*.p8` is ignored as a guardrail) and never paste it into an issue or a chat.

### Each release

1. Open **Actions**, **iPad app**, **Run workflow**, choose `main` and tick **Send this build
   to App Store Connect**. The workflow builds the App Store version, lets Apple sign it with the
   distribution certificate it keeps for your team, and uploads it. No certificate or
   provisioning profile is made or stored by hand.
2. After Apple has processed the build (usually under half an hour) it is listed in App Store
   Connect under **TestFlight**. Add yourself as an internal tester there and install it on an
   iPad with the TestFlight app. **Do this before submitting**: see what has not been tested,
   below.
3. In App Store Connect, on the app's page, fill in the version. [iOS/STORE.md](iOS/STORE.md) has
   text ready to paste for every field, and notes for Apple's reviewer:
   - **Screenshots:** the 13-inch iPad pictures from the `ipad-check` artifact of a run started
     with **Take the App Store screenshots** ticked (or your own). They show the iPad upright:
     iPadOS does not let an app turn the simulator on its side.
   - **Description, keywords, category** (Graphics & Design), **Support URL**
     (`https://github.com/DJMcNewgent/DabbleCAD/issues`) and **Privacy Policy URL**
     (`https://github.com/DJMcNewgent/DabbleCAD/blob/main/PRIVACY.md`).
   - **App Privacy:** answer **No, we do not collect data from this app**. That matches
     `PRIVACY.md` and the app's privacy manifest.
   - **Age rating:** answer the questions (nothing in the app is restricted), **Price:** free.
   - Do not name other phone or tablet systems in the description or the screenshots; Apple
     rejects that.
4. Choose the uploaded build, press **Add for Review**, then **Submit**. A person at Apple
   reviews it, usually within a day or two, and may ask questions or ask for changes.

The export-compliance question is answered in the app itself (`ITSAppUsesNonExemptEncryption`
is false: the app uses no encryption of its own).

### What has and has not been tested

- **Tested on every run:** the app builds with the current Xcode, starts in an iPad simulator
  and passes its own check there.
- **Tested in the desktop harness:** finger and pen gestures (`npm run test:touch`,
  `tools/smoke-pen.js`).
- **Not tested until you do it:** a real iPad and a real Apple Pencil (double tap, squeeze,
  hover and palm rejection cannot be tried in a simulator), the Files screens for Import and
  Export, the camera, a connection to a machine on your network, and the signing and upload step
  itself, which can only run once the key above exists. Try all of these from TestFlight before
  you press Submit.
- **Not available on the iPad:** USB connections to lasers and CNC machines (iPadOS does not
  offer them to web views; network controllers with a WebSocket port work), opening a slicer,
  fonts installed on the device, the optional depth model, and in-app updates (the App Store
  updates the app).

## GitHub Actions

`.github/workflows/build.yml` builds Windows x64, macOS Intel, macOS Apple Silicon,
and Linux x64. The Linux job runs the suites under Xvfb with software rendering.
Branch and manual builds also package and test the resulting apps, then upload
downloadable workflow artifacts. Pull requests run source tests without publishing.

A pushed `v*` tag additionally:

1. Verifies the tag is exactly `v` plus the version in package.json.
2. Runs the source and packaged suites offline on the native runners that can
   create a WebGL view.
3. Requires exactly the seven expected non-empty distributables.
4. Generates `SHA256SUMS.txt`.
5. Creates a **draft** GitHub Release with the files and `RELEASE_NOTES.md`.

No draft is made public automatically. Build jobs have read-only repository
permissions; only the final tag-release job has `contents: write`.
Actions are pinned to commit hashes. Review and update those pins periodically.
The local packaging scripts explicitly disable automatic publishing.

## First public push

Before uploading, review every file being committed. The ignore file is only a
guardrail, not a secret scanner. Do not include personal designs, credentials,
private keys, signing certificates, generated binaries, or dependency folders.

The following is a maintainer procedure, not something local packaging executes:

```sh
git add .gitignore .github LICENSE NOTICE README.md CONTRIBUTING.md SECURITY.md RELEASING.md RELEASE_NOTES.md THIRD_PARTY_NOTICES.md package.json package-lock.json electron-builder.json vite.config.mjs build electron src tools
git diff --cached --stat
git diff --cached --check
git diff --cached
git commit -m "Prepare DabbleCAD for its first public release"
git branch -M main
gh repo create DJMcNewgent/DabbleCAD --public --source=. --remote=origin --push --description "An offline, open-source alternative to Tinkercad for 3D design and 3D printing, plus laser projects and depth maps. Runs locally; no account needed."
```

If the repository or remote already exists, use it instead of creating another.
Enable GitHub Actions and private vulnerability reporting, then add repository
topics such as `cad`, `electron`, `3d-printing`, `laser`, and `offline`.
No personal token needs to be committed or pasted into a workflow.

## Release checklist

- Update package.json and package-lock.json together, and rewrite RELEASE_NOTES.md
  for that version. Review bundled component licenses.
- Run the five source suites and packaged suites. Review any expected test-error
  logs rather than suppressing them.
- Run `npm audit`. At initial preparation, electron-builder 26.18.0's build-tool
  dependency tree reports six moderate advisories from
  [minimatch glob amplification](https://github.com/advisories/GHSA-g3hv-75wg-m249).
  These packages are not shipped as app dependencies. Review upstream fixes;
  do not blindly run `npm audit fix --force`, which proposes a packager downgrade.
- Manually install/uninstall the Windows installer without deleting your design
  library. Test the ZIP after extraction into a clean folder.
- Launch both Mac builds on their respective hardware and verify OS trust behavior.
- Launch the AppImage on a desktop Linux system with a real GPU. `test:packaged`
  covers the unpacked app under software rendering, not the AppImage itself.
- Test offline launch, editing, save/reopen, file import/export, and native close/
  restart prompts. Keep known geometry limitations in the notes.
- Validate any claimed laser/controller support with appropriate supervised
  hardware testing; automated G-code checks alone are insufficient.
- Keep backups and do not claim that tests certify all geometry or machine safety.

After the source has been reviewed and pushed:

```sh
git tag v1.0.0
git push origin v1.0.0
```

Wait for all jobs to pass. Open the draft under Releases, inspect its seven files and
checksums, download and check the distributions, and publish the draft only when
ready. A rerun will not overwrite an existing release automatically: if creation
reports that a release already exists, inspect that release before taking action.

## Windows signing (Azure Artifact Signing)

Release tags sign the Windows installer and app with Azure Artifact Signing
(formerly Trusted Signing) when these are set under Settings > Secrets and
variables > Actions:

| Kind | Name | Value |
| --- | --- | --- |
| Variable | `AZURE_SIGN_ENDPOINT` | The account's regional endpoint, such as `https://eus.codesigning.azure.net` |
| Variable | `AZURE_SIGN_ACCOUNT` | Artifact Signing account name |
| Variable | `AZURE_SIGN_PROFILE` | Certificate profile name |
| Variable | `AZURE_SIGN_PUBLISHER` | Subject of the certificate, exactly as shown on the profile |
| Secret | `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET` | An Entra app registration (service principal) |

Give that app registration the **Artifact Signing Certificate Profile Signer**
role on the signing account (or the profile). The endpoint region must match the
region the account was created in. Nothing is signed until `AZURE_SIGN_ACCOUNT`
is set, and only `v*` tags sign: branch builds stay unsigned so the secrets are
never used on them. After signing, the workflow checks that the installer and
`DabbleCAD.exe` have a valid Authenticode signature and fails the build if not,
so a misconfiguration cannot ship an unsigned installer unnoticed. Check a
signed release by hand with `Get-AuthenticodeSignature` or the file's Properties
> Digital Signatures tab. SmartScreen reputation for a new publisher can still
take a while to build.

Branch builds remain unsigned, as described under Unsigned builds.

## Mac signing and notarization (Developer ID)

Release tags sign both Mac builds with an Apple **Developer ID Application** certificate, turn
on the hardened runtime and have Apple notarize the app, when these are set under Settings >
Secrets and variables > Actions. A Mac then opens the download without the "could not verify"
warning.

| Kind | Name | Value |
| --- | --- | --- |
| Variable | `MAC_SIGNING` | `true` |
| Secret | `MAC_CERT_P12` | The certificate and its private key as a `.p12` file, in base64 |
| Secret | `MAC_CERT_PASSWORD` | The password of that `.p12` file |
| Secret | `APPSTORE_KEY_ID`, `APPSTORE_ISSUER_ID`, `APPSTORE_KEY_P8` | The App Store Connect API key the iPad workflow already uses; Apple's notary service accepts it |

Getting the certificate, once (it needs the Apple Developer Program, and only the account
holder can make this kind):

1. Make a private key and a request on any computer with OpenSSL:
   `openssl genrsa -out developer-id.key 2048`, then
   `openssl req -new -key developer-id.key -out developer-id.csr -subj "/CN=DabbleCAD Developer ID/C=US"`.
2. At <https://developer.apple.com/account/resources/certificates/add> choose **Developer ID
   Application**, upload the `.csr` and download `developerID_application.cer`.
3. Put key and certificate into one `.p12` file with a password. macOS reads only the older
   encryption, so name it:
   `openssl x509 -inform DER -in developerID_application.cer -out developer-id.pem`, then
   `openssl pkcs12 -export -inkey developer-id.key -in developer-id.pem -keypbe PBE-SHA1-3DES -certpbe PBE-SHA1-3DES -macalg sha1 -out developer-id.p12`.
4. Give GitHub the base64 text of the `.p12` as `MAC_CERT_P12`, its password as
   `MAC_CERT_PASSWORD`, and set `MAC_SIGNING` to `true`. Keep the `.p12` and its password
   somewhere private and backed up, and delete the loose `.key`. Never commit any of them.

How it works: `tools/mac-signed-config.js` writes a copy of `electron-builder.json` without
the ad-hoc identity and with the hardened runtime, the entitlements in
`build/entitlements.mac.developer-id.plist` (what Electron needs, and the camera for the
laser's camera overlay) and notarization on. electron-builder finds the certificate through
`CSC_LINK`, signs, sends the app to Apple and attaches Apple's ticket to it. The next step
checks the result the way a user's Mac does (`codesign --verify`, `stapler validate`,
`spctl --assess`) and fails the build unless Gatekeeper answers "Notarized Developer ID", so a
missing or wrong certificate cannot quietly ship an unsigned app.

Nothing is signed until `MAC_SIGNING` is `true`, and only `v*` tags sign. To try it without a
release, start **Build and release** by hand with **Sign and notarize the Mac builds** ticked:
it signs, notarizes, checks and tests the Mac builds and publishes nothing. The certificate
runs out (the date is on the certificates page); apps signed before then keep working, but a
new certificate is needed for later releases. The signature shows the name of
the Apple Developer account, not the name of the project.

## Unsigned builds

Until signing is set up, builds are not signed by a trusted publisher:

- **Windows:** SmartScreen may warn about an unknown publisher.
- **macOS:** `identity: "-"` supplies an ad-hoc signature. It is not an Apple
  Developer ID signature and the app is not notarized. Gatekeeper may block it.

Only trust files from the official repository. Compare SHA-256 values:

```powershell
Get-FileHash .\DabbleCAD-1.0.0-win-x64-setup.exe -Algorithm SHA256
```

```sh
shasum -a 256 DabbleCAD-1.0.0-mac-arm64.dmg
```

Use the operating system's per-app approval flow only if you have verified and
trust the download. Do not instruct users to disable antivirus or Gatekeeper
globally. See [Apple's guidance on safely opening apps](https://support.apple.com/102445).
Managed computers may prohibit unsigned software; source builds are not a promise
that organizational restrictions can be bypassed.

Never commit signing credentials.

## winget

DabbleCAD is listed in the Windows Package Manager as `DJMcNewgent.DabbleCAD`
(`winget install DJMcNewgent.DabbleCAD`). Publishing a release runs
`.github/workflows/winget.yml`, which uses Microsoft's WingetCreate to open a pull
request against [microsoft/winget-pkgs](https://github.com/microsoft/winget-pkgs)
for the new version. Microsoft's validation and moderators then merge it.

Setup, once:

1. The package must already exist in winget-pkgs (the first version is submitted by hand).
2. Create a classic personal access token with only the `public_repo` scope on the
   account that owns the winget-pkgs fork.
3. Save it as the `WINGET_TOKEN` repository secret. Without it the workflow skips.

To resubmit a version, run the workflow by hand from the Actions tab with the tag.
## Build references

- [electron-builder](https://www.electron.build/) — this project pins stable 26.18.0;
  the website's default documentation may describe unreleased v27 options.
- [GitHub-hosted runner labels](https://docs.github.com/en/actions/reference/runners/github-hosted-runners).
- [GitHub CLI release command](https://cli.github.com/manual/gh_release_create).
