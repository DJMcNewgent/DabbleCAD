# Privacy

DabbleCAD does not collect anything about you. This page says exactly what the app does with
your files, the camera and the network, on every kind of device it runs on.

**In short:** no account, no analytics, no advertising, no tracking, and no server of ours that
the app talks to. Your designs stay on your device.

## What stays on your device

- **Your designs,** their earlier versions and your settings are stored on the device, in the
  app's own storage (on a computer: in the design library folder shown in Settings). They are
  never uploaded.
- **Files you import** (models, pictures, fonts, drawings) are read on the device and are not
  sent anywhere.
- **Files you export** go where you choose in the save screen of your device.

Deleting the app from an iPad or an Android device deletes the designs kept inside it. Export
what you want to keep first.

## Camera

The laser workspace can put a camera picture of the machine's bed under your drawing, so the
drawing can be lined up with the material. The camera is used only after you choose **Use
camera**, and it is turned off when you close that screen. The picture is kept in memory until
you remove it or close the app; it is not saved with the design and is not sent anywhere. The
app does not record sound.

## Network

The app works with no internet connection. It uses the network only when you ask for one of
these:

- **Your own machine.** When you connect to a laser or CNC controller by its network address,
  the app talks to that machine on your local network and sends it the job you start. Nothing
  else on the network is contacted.
- **Links.** A link in the app (to the project page, for example) opens in your web browser.
- **Checking for updates (computer versions only).** If you choose **Check for updates**, the
  app asks github.com whether a newer release exists and, if you agree, downloads it. GitHub
  sees your internet address, as any website you visit does.
- **The depth model (computer versions only).** If you choose to turn a photo into a relief
  with the optional AI model, the app asks first and then downloads the model once from
  huggingface.co. Your pictures are not uploaded: the model runs on your computer.

The iPad app and the Android app do neither of the last two: they are updated by the store or
by installing a newer file, and they do not offer the depth model.

## What is not in the app

No sign-in, no advertising, no analytics or crash reporting service, no tracking across apps or
websites, and no purchases.

## Children

The app does not collect personal information from anyone, children included.

## Changes and questions

If this ever changes, this page changes with the release that changes it; its history is
public in the project's repository. Questions and reports go to
[the project's issue page](https://github.com/DJMcNewgent/DabbleCAD/issues).
