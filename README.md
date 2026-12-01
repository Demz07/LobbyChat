# Pixel Lobby

A browser-based pixel lobby for text, emotes, and optional voice chat. Serve this directory using a static server, for example `python3 -m http.server 8000`, then open the site on localhost. Microphone access and some clipboard/Picture-in-Picture features require HTTPS or localhost.

Choose a character and create a 1-on-1 or group lobby, or join with a room code. Share the code or use the copy button to share an invite link. Tap the world to move, use the smile button for emotes, and enable the microphone when you want to talk. The host can change the world using the WORLD selector; everyone in the room sees the selection, including new arrivals. The character sprite sheets, emote icons, and three pixel-art backgrounds are stored locally in `assets/`. Each sprite sheet has four frames for idle, walk, sit, wave, love, mad, dance, and sleep, generated from the character artwork with `tools/build-sprites.py` (requires Pillow). The backgrounds retain their proportions across screen sizes; if an image cannot load, the lobby uses a procedural fallback.

The app loads PeerJS and the Silkscreen font from third-party CDNs and uses PeerJS's default signaling service. Peers exchange chat and voice directly through WebRTC; room codes are short and are not authentication. Do not treat a room as private or send sensitive information. The default configuration provides STUN but no TURN relay, so some networks cannot connect; configure a TURN service in `app.js` if needed.

## Checks

Run `node --check app.js` and `node --test tests/*.test.js` (Node.js 18 or later). For end-to-end verification, open two browser sessions on HTTPS or localhost, create and join a room, change the world as host, and check movement, chat, emotes, voice permissions, and leaving. Test on mobile as well as desktop; Picture-in-Picture support varies by browser.
