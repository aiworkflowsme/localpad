# Verification report — 29 September 2026

## Automated checks

Passed ESLint, strict TypeScript checking, Node test runner, and production Vite/TypeScript build. Fifteen tests pass. Runtime dependencies: ws (WebSocket server) and qrcode (local QR generation). Development dependencies provide TypeScript/build tooling, linting/formatting, and a DOM test environment. npm install audit reported zero vulnerabilities at installation.

Coverage includes binary roundtrip/malformed packets, bitmasks, radial dead zones/response curves, uint32 wrap and stale rejection, short press/release edges, profile serialization/validation, four independently connected socket clients, occupied-slot denial, haptics, identity recovery, watchdog release, recovery expiration, approval, locked slots, session expiration and host restart. A real LocalPadClient test forcibly terminates the socket and verifies automatic slot recovery and neutral state. DOM pointer tests exercise simultaneous left stick + right stick + trigger + A, ownership rejection, pointer cancellation and duplicate mappings. The browser-game channel test verifies immediate binary forwarding and disconnect neutralization, action mappings and recommended profiles.

## Browser verification

Used Codex's in-app Chromium browser, not a Playwright fallback. Verified QR URL generation, phone pairing, choosing P1, reload recovery, editing a trigger label, persistence across reload, controller test state, and a live left-stick drag moving only P1 in the host playground. P1 moved from 50% to approximately 54.38%; P2–4 stayed at 50%. After release, both sticks, both triggers and the button mask were all zero in Controller test.

Checked 1536×1024 desktop/reference dimensions, 844×390 phone landscape, and 390×844 portrait. The latter two fit without horizontal overflow. This is viewport emulation, not a physical-device certification. Temporary test controllers were removed; all four host slots were verified Ready to join. Production host started successfully on 192.168.1.138:8787. Synced sources and AGENTS.md were not changed.

Observed browser RTT samples were approximately 0.6–1.1 ms while both endpoints ran on the same computer, including requests to its own Wi-Fi interface address. One observed 30-sample window averaged about 0.94 ms RTT with 0.35 ms sample-difference jitter. These are local-process observations only: not phone Wi-Fi measurements, not one-way transport latency, not input-to-photon latency, and not a promise of 5–15 ms in use.

## Visual review

Built-in Image Gen produced `controller-concept.png`; `controller-render.png`, `controller-mobile.png` and `host-render.png` are browser screenshots. Both the concept and final controller were inspected with view_image. Reference/native-size comparison was 1536×1024. No screenshot is used as the application UI.

| Comparison | Result / correction |
| --- | --- |
| Palette | Charcoal background, restrained lime accents and muted borders retained. |
| Control arrangement | Staggered sticks, D-pad, ABXY diamond, shoulders and center controls retained; enlarged desktop controls after first comparison. |
| Typography | Enlarged desktop brand, status and toolbar/footer text to match the reference hierarchy. Mobile chrome intentionally scales down. |
| Icons | Replaced an initial text cross with an original rounded vector D-pad; added proper View/Menu vector glyphs. |
| Surfaces | Circular stick rings and low-contrast physical surfaces reproduced in CSS with no motion interpolation. Rectangular shoulder geometry is intentionally simpler than the concept's slanted shoulders. |
| Copy | Core labels retained. Added Players, Export, Import, Reset profile and Haptics to expose required functionality. Live status reports RTT rather than a fabricated number. |
| Responsive behavior | Landscape preserves thumb zones; portrait retains all controls and offers a rotation hint. No desktop rotation hint remains. |

The implementation was visually compared against the concept and preserves its main layout and design language. It is not claimed to be pixel-identical: functional toolbar additions, shoulder outlines, and center-label positioning are documented deviations. The concept is a working design reference, not a user-approved pixel specification.

Image Gen prompt: “UI concept for LOCALPAD local multiplayer phone controller utility. Single full landscape phone screen, 1536x1024. Pure code-native practical controls, no artwork needed. Dark charcoal #101416 background, restrained mint #b8f570 accents, system sans typography. Top slim bar LOCALPAD left; center P1 • Connected; right Edit controls and Fullscreen. Main spacious Xbox-inspired arrangement: LT LB top left and RB RT top right, large circular left stick left upper middle, cross D-pad left lower middle, small View and Menu center, four circular Y X B A buttons right upper middle, right stick right lower middle. Bottom narrow footer Standard profile and Controller test. Premium quiet physical surfaces with thin borders, legible labels, large thumb targets. No imagery or decorative metrics. This is design reference for working native HTML controls.”

## Remaining device and platform work

- Physical Android Chrome, iPhone Safari, iPad, multi-phone Wi-Fi, 2.4/5 GHz, OS backgrounding and phone-screen latency measurements remain untested.
- Trusted HTTPS server configuration is supported, but certificate provisioning/trust and PWA installation were not tested on real devices. Haptics/fullscreen/wake lock are capability-dependent.
- Native BLE/UDP services, WebRTC signaling/failover, native discovery, Unity/Godot packages and system virtual gamepad drivers are not implemented. Transport adapters/contracts are prepared.
- Touchpad/radial/macro controls are basic analog-stick/directional/held-chord implementations. A separate guided calibration wizard, latency graph, configurable grid/snap toggles, and richer sensor extensions remain product polish work; sensor types exist but sensors are disabled.
- Advanced profiles currently reuse the standard layout with targeted preset differences. Portrait uses responsive normalized layout rather than a separate saved layout per orientation.

Next optimization: measure actual phone event-to-packet and LAN RTT distributions under four simultaneous players, then compare unreliable unordered DataChannel/UDP transport under jitter. Do not substitute theoretical latency targets for these measurements.
