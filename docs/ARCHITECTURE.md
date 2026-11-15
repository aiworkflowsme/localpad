# LocalPad architecture and integration

The starting workspace contained only AGENTS.md and an empty read-only sources directory. There was no game loop, framework, existing input manager, network stack, test suite, or multiplayer implementation to preserve. All new files live in localpad/. The insertion point for a game is its existing fixed physics step.

## Data flow

Pointer event → per-control contribution → radial normalization → mutable state → 28-byte packet → authenticated WebSocket → independent Player → game physics.

No UI framework is needed: native DOM controls keep input outside rendering. Down/up events flush immediately. Analog changes are coalesced to at most approximately 125 updates/second, with a 10 Hz state heartbeat when idle. No prediction or intentional smoothing is applied. Browser scheduling is not a real-time guarantee.

Protocol v1 packets use little endian fields: version u8, kind u8, sequence u32, diagnostic timestamp f64, buttons u32, four i16 axes, two u8 triggers. Identity and slot are bound to the authenticated socket rather than repeated or trusted in each packet. Sequence comparison uses modular uint32 arithmetic; duplicates and old states are rejected, including across wrap. Reconnect resets the sequence epoch. Short button edges are accumulated until the game calls endFrame, so a press and release between physics frames remain observable.

TCP/WebSocket is the implemented LAN transport: ubiquitous mobile support, simple local serving, binary frames, compression disabled. TCP head-of-line blocking remains a limitation on congested networks. A browser sender avoids building an application queue when bufferedAmount is high; the heartbeat retries the latest state. Native UDP/BLE adapters and an existing RTCDataChannel adapter implement the same transport contract. Signaling, native discovery, GATT services, native permissions, UDP authentication and transport failover are not implemented. Do not advertise these adapters as a complete Bluetooth product.

## Security and lifecycle

The CLI selects one private IPv4 interface and binds only that address; SDK defaults to loopback. Set LOCALPAD_HOST explicitly for multi-adapter/VPN hosts. There is no router port forwarding or cloud service. Pairing secrets are 256 random bits, expire after ten minutes, and arrive via URL fragment, not HTTP request URLs. The private admin link is separate. Keep that link on the host. Each controller receives its own resume secret and server-assigned controller ID. A connection cannot impersonate another controller by naming its ID. Host/Origin validation limits DNS rebinding and cross-origin socket access. Secrets and input travel in plaintext on HTTP; use a trusted LAN, or terminate HTTPS with a locally trusted certificate for stronger protection.

Maximum payload is 2 KiB, 300 messages/second per socket, 32 sockets, 12 pending/reserved controllers. All input packets and profile fields are validated. Unknown connection handshakes expire in five seconds. A silent phone is neutralized and disconnected after 750 ms by default (plus up to one 100 ms sweep). Normal close events clear immediately. Backgrounding, blur, layout editing, and slot changes send neutral states. A disconnected slot is reserved for 30 seconds. An eight-hour session expiry invalidates all clients; restarting generates entirely new secrets. Host approval is optional. SIGINT/SIGTERM clears states and closes server sockets.

HTTP/TCP cannot guarantee an immediate release through an already congested transport: the watchdog bounds held-input time. Games should subscribe to disconnect and apply their own pause policy. Do not infer packet loss from WebSocket sequence gaps: these count application-skipped states; TCP retransmissions are invisible here. RTT and jitter use one clock and a 30-sample window. The phone timestamp is diagnostic only; cross-device one-way latency is not computed.

## SDK

Import `LocalPadHost`, `Player`, `action`, packet helpers, and transport interfaces from `src/index.ts` (or built `dist/index.js`). Call `start`, then read `player(1)` through `player(4)` in physics. `isHeld`, `wasPressed`, `wasReleased` are physical input APIs. `action(player, binding)` resolves a logical action's mapping. Consume all edge readers before `endFrame()`. `haptic(playerId, pattern)` targets one phone. `stop()` releases network resources.

`examples/one-more-hill.ts` demonstrates steering, throttle, brake, handbrake, recovery, winch and camera assignments in a fixed timestep. The browser host playground uses `LocalPadGame` from `src/browser.ts`: a dedicated authenticated game connection receives 30-byte frames immediately (player ID, connected flag, 28-byte state). It does not wait for the 10 Hz diagnostics feed. Browser games pass the host's separate `gameToken`, read `player(id)` in their loop, and call `endFrame()`. The game key permits input subscription, not player administration. A game receiver that falls behind is disconnected and neutralizes all inputs. Existing hardware gamepads and keyboards can populate separate Player objects through `update`; game-owned source routing decides which source owns a slot.

Phone action mappings are sent at pairing and after editing. `host.getAction(1, 'ACCELERATE')` reads the authenticated player's mapping. `host.recommendProfile(profile)` includes a validated recommendation at pairing; the phone offers Use layout / Keep my layout. Recommendation never silently replaces the saved layout.

Unity/Godot native packages and system virtual gamepad drivers are not supplied. LocalPad controls games that integrate the SDK; it does not inject an Xbox controller into arbitrary installed games. A Windows virtual gamepad bridge requires a separately installed, supported driver and native process. Engine bridges should reuse v1 packet parsing and authenticate to the host.

## Layouts

Profiles use versioned JSON with normalized positions, labels, physical bindings, actions, size, rotation, opacity, locks, radial dead zones, response exponent, sensitivity, fixed/floating stick and haptics. Export/import is bounded and validated. Editing pauses gameplay. Layouts persist locally; storage failure is visible. Standard and themed presets share the familiar arrangement; Racing and One More Hill use vehicle labels, Shooter uses a precision right stick, Minimal reduces controls. Advanced controls are simple local primitives: toggle, 70 ms turbo, held chord macro, touchpad mapped as a relative stick, and four-direction radial selector. They are not full gesture recognizers or timed macro editors.

## Platform roadmap

On plain LAN HTTP, core pairing and control work offline. Service workers, installability and wake lock depend on secure context and device support. For direct HTTPS set LOCALPAD_TLS_CERT and LOCALPAD_TLS_KEY to PEM file paths for a certificate trusted by every device and valid for the host address. The server then uses HTTPS/WSS. No certificate trust configuration is changed automatically. Browser Bluetooth is not universal, especially on iOS. Native BLE should expose an authenticated GATT control/state characteristic and carry the same packet semantics. mDNS can be added by a desktop/native host; browser pages do not enumerate arbitrary nearby LAN games. QR remains the reliable discovery path. No real phone, BLE radio, or Wi-Fi latency measurement was available during automated development.

Verified platform references: [MDN secure contexts](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Secure_Contexts), [MDN Web Bluetooth](https://developer.mozilla.org/en-US/docs/Web/API/Web_Bluetooth_API).
