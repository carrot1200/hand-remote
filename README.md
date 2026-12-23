# Hand Remote

Control videos with your hand, using a camera. No touching, no remote.

There are three versions:

- **[Desktop app](desktop/README.md)** (Windows): an assistant you talk to, that also controls the whole laptop by hand, runs a free AI on your own computer, and keeps learning. [Download](https://github.com/carrot1200/hand-remote/releases/download/desktop-v0.1.0/HandRemoteDesktop-Setup.exe)
- **Chrome extension** (`chrome-extension/` folder): works on any website in Chrome on a computer, including Netflix, Prime Video, Disney+ and YouTube.
- **Web page**: [carrot1200.github.io/hand-remote](https://carrot1200.github.io/hand-remote). Open it on your phone, paste a YouTube link or open a video file, and control it by hand. It can only control videos inside the page itself.

## Install the Chrome extension

1. On this page, click the green **Code** button, then **Download ZIP**. Unzip it.
2. In Chrome, go to `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the `chrome-extension` folder from the unzipped files.
5. Click the puzzle-piece icon in Chrome's toolbar and pin **Hand Remote**.
6. Click the Hand Remote button, then **Turn on**. The first time, a settings tab opens: click **Allow the camera**, allow it, and pick your camera from the list.

The Hand Remote button shows your camera with the hand it sees, and how many frames a second the camera sends.

### Update to a new version

1. Download the ZIP again and unzip it.
2. Copy the new `chrome-extension` folder's files over your old ones, in the same folder. This keeps your camera permission and settings.
3. In `chrome://extensions`, click the round reload arrow on the Hand Remote card.

### Mouse for the whole computer (Windows, optional)

If the [desktop app](desktop/README.md) is running, you don't need this: the extension leaves the mouse to it.

Pointing moves a pointer inside web pages. To move the **real mouse** everywhere (Chrome's tabs and buttons, Chrome's own pages, other apps), set up the small helper once:

1. Open the `chrome-extension` folder you loaded, then `windows-mouse`.
2. Double-click **install.bat**. If Windows warns you, click **More info**, then **Run anyway**.
3. In Hand Remote's settings, under "Mouse for the whole computer", click **Check again**. It should say **Connected**.

Then pointing moves the real mouse, a pinch is a real click, and holding the pinch drags. The helper is a short PowerShell script (`host.ps1`) that only moves and clicks the mouse; Chrome starts it while Hand Remote is on. To remove it, double-click **uninstall.bat**.

### Using an iPhone as the camera

- **Windows:** install an iPhone webcam app on both the phone and the computer, for example Camo or iVCam. Start it on both, then pick it as the camera in Hand Remote's settings.
- **Mac:** Continuity Camera is built in. Put the iPhone near the Mac and pick the iPhone in Hand Remote's settings.

## Which move does what

| Move | Does |
|---|---|
| ✋ Open hand (hold) | Play / pause |
| ✌️ Peace sign, fingers spread in a V (hold) | Presses the site's **Skip Intro**, **Skip Recap** or "Previously on" **Skip** button (and YouTube's Skip Ad) |
| ☝️ Point and move your hand | Moves a pointer on the page. It **stays where you leave it**, so you can lower your hand and pinch whenever you like |
| 🤏 Pinch thumb and index finger | Clicks where the pointer is. Pinch twice to double-click, hold to drag or scroll |
| ✊ Fist (hold) | Mute / unmute |
| 👍 Thumb up (hold) | Volume up (keeps going while you hold) |
| 👎 Thumb down (hold) | Volume down |
| 👍 Thumb out to your right, like hitchhiking (hold) | Next tab |
| 👍 Thumb out to your left (hold) | Previous tab |
| 👌 OK sign (hold) | Makes the video player full screen (like the player's own full screen button). Do it again to leave |
| 👆 Finger gun pointing up: index and middle finger out and held together (hold) | Scroll up (keeps going while you hold) |
| 👇 Finger gun pointing down (hold) | Scroll down (keeps going) |
| 👈 Finger gun pointing to your left (hold) | Jump back 10 seconds (keeps going) |
| 👉 Finger gun pointing to your right (hold) | Jump ahead 10 seconds (keeps going) |
| ➡️ Flick right | Jump ahead 10 seconds |
| ⬅️ Flick left | Jump back 10 seconds |
| ⬆️ Flick up | Scroll down |
| ⬇️ Flick down | Scroll up |
| 🤟 Rock-on sign, thumb in or out (hold 1 second) | Lock the remote, so talking with your hands won't trigger anything |

"Hold" means keep the sign still for a moment. Flicks start from a still hand. To keep scrolling, flick again right away: bringing your hand back between flicks doesn't count. The finger gun and the peace sign use the same two fingers: together is the gun, spread apart is the peace sign. If you hold an open hand still for about half a second before a flick, it plays or pauses first, so flick right away or use the finger gun. You can change any of these in the settings.

Without the Windows helper, the pointer works inside web pages only, not on Chrome's own buttons or other apps (an extension can't move the real mouse by itself). Chrome only lets a page go full screen right after a key press or click, so for the OK sign (and for playing with sound on a page you haven't clicked yet) Hand Remote gives the page that press through Chrome's debugger: Chrome shows a "Hand Remote started debugging this browser" bar for a moment. That's why the extension asks for the debugger permission. It isn't used for anything else.

**Hide the on-screen status** with the switch in the toolbar button, or press `Alt+Shift+B`. `Alt+Shift+H` turns hand control on and off.

## Privacy

Hand tracking runs on your own computer or phone. Nothing from the camera is uploaded anywhere. The hand tracking library (Google's MediaPipe) normally sends Google small usage reports, not pictures; both the extension and the web page block those.

## Limits

- On an iPhone or iPad, no website or app can control other apps (like the Netflix app) or keep the camera running in the background. That's why the phone version only controls videos inside its own page.
- Sites can change their buttons. If Skip Intro or Next Episode stops working on a site, that site probably changed its page.

## Credits

Hand tracking uses Google's [MediaPipe](https://ai.google.dev/edge/mediapipe) gesture recognizer (Apache 2.0, see `chrome-extension/lib/LICENSE`).
