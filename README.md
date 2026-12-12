# Quest Playground — IWSDK local-network sample

A TypeScript / IWSDK 1.2.0 VR sample based on Meta's official starter. It includes
three interactive stations, a walkable studio, spatial UI, and a flat-page
**Enter VR** button. The computer serves the app; Quest Browser renders it locally
on the headset. Exploring needs no APK or account. Voice chat uses your Convai
character and API key.

## Talk to Nikhil

Nikhil comes from [Convai's Reallusion demo](https://github.com/Conv-AI/Reallusion-web/tree/772e8d96349e9361e959f964a16eaf4c3eea464b).
During `npm ci`, the `prepare` script downloads the model and idle animation
from that revision, combines them, resizes the textures for Quest, and keeps
all 121 facial blendshapes. Run `npm run prepare` to regenerate `public/nikhil-121.glb`.
The browser loads the optimized model from the same host as the app.

Your Convai character ID controls the personality and voice. Nikhil appears
with any ID. The Web SDK requests [Convai ARKit lip sync](https://docs.convai.com/api-docs/plugins-and-integrations/web-plugins/convai-web-sdk/lipsync-and-blendshape).
The scene plays facial frames at the stream's frame rate. It maps 51 facial
channels by name, uses the tongue signal for the tongue bone, and combines
signals with idle blinks and smiles to animate the other 70 shapes. These
extra shapes are derived locally. If the stream has no frames during speech,
voice volume provides basic jaw motion until they arrive.

Run `npm test` on Node 22.12 or newer to check the generated rig and playback
with synthetic frames using the SDK queue. No API key is needed.

1. Open the [playground](https://dharmikcon.github.io/iwsdk-quest-sample/) in
   Quest Browser and expand **Convai voice chat** before entering VR.
2. Paste your character ID and Convai API key. Select **Connect voice**.
   Wait for **Connected. Mic off.** The browser has not opened the mic yet.
3. Select **Turn mic on** and allow the microphone prompt if shown.
   When **Mic on** appears, select **Enter VR**. You can also mute before
   entering if you prefer to start speaking later.
4. Look slightly down and right at the starting position. Tap **Mute mic**
   or **Turn mic on** with your index finger, point and pinch with either
   tracked hand, or aim a controller and press the trigger. The button turns
   green when the mic is live. Selecting Nikhil also toggles the mic.
5. Select **End chat** on the panel or exit VR to disconnect. To start a new
   session, return to the browser and enter your credentials again.

For hands, enable hand tracking on Quest, set the controllers down and keep
your hands in view. If the VR button says **Mic offline**, exit to the browser
and connect voice first.

Voice controls load independently of the VR scene. You can connect while the
scene loads. If the scene fails, you can still use the browser microphone
controls and reload the page when you want to retry VR.

The same setup works on the local HTTPS server. Desktop users can turn the mic
on and off from the form. If access is denied, enable the site's microphone
permission in Quest Browser and select **Turn mic on** again.

If **Contacting Convai** times out, check internet access. If **Joining the
voice room** times out, try another network or a hotspot. If **Starting
microphone** times out, close other apps using the mic and reconnect.
**Cancel** or **End chat** stops the current attempt.

For this personal test, the browser sends your key directly to Convai through
the Web SDK. The app does not save it in browser storage, a URL or the build.
Never commit a key. Each tester supplies their own credentials. For shared
access billed to one account, use [server-issued tokens](https://docs.convai.com/api-docs/plugins-and-integrations/web-plugins/convai-web-sdk/auth-tokens).

## Test on GitHub Pages

Open **https://dharmikcon.github.io/iwsdk-quest-sample/** in Quest Browser and
select **Enter VR**. This public HTTPS version works over the internet, so the
computer can be turned off and the headset does not need to share its Wi-Fi.
The local development certificate warning does not apply to GitHub Pages.

The `.github/workflows/pages.yml` workflow type-checks, builds, and publishes
`dist/` on every push to `main`, or when manually run from GitHub's Actions tab.
GitHub Pages must use **GitHub Actions** as its publishing source in repository
Settings → Pages. Relative asset URLs (`base: './'`) support the repository subpath.

## Run on Quest over Wi-Fi

```sh
cd iwsdk-quest-sample
npm ci                 # only needed on a fresh checkout
npm run dev:lan
```

1. Connect the computer and Quest to the same local network.
2. In another terminal, run `npm run dev:status`. Find `runtimeUrls.network`.
3. Open that **https://COMPUTER_IP:8081/** address in Quest Browser.
4. Accept the expected local development certificate warning using the browser's
   Advanced / Proceed option. IWSDK generates the certificate locally; it does
   not install a root certificate into your system trust store.
5. Select **Enter VR** and allow the immersive-session permission if prompted.

Keep the server terminal open. The fixed port is 8081; an occupied port fails
explicitly instead of silently changing the headset URL. `npm run dev:down`
stops a managed background session. Press Ctrl+C to stop a foreground session.

## Try the scene

- **Grab station:** aim the controller ray at a shape, hold the trigger, and
  move the controller. Release to let go. These are floating manipulable objects;
  gravity/throwing physics is disabled in this sample.
- **Nikhil station:** select to toggle your microphone during a chat. Without a
  chat, Nikhil plays a chime. He turns toward the viewer.
- **Spin station:** point at the ring and hold the trigger to rotate it.
- **Movement:** use the thumbsticks. The scene floor is registered as walkable.
- **Exit:** use the spatial panel's **Exit to Browser** control or the headset's
  system controls. Reload the page to reset the scene.

## Develop and verify

```sh
npm run dev            # desktop managed browser and scene editor
npm run typecheck
npm run build          # static output in dist/
npm run dev:status
npm run dev:down
```

Desktop testing uses IWER, IWSDK's browser-based headset emulator. It activates
on localhost and skips native Quest Browser. The `dev:lan` command serves the
same development app without opening a managed desktop browser. Use `dev:lan`
for headset development. To test `dist/`, serve it with an HTTPS static server:
ordinary HTTP static hosting cannot start immersive WebXR on a LAN IP.
Production hosting must also use HTTPS.

The LAN connection is for serving this single-user sample; it does not synchronize
multiple headsets. Some SDK assets, including controller profile visuals and UI
fonts, may need internet access on first load; fully offline operation is not
configured.

## If the headset cannot connect

- Use the computer's network IP, not `localhost` (which means the headset itself).
- Include `https://` and `:8081`, and accept the local certificate warning.
- Check `npm run dev:status` again if the computer changes Wi-Fi/IP address.
- Allow Node's incoming connection if the macOS firewall asks.
- Guest Wi-Fi, client isolation, corporate networks, and VPNs can block device-to-device access.
- If needed, connect an authorized Quest via USB with developer mode enabled,
  run `adb reverse tcp:8081 tcp:8081`, then open `https://localhost:8081/`
  in Quest Browser. Remove that fallback with `adb reverse --remove tcp:8081`.

## Edit the sample

- `iwsdk.config.json`: VR features, camera, scene and asset module selection.
- `public/scenes/nikhil.iwsdk.scene.json`: scene layout and interaction components.
- `src/scene-assets/`: procedural studio geometry.
- `src/guide.ts`: avatar animation and audio interaction.
- `src/voice.ts` handles the Convai Web SDK and browser microphone controls.
- `src/voice-system.ts` connects Nikhil and spatial panels to the voice session.
- `src/panel.ts`: spatial Enter/Exit controls.
- `src/launcher.ts` and `index.html`: page launcher, loading state and error feedback.
- `vite.config.ts`: LAN binding and fixed port; IWSDK's plugin supplies HTTPS.

References: [Meta's setup guide](https://developers.meta.com/vr/documentation/iwsdk/guides/01-project-setup/)
and [IWSDK headset testing](https://iwsdk.dev/guides/02-testing-experience).
