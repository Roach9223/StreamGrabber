# Cast to Apple TV (AirPlay)

Branch `relay`. Josh's ask: "Add a streamcast so I can stream to my apple TV or any TV on network", then "Apple cast lets get it working apple tv is on and ready to test".

## What was found

- JoshTV at 192.168.50.81:7000 (AppleTV6,2, tvOS 26.6.1, flags 0x644, features bits 46 and 48). Pairing is mandatory: every unpaired request, including POST /play, gets 403.
- The Samsung S95B also advertises AirPlay. Untested.
- Playback is URL based: the TV fetches the stream itself, so it has to reach this PC over the LAN. The 127.0.0.1 relay cannot serve it.

## Design

One new module, `airplay.js`, Node built-ins only (crypto, net, dgram). Ported from pyatv's protocol code, not its dependencies.

1. Discovery: one mDNS `_airplay._tcp` query per LAN address, sockets bound to each IP. A single wildcard socket joined on every adapter (VirtualBox, WSL, the NIC) received nothing on Windows.
2. Pair-setup: POST /pair-pin-start, then SRP-6a (3072-bit group, SHA-512, user "Pair-Setup", the PIN as password) over /pair-setup M1 to M6. Our long-term Ed25519 key and the TV's key, identifier and our client id go in config.json under `airplay.<deviceid>`.
3. Pair-verify: X25519 exchange, Ed25519 signatures both ways, then ChaCha20-Poly1305 frames on the control socket (2-byte LE length as AAD, 8-byte LE counter nonce).
4. Play (AirPlay 2 sequence): RTSP SETUP with a timing port, connect to the TV's event channel and answer its requests, RECORD, POST /play with a binary plist (Content-Location, rate 1.0), /setProperty and /rate, then poll /playback-info once a second until the TV reports an error, stops, or drops the socket.
5. Server: a second HTTP listener on 0.0.0.0 (random port) that serves only `/relay/`. The cast URL uses the local address that shares the most octets with the TV. Endpoints: GET /api/cast/devices, POST /api/cast/pair (PIN appears on the TV), POST /api/cast/pin, POST /api/cast, POST /api/cast/stop, GET /api/cast/status. The app stays up while a cast runs.
6. UI: a "Cast to a TV" card under the Stream card. TV picker filled by a scan on load, Cast button, PIN row that appears on first cast, Stop while casting, status line polled every 3 s.

## Tests

`tools/test-airplay.js`: TLV8 split at 255, binary plist round trip including 2-byte refs, SRP against a minimal server side (same key and proofs), HAP framing across split reads and tampering, HTTP and RTSP message parsing. Live test on JoshTV is the real check.

## Open

- Windows Firewall has no rule for node.exe. If the TV cannot fetch the relay, the first cast needs the "allow" prompt or a rule.
- Other TVs (Samsung AirPlay, Chromecast, DLNA) are out of scope for this pass.
- Rebuilding the exe and the version bump are Josh's call.
