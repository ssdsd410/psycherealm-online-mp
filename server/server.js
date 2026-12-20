const express = require("express");
const http = require("http");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { Server } = require("socket.io");

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, "data");
const SAVE_FILE = path.join(DATA_DIR, "world.json");

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const COLORS = ["#38bdf8", "#f43f5e", "#f59e0b", "#10b981", "#a855f7", "#fb923c", "#2dd4bf"];
const DEFAULT_STYLE = { skin: "#f1c27d", hair: "#1f130d", outfit: "#38bdf8" };

function rand(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function sanitizeStyle(style) {
  if (!style || typeof style !== "object") return { ...DEFAULT_STYLE };
  const hexRegex = /^#[0-9a-fA-F]{6}$/;
  return {
    skin: hexRegex.test(style.skin) ? style.skin : DEFAULT_STYLE.skin,
    hair: hexRegex.test(style.hair) ? style.hair : DEFAULT_STYLE.hair,
    outfit: hexRegex.test(style.outfit) ? style.outfit : DEFAULT_STYLE.outfit
  };
}

function normalizeLon(lon) {
  let norm = Number(lon);
  if (!Number.isFinite(norm)) return 0;
  while (norm > 180) norm -= 360;
  while (norm < -180) norm += 360;
  return norm;
}

function createInitialWorld() {
  return {
    tick: 0,
    day: 1,
    identities: {},
    entities: {},
    nations: [
      { id: "nat-solaria", name: "สาธารณรัฐโซลาเรีย", color: "#38bdf8", food: 200, gold: 200, military: 50, leaderId: null, atWarWith: [] },
      { id: "nat-valen", name: "สหพันธรัฐวาเลน", color: "#10b981", food: 200, gold: 200, military: 50, leaderId: null, atWarWith: [] }
    ],
    cults: [],
    families: [],
    events: [
      { id: "ev-0", text: "โลก 3D PsycheRealm Ultra เปิดใช้งานแล้ว (ไม่มีบอท)", time: Date.now() }
    ]
  };
}

function loadWorld() {
  if (fs.existsSync(SAVE_FILE)) {
    try {
      const raw = JSON.parse(fs.readFileSync(SAVE_FILE, "utf8"));
      if (raw && raw.entities && raw.nations) {
        for (const [id, ent] of Object.entries(raw.entities)) {
          if (!ent || ent.isBot) {
            delete raw.entities[id];
          } else {
            ent.online = false;
          }
        }
        raw.identities = raw.identities || {};
        raw.cults = Array.isArray(raw.cults) ? raw.cults : [];
        raw.families = Array.isArray(raw.families) ? raw.families : [];
        raw.events = Array.isArray(raw.events) ? raw.events : [];
        return raw;
      }
    } catch (e) {
      console.error("Failed to load world.json:", e.message);
    }
  }
  return createInitialWorld();
}

let world = loadWorld();

function saveWorld() {
  try {
    const tmpFile = SAVE_FILE + ".tmp";
    fs.writeFileSync(tmpFile, JSON.stringify(world, null, 2));
    fs.renameSync(tmpFile, SAVE_FILE);
  } catch (e) {
    console.error("Failed to save world.json:", e.message);
  }
}

function pushEvent(text) {
  world.events.unshift({
    id: "ev-" + Date.now() + "-" + rand(100, 999),
    text,
    time: Date.now()
  });
  if (world.events.length > 80) world.events.length = 80;
}

function hashSecret(secret) {
  return crypto.createHash("sha256").update(String(secret)).digest("hex");
}

function getPublicState() {
  const players = Object.values(world.entities).filter((e) => e && !e.isBot);

  const cultCounts = {};
  for (const c of world.cults) cultCounts[c.id] = 0;
  for (const e of players) {
    if (e.alive && e.cultId && cultCounts[e.cultId] !== undefined) cultCounts[e.cultId]++;
  }
  const cults = world.cults.map((c) => ({ ...c, members: cultCounts[c.id] || 0 }));

  const nationPop = {};
  for (const n of world.nations) nationPop[n.id] = 0;
  for (const e of players) {
    if (e.alive && e.nationId && nationPop[e.nationId] !== undefined) nationPop[e.nationId]++;
  }
  const nations = world.nations.map((n) => ({ ...n, population: nationPop[n.id] || 0 }));

  return {
    tick: world.tick,
    day: world.day,
    entities: players,
    nations,
    cults,
    families: world.families.slice(-40),
    events: world.events.slice(0, 40)
  };
}

app.get("/health", (req, res) => {
  res.json({
    ok: true,
    mode: "3d-earth-ultra-no-bots",
    day: world.day,
    tick: world.tick,
    players: Object.keys(world.entities).length
  });
});

app.get("/state", (req, res) => {
  res.json(getPublicState());
});

const socketToEntity = new Map();

io.on("connection", (socket) => {
  socket.emit("world:state", getPublicState());

  socket.on("auth:identity", (payload = {}, cb) => {
    const { name, secret, token, style } = payload;
    const cleanName = String(name || "").trim().slice(0, 24);
    const cleanSecret = String(secret || "").trim();

    if (token && world.identities[token]) {
      const rec = world.identities[token];
      const ent = world.entities[rec.id];
      if (ent) {
        ent.online = true;
        if (style) ent.style = sanitizeStyle(style);
        socketToEntity.set(socket.id, ent.id);
        socket.emit("auth:ok", { token, entityId: ent.id, name: ent.name });
        io.emit("world:state", getPublicState());
        if (typeof cb === "function") cb({ ok: true, token, entityId: ent.id });
        return;
      }
    }

    if (!cleanName || cleanSecret.length < 4) {
      if (typeof cb === "function") cb({ ok: false, error: "ต้องใส่ชื่อและรหัสลับอย่างน้อย 4 ตัวอักษร" });
      return;
    }

    const secretHash = hashSecret(cleanSecret);
    const existingEntry = Object.entries(world.identities).find(
      ([, v]) => v.name.toLowerCase() === cleanName.toLowerCase()
    );

    if (existingEntry) {
      const [existingToken, rec] = existingEntry;
      if (rec.secretHash !== secretHash) {
        if (typeof cb === "function") cb({ ok: false, error: "ชื่อนี้ถูกล็อกตัวตนไว้แล้ว รหัสลับไม่ถูกต้อง" });
        return;
      }
      const ent = world.entities[rec.id];
      if (ent) {
        ent.online = true;
        if (style) ent.style = sanitizeStyle(style);
      }
      socketToEntity.set(socket.id, rec.id);
      saveWorld();
      socket.emit("auth:ok", { token: existingToken, entityId: rec.id, name: rec.name });
      io.emit("world:state", getPublicState());
      if (typeof cb === "function") cb({ ok: true, token: existingToken, entityId: rec.id });
      return;
    }

    const newToken = crypto.randomBytes(16).toString("hex");
    const entityId = "player-" + crypto.randomBytes(4).toString("hex");
    const defaultNation = world.nations[0] || null;

    const lat = 15 + (Math.random() - 0.5) * 14;
    const lon = 101 + (Math.random() - 0.5) * 18;

    world.identities[newToken] = { id: entityId, name: cleanName, secretHash, createdAt: Date.now() };
    world.entities[entityId] = {
      id: entityId,
      name: cleanName,
      isBot: false,
      online: true,
      nationId: defaultNation ? defaultNation.id : null,
      cultId: null,
      spouseId: null,
      lat,
      lon,
      heading: 0,
      gold: 60,
      style: sanitizeStyle(style),
      alive: true,
      lastAction: "ลงจอดบนโลก 3D"
    };

    socketToEntity.set(socket.id, entityId);
    pushEvent(`${cleanName} ลงจอดบนโลก 3D`);
    saveWorld();

    socket.emit("auth:ok", { token: newToken, entityId, name: cleanName });
    io.emit("world:state", getPublicState());
    if (typeof cb === "function") cb({ ok: true, token: newToken, entityId });
  });

  socket.on("player:move", (payload = {}) => {
    const entId = socketToEntity.get(socket.id);
    const ent = entId && world.entities[entId];
    if (!ent || !ent.alive) return;

    const { lat, lon, heading } = payload;
    if (typeof lat === "number" && Number.isFinite(lat) && typeof lon === "number" && Number.isFinite(lon)) {
      ent.lat = Math.max(-85, Math.min(85, lat));
      ent.lon = normalizeLon(lon);
      if (typeof heading === "number" && Number.isFinite(heading)) {
        ent.heading = heading;
      }
      ent.lastAction = `เดินทาง (${ent.lat.toFixed(1)}°, ${ent.lon.toFixed(1)}°)`;
      io.emit("player:moved", { id: ent.id, lat: ent.lat, lon: ent.lon, heading: ent.heading });
    }
  });

  socket.on("player:style", (style) => {
    const entId = socketToEntity.get(socket.id);
    const ent = entId && world.entities[entId];
    if (!ent || !style) return;
    ent.style = sanitizeStyle(style);
    saveWorld();
    io.emit("world:state", getPublicState());
  });

  socket.on("nation:create", (payload = {}) => {
    const entId = socketToEntity.get(socket.id);
    const ent = entId && world.entities[entId];
    if (!ent) return;
    const clean = String(payload.name || "").trim().slice(0, 28);
    if (!clean || ent.gold < 40) {
      socket.emit("world:notice", "ต้องมีทองอย่างน้อย 40 เพื่อสถาปนาประเทศ");
      return;
    }
    ent.gold -= 40;
    const id = "nat-" + crypto.randomBytes(3).toString("hex");
    world.nations.push({
      id,
      name: clean,
      color: COLORS[world.nations.length % COLORS.length],
      food: 120,
      gold: 100,
      military: 40,
      leaderId: ent.id,
      atWarWith: []
    });
    ent.nationId = id;
    pushEvent(`${ent.name} สถาปนาประเทศ "${clean}"`);
    saveWorld();
    io.emit("world:state", getPublicState());
  });

  socket.on("nation:join", (payload = {}) => {
    const entId = socketToEntity.get(socket.id);
    const ent = entId && world.entities[entId];
    if (!ent) return;
    const nat = world.nations.find((n) => n.id === payload.nationId);
    if (!nat) return;
    ent.nationId = nat.id;
    pushEvent(`${ent.name} เข้าร่วม ${nat.name}`);
    saveWorld();
    io.emit("world:state", getPublicState());
  });

  socket.on("nation:war", (payload = {}) => {
    const entId = socketToEntity.get(socket.id);
    const ent = entId && world.entities[entId];
    if (!ent || !ent.nationId) return;
    const myNat = world.nations.find((n) => n.id === ent.nationId);
    const enemy = world.nations.find((n) => n.id === payload.targetNationId);
    if (!myNat || !enemy || myNat.id === enemy.id) return;
    if (!myNat.atWarWith.includes(enemy.id)) myNat.atWarWith.push(enemy.id);
    if (!enemy.atWarWith.includes(myNat.id)) enemy.atWarWith.push(myNat.id);
    pushEvent(`สงคราม! ${myNat.name} ประกาศสงครามกับ ${enemy.name}`);
    saveWorld();
    io.emit("world:state", getPublicState());
  });

  socket.on("cult:create", (payload = {}) => {
    const entId = socketToEntity.get(socket.id);
    const ent = entId && world.entities[entId];
    if (!ent) return;
    const clean = String(payload.name || "").trim().slice(0, 28);
    if (!clean) return;
    const id = "cult-" + crypto.randomBytes(3).toString("hex");
    world.cults.push({
      id,
      name: clean,
      tenet: String(payload.tenet || "ศรัทธาไร้ขอบเขต").trim().slice(0, 40),
      founderId: ent.id
    });
    ent.cultId = id;
    pushEvent(`${ent.name} ก่อตั้งลัทธิ "${clean}"`);
    saveWorld();
    io.emit("world:state", getPublicState());
  });

  socket.on("cult:join", (payload = {}) => {
    const entId = socketToEntity.get(socket.id);
    const ent = entId && world.entities[entId];
    if (!ent) return;
    const cult = world.cults.find((c) => c.id === payload.cultId);
    if (!cult) return;
    ent.cultId = cult.id;
    pushEvent(`${ent.name} เข้าร่วมลัทธิ "${cult.name}"`);
    saveWorld();
    io.emit("world:state", getPublicState());
  });

  socket.on("family:marry", (payload = {}) => {
    const entId = socketToEntity.get(socket.id);
    const a = entId && world.entities[entId];
    const b = world.entities[payload.partnerId];
    if (!a || !b || a.id === b.id || a.spouseId || b.spouseId) return;
    a.spouseId = b.id;
    b.spouseId = a.id;
    world.families.push({ id: "fam-" + Date.now(), label: `${a.name} & ${b.name}` });
    pushEvent(`${a.name} และ ${b.name} แต่งงานสร้างครอบครัว`);
    saveWorld();
    io.emit("world:state", getPublicState());
  });

  socket.on("chat:send", (payload = {}) => {
    const entId = socketToEntity.get(socket.id);
    const ent = entId && world.entities[entId];
    const text = String(payload.message || "").trim().slice(0, 200);
    if (!ent || !text) return;
    io.emit("chat:msg", { id: Date.now(), sender: ent.name, text, time: Date.now() });
  });

  socket.on("disconnect", () => {
    const entId = socketToEntity.get(socket.id);
    if (entId && world.entities[entId]) world.entities[entId].online = false;
    socketToEntity.delete(socket.id);
    io.emit("world:state", getPublicState());
  });
});

setInterval(() => {
  world.tick += 1;
  if (world.tick % 12 === 0) world.day += 1;
  for (const e of Object.values(world.entities)) {
    if (e.online) e.gold += 1;
  }
  for (const nat of world.nations) {
    nat.food += 4;
    nat.gold += 4;
  }
  if (world.tick % 10 === 0) saveWorld();
  io.emit("world:state", getPublicState());
}, 5000);

server.listen(PORT, () => {
  console.log(`PsycheRealm 3D Earth Ultra server listening on port ${PORT}`);
});
