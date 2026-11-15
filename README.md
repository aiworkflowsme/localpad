# LocalPad

Reusable local phone-controller infrastructure: a TypeScript host SDK, authenticated binary WebSocket input, four player slots, QR pairing, touch controller and layout editor. No cloud runtime dependency.

## Run

Requires Node.js 22.12+ (tested with 22.19).

```powershell
cd "C:\Users\USER 1\.codex\.chatgpt-projects\g-p-6abb715e3cc08191941d7c77a195e83e\localpad"
npm install
npm run build
npm start
```

Open the **private host URL printed in the terminal** on your computer. Scan its QR using a phone on the same Wi-Fi, choose Player 1–4, and rotate to landscape. Repeat for four phones. Use the controller playground to see independent player input. The host UI can lock, rename, move/swap, remove, and vibrate controllers. For host approval set `$env:LOCALPAD_APPROVAL='1'` before launching.

The CLI automatically chooses a private network adapter. Override with `$env:LOCALPAD_HOST='192.168.1.20'` when needed; `$env:PORT='8787'` changes the port. Windows may request firewall permission: allow private-network access for Node when testing phones. Guest Wi-Fi/client isolation can block peers. Do not open a public router port. After a host restart or IP change, scan the new QR.

The included development preview may be loopback-only. Stop it and run `npm start` without a loopback override to connect real phones. Runtime assets are local; internet is needed only to install dependencies initially. For source edits, rebuild then reload (npm run dev runs the TypeScript host but serves built web assets).

Optional direct HTTPS: set LOCALPAD_TLS_CERT and LOCALPAD_TLS_KEY to trusted certificate/key PEM paths. The certificate must cover the chosen address and be trusted on each phone. This enables secure-context PWA/wake-lock features where the browser supports them.

## Controller

Use Edit controls, select a control, drag it on the grid, and change its settings in the inspector. Changes are saved locally. Use Export/Import for JSON profiles. Both stick axes and triggers are analog; touch pressure mode is only as accurate as the device's pressure events. Controller test shows actual state and RTT diagnostics. Fullscreen, vibration, and wake lock activate only where supported. PWA shell/manifest are included; trusted HTTPS is needed for phone installation and service workers on normal LAN addresses.

## Integrate

```ts
import { LocalPadHost } from './src/index.js';
const pad = await new LocalPadHost({ address: '192.168.1.20', players: 4 }).start();
// Inside the game's fixed physics step:
const p1 = pad.player(1);
vehicle.steer = p1.leftStick.x;
vehicle.throttle = p1.rightTrigger;
if (p1.wasPressed('A')) jump();
pad.endFrame();
// When the game exits:
await pad.stop();
```

See [architecture and limitations](docs/ARCHITECTURE.md), [verification](docs/VERIFICATION.md), and [One More Hill example](examples/one-more-hill.ts). Run the example from this directory with `npx tsx examples/one-more-hill.ts`.

For browser, Phaser, Three.js or Electron renderers, import `LocalPadGame` from `src/browser.ts`, construct it with the host WebSocket URL and `host.gameToken`, and call `connect()`. Its `player(id)` and `endFrame()` match the game-facing input model. Keep the game token with the trusted host game. Use `host.getAction(playerId, actionName)` for mappings edited by the phone, and `host.recommendProfile(profile)` to offer a game layout during pairing.

## Verify

```text
npm run lint
npm run typecheck
npm test
npm run build
```

Tests exercise binary validation, dead zones, curves, sequence wrap/reorder, short button edges, simultaneous touches, overlapping bindings, all four socket clients, identity recovery, expiration, host restart, slot conflicts, host approval, input reset and haptic routing. `StressTransport` in src/diagnostics/stress.ts injects latency/jitter/drops for development only.

This is a working LAN implementation, not a certified universal gamepad replacement. Native BLE/UDP services, WebRTC signaling/failover, mDNS discovery, native engine packages, virtual Xbox drivers, and physical-phone performance certification remain future work. No Wi-Fi latency target has been measured or guaranteed.
