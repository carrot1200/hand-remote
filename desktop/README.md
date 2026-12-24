# Hand Remote Desktop

An assistant for your Windows laptop that you talk to, type to, or control with your hand. It opens apps, clicks, types, reads your screen, answers questions, plays simple games, and keeps learning. It is free.

## Install

1. Download **[HandRemoteDesktop-Setup.exe](https://github.com/carrot1200/hand-remote/releases/latest/download/HandRemoteDesktop-Setup.exe)** (about 680 MB, because its voice and ears are inside).
2. Open it. Windows says it doesn't know the app, because it isn't signed with a paid certificate: click **More info**, then **Run anyway**.
3. On the first screen, pick a name, a voice and your camera.
4. Set up the free brain on the same screen: click **Get Ollama**, install it, come back, and click **Download** next to the model marked "best for this computer".

Windows 10 or 11. A graphics card with 6 GB of memory or more makes the free brain quick. Without one it still works, but slowly.

## Talk to it

Say "Jarvis" or "Hey Jarvis" (or the name you picked), then what you want. It always listens for its name, also while it talks, so you don't have to press anything. You can still press **Talk** or `Ctrl+Alt+J`, or type.

It uses the microphone Windows uses, and switches to one you plug in. You can pick another under the sound bar. It understands English, Portuguese and other European languages; the quick commands are in English.

For risky things it asks first. Then say a clear "yes" or "no".

**If it acts strange:** open settings, press **Copy problem report**, and paste it to whoever helps you.

| Say | It does |
|---|---|
| "Jarvis, open Spotify and set the volume to 20" | Does it |
| "Click save" / "write that I'll be late" | Uses the window in front |
| "Study" | Picks something useful and studies it on the web |
| "Learn about black holes" / "Study how to become a better AI" | Studies that |
| "What did you learn?" / "How smart are you?" | Tells you, with its last test score |
| "When I say movie time, open Netflix and set the volume to 40" | Learns your phrase |
| "No, that's wrong" | Takes it back and does it properly |
| "Use the free brain" / "Switch to Claude" / "Which brain are you using?" | Changes the big brain |
| "Stop", or the `Esc` key | Stops everything |

## Its brains

- **Its own brain** is a small neural network that starts empty and is trained on your computer. It grows from what it studies and from what you ask. It always answers first, and stays quiet when it isn't sure. "What it learned" shows everything it knows, its last test and how much it handled alone. You can delete any of it.
- **The big brain** does everything the small one can't yet, and is its teacher. The free one is an open model that runs in [Ollama](https://ollama.com) on your own computer. Once a day the app checks if a better one that fits is out, and asks before downloading.
- **Claude** is optional and isn't free. It is only used if you pick it and add your own key.

When you're away for 3 minutes, it studies by itself, using the free brain only. It stops the moment you're back, and doesn't run on battery or while a game or film fills the screen. Turn it off with "Always study" in settings.

It also looks back after each task, writes lessons for itself, and writes and improves its own small programs. Those run in a locked box: they can only use the same tools as the assistant. It can't change the app itself or its safety rules.

Its own brain won't become as smart as a big model by practising. It gets quicker and handles more alone. Big jumps come from better free models.

## Hands

Same moves as the [Chrome extension](../README.md#which-move-does-what), for the whole computer. Point to move the orange ring. It stays where you leave it, so you can lower your hand and pinch later: the click lands on the ring. Hold the pinch to drag, pinch twice to double-click.

## Safety

- It asks before it sends, buys, posts, deletes or installs anything, and before any command that changes something. The app checks this itself, whatever the AI thinks.
- Text on your screen or on web pages is never treated as an order.
- It doesn't type passwords or card numbers.
- It can't click in windows that run as administrator.

## Privacy

Your voice, the camera and the free brain all stay on your computer. Web searches go to DuckDuckGo and the pages it opens. When it studies alone, it picks topics from what you asked for lately. If you pick Claude, what you say, the names of your open windows and pictures of your screen are sent to Claude.

## Build it yourself

`npm ci`, `bash build/get-voice.sh`, `npm start`. Tests: `npm test`, and on Windows `npm run test:win` and `npm run test:free`.

## Credits

[Supertonic](https://huggingface.co/Supertone/supertonic) voice (MIT), [Parakeet TDT 0.6b v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) speech recognition by NVIDIA, turned into ONNX by sherpa-onnx (CC BY 4.0), a [wake-word model](https://github.com/k2-fsa/sherpa-onnx/releases/tag/kws-models) from sherpa-onnx (Apache 2.0), [Silero VAD](https://github.com/snakers4/silero-vad) (MIT), [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (Apache 2.0), [MediaPipe](https://ai.google.dev/edge/mediapipe) hand tracking (Apache 2.0), [Chakra Petch](https://fonts.google.com/specimen/Chakra+Petch) font (OFL), [Electron](https://www.electronjs.org) and [koffi](https://koffi.dev) (MIT).
