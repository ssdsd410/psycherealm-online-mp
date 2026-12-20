# PsycheRealm Online MP

Online multiplayer autonomous human civilization simulation game.

## Included Features
- Real-time multiplayer sync via Socket.io (`server.js` on Render.com + `index.html` on GitHub Pages)
- Player nickname profile, online player list per server room, and live room chat
- Immutable bot DNA (locked after creation; players can only delete their own bots)
- Family / Gen 2+ inheritance, nations, religions, economy, and wars
- Periodic JSON snapshot save (`data/worlds.json` when writable)
