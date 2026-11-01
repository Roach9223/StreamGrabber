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
4. Play (AirPlay 2, tvOS 18 and later): RTSP SETUP with a timing port, connect to the TV's event channel and answer its requests, RECORD, then a second SETUP for a remote-control stream (type 130) that returns a streamID. Playback is queued with POST /command (binary plist nested under params.data): insertPlayQueueItem with the URL, setProperty actionAtItemEnd, setRate 1. The TV pushes playbackState (loading, playing, paused, stopped) and errors on the event channel; a playbackInfo command every 2 s answers there too with rate and position. Closing the session stops playback.
   The older POST /play plus GET /playback-info path is dead on tvOS 26: the TV answers /play with 200, never fetches the URL, gives 500 to every /playback-info and drops the socket after 30 s. pyatv 0.18 is broken the same way (pyatv issues 2821 and 2906, fix in PR 2846); the queue flow here follows node-appletv-remote's airplay-playback.ts, which its author measured on an AppleTV6,2 on tvOS 26.6.
   Event channel keys are named from the TV's side: we send with Events-Read-Encryption-Key and receive with Events-Write-Encryption-Key. With them swapped every TV message fails to decrypt and the TV tears the session down after 30 s.
5. Server: a second HTTP listener on 0.0.0.0 (random port) that serves only `/relay/`. The cast URL uses the local address that shares the most octets with the TV. Endpoints: GET /api/cast/devices, POST /api/cast/pair (PIN appears on the TV), POST /api/cast/pin, POST /api/cast, POST /api/cast/stop, GET /api/cast/status. The app stays up while a cast runs.
6. UI: a "Cast to a TV" card under the Stream card. TV picker filled by a scan on load, Cast button, PIN row that appears on first cast, Stop while casting, status line polled every 3 s.

## Tests

`tools/test-airplay.js`: TLV8 split at 255, binary plist round trip including 2-byte refs, SRP against a minimal server side (same key and proofs), HAP framing across split reads and tampering, HTTP and RTSP message parsing.

Live on JoshTV (Nov 1, 2026): pairing with the PIN, Apple's sample HLS stream straight from the module (loading to playing in 2 s, position advancing for 30 s), then a totalsportek stream through the LAN relay from the app (TV fetched the playlist and segments from 192.168.50.58, playing past 50 s).

## Open

- Windows Firewall: node.exe already has an inbound Allow rule on the Public profile, which is where the Wi-Fi adapter sits, so the relay is reachable. The packaged exe has no rule yet; the first cast from it will raise the Windows prompt.
- Other TVs (Samsung AirPlay, Chromecast, DLNA) are out of scope for this pass.
- Rebuilding the exe and the version bump are Josh's call.
