# Friends’ Book: nearby sharing, no hosting

## Current implementation

Each phone has a personal book and a separate Friends’ Book. Both are file-backed; there is no database. Friends’ Book is encrypted locally with TweetNaCl secretbox. Its local encryption key is stored in the OS-backed Expo SecureStore, separately from the encrypted file. Personal recipes and their JSON backups are not encrypted by this feature.

Nearby sharing works over a direct TCP connection on the same private IPv4 Wi-Fi network. The sending phone runs a temporary listener; there is no external server, cloud storage, rendezvous service, analytics or third-party discovery service. Internet access is not required. Both apps must remain in the foreground. A hotspot can work where the OS exposes a reachable private interface, but this must be tested on the intended phones. Guest/client-isolated networks and some VPNs block direct connections.

1. Add selected personal recipes to Friends’ Book, or create recipes there.
2. Open Friends’ Book → Share or receive nearby → Show a sharing QR code.
3. The other phone scans the code and compares the six funny words shown on both phones.
4. The recipient receives an encrypted snapshot, then confirms importing it.
5. To return contributions, swap roles and create a fresh QR code.

This is deliberate, manual snapshot exchange, not background or simultaneous live synchronisation. There is one Friends’ Book per device in this version. Anyone who receives a copy can modify and share it. No central owner, member roles, remote deletion or revocation is claimed.

## Invitation and encryption

A QR invitation contains a private LAN IP, temporary port, random single-session token, independent random 32-byte transfer key, a key-derived funny-word label and expiry time. The complete invitation can also be pasted. The funny words are a recognition label, not a password or a globally unique address. Words alone cannot locate a phone without a discovery service.

Show the QR directly to the intended recipient. It is a bearer secret: anyone who obtains the complete invitation while it remains usable can request the encrypted snapshot and decrypt it. Never log, publish or commit real invitations. Comparing the words helps identify the intended session; it is not an identity verification system.

Every share uses a fresh key and TweetNaCl's secretbox with a library-generated random nonce. Encryption covers recipe text and photo data. Transfer framing, message sizes, connection timeouts, limited simultaneous sockets and a maximum number of connection attempts constrain resource use. The listener binds to the selected private interface, expires after two minutes, accepts one authenticated transfer and closes when the sharing screen closes or the app leaves the foreground. If an authenticated transfer is interrupted, create a new invite. The LAN can observe traffic timing and sizes; the small connection request contains the temporary token.

The app uses Expo Crypto for secure randomness. It does not use Math.random for encryption keys, nonces or invitation tokens. Existing personal recipe IDs use Math.random only as an identifier suffix. The implementation uses established cryptographic libraries, but the application integration has not received an independent security audit.

## Merge rules

- Personal recipes never enter a transfer unless explicitly added to Friends’ Book.
- Unknown recipe IDs are added.
- Identical recipes are skipped; favourites are device-local.
- If an existing ID has different content, keep the local recipe and add a deterministic shared copy. Re-importing the same different version does not create another duplicate.
- Missing recipes do not delete local recipes.
- This deliberately avoids silently resolving concurrent edits. Users review retained versions themselves.

JPEG photos are resized and compressed when selected or imported from a website, embedded in recipe JSON and included inside the encrypted snapshot. Limits: roughly 1 MB per image, 1,000 recipes, 10 MB of plaintext snapshot and 16 MB of encrypted wire framing. Inputs are treated as untrusted and structurally validated. OS image decoding and camera/network behaviour still require device testing.

Imported source URLs and unscaled ingredient flags are preserved inside the encrypted book. Snapshots containing unscaled ingredients use version 2; the updated app still reads version 1. Older apps reject version 2 instead of treating unparsed quantities as numbers.

## Persistence and recovery

Friends’ Book is stored in `Documents/friends.encrypted.json`; the previous encrypted version is retained for manual recovery. Its key uses `WHEN_UNLOCKED_THIS_DEVICE_ONLY` on iOS via SecureStore. This storage is not a replacement for recovery: losing secure storage can make local files unreadable. Keep another copy with a trusted friend before uninstalling, resetting or changing phones. An export/recovery-key flow for Friends’ Book is not implemented yet. Do not promise that an ordinary OS backup can restore a usable Friends’ Book.

Revoking an invitation or deleting a local recipe cannot remove copies already received by someone else. No hosted infrastructure is provisioned or required.

## Remote sharing later

Remote sharing remains future work. Phones on different networks need connection-detail exchange and NAT traversal; simply being online does not guarantee a direct connection. We will not silently add a hosted rendezvous or relay. Any third-party service, hosting or changed privacy requirements must be discussed before adding them.

## Validation and release status

Automated checks cover recipe validation/scaling, encryption round trips, rejection of modified files and wrong keys, invitation validation, bounded framing, conflict-preserving merge behaviour and a real TCP transfer using the Node transport adapter. These verify integration and functional correctness, not the security of the underlying algorithms.

The project needs native development/standalone builds because the TCP module is not included in Expo Go. Android/iPhone physical pairing, QR camera use, local-network permission prompts, large-image transfers, hotspot support and interrupted-transfer behaviour must be tested on devices before release.
