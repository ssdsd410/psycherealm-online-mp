# PsycheRealm Online 3D Earth — Ultra Edition

- โหมดผู้เล่นจริงล้วน (ไม่มีบอท)
- ลูกโลก 3D แบบ Google Earth (Three.js + OrbitControls + Day/Night Solar Terminator + เมฆ + บรรยากาศ)
- ตัวละคร 3D พร้อมหัว ผม ใบหน้า แขน ขา เสื้อตามประเทศ แอนิเมชันเดิน/หายใจ และเอฟเฟกต์พินปักหมุดบนผิวโลก
- สลับมุมมอง: มุมมองโลก (Google Earth), มุมมองติดตามตัวละคร 3D, มุมมองระดับสายตา (First-Person / Shoulder)
- บันทึกตัวตนถาวรด้วยรหัสลับ + ระบบประเทศ/สงคราม/ลัทธิ/ครอบครัว + แชทเรียลไทม์
```[span_0](start_span)[span_0](end_span)

## 2. `render.yaml` (วางที่ `/`)
```yaml
services:
  - type: web
    name: psycherealm-online-mp-1
    runtime: node
    rootDir: server
    buildCommand: npm install
    startCommand: npm start
    healthCheckPath: /health
    envVars:
      - key: NODE_ENV
        value: production
```[span_1](start_span)[span_1](end_span)

## 3. `server/package.json` (วางที่ `server/`)
```json
{
  "name": "psycherealm-online-server",
  "version": "3.0.0",
  "description": "Multiplayer 3D Earth Civilization Server (No Bots, Real-time Sync)",
  "main": "server.js",
  "scripts": {
    "start": "node server.js"
  },
  "dependencies": {
    "cors": "^2.8.5",
    "express": "^4.21.1",
    "socket.io": "^4.7.5"
  }
}
```[span_2](start_span)[span_2](end_span)

## 4. `server/server.js` (วางที่ `server/`)
```javascript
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

function rand(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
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
          if (ent.isBot) delete raw.entities[id];
        }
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
    fs.writeFileSync(SAVE_FILE, JSON.stringify(world, null, 2));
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
  const players = Object.values(world.entities).filter((e) => !e.isBot);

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
  res.json({ ok: true, mode: "3d-earth-ultra-no-bots", day: world.day, tick: world.tick, players: Object.keys(world.entities).length });
});

app.get("/state", (req, res) => {
  res.json(getPublicState());
});

const socketToEntity = new Map();

io.on("connection", (socket) => {
  socket.emit("world:state", getPublicState());

  socket.on("auth:identity", ({ name, secret, token, style }, cb) => {
    const cleanName = String(name || "").trim().slice(0, 24);
    const cleanSecret = String(secret || "").trim();

    if (token && world.identities[token]) {
      const rec = world.identities[token];
      const ent = world.entities[rec.id];
      if (ent) {
        ent.online = true;
        if (style) ent.style = style;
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
        if (style) ent.style = style;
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
      style: style || { skin: "#f1c27d", hair: "#1f130d", outfit: "#38bdf8" },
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

  socket.on("player:move", ({ lat, lon, heading }) => {
    const entId = socketToEntity.get(socket.id);
    const ent = entId && world.entities[entId];
    if (!ent || !ent.alive) return;
    if (typeof lat === "number" && typeof lon === "number") {
      ent.lat = Math.max(-85, Math.min(85, lat));
      let normLon = lon;
      while (normLon > 180) normLon -= 360;
      while (normLon < -180) normLon += 360;
      ent.lon = normLon;
      if (typeof heading === "number") ent.heading = heading;
      ent.lastAction = `เดินทาง (${ent.lat.toFixed(1)}°, ${ent.lon.toFixed(1)}°)`;
      io.emit("player:moved", { id: ent.id, lat: ent.lat, lon: ent.lon, heading: ent.heading });
    }
  });

  socket.on("player:style", (style) => {
    const entId = socketToEntity.get(socket.id);
    const ent = entId && world.entities[entId];
    if (!ent || !style) return;
    ent.style = {
      skin: String(style.skin || "#f1c27d"),
      hair: String(style.hair || "#1f130d"),
      outfit: String(style.outfit || "#38bdf8")
    };
    saveWorld();
    io.emit("world:state", getPublicState());
  });

  socket.on("nation:create", ({ name }) => {
    const entId = socketToEntity.get(socket.id);
    const ent = entId && world.entities[entId];
    if (!ent) return;
    const clean = String(name || "").trim().slice(0, 28);
    if (!clean || ent.gold < 40) {
      socket.emit("world:notice", "ต้องมีทองอย่างน้อย 40 เพื่อสถาปนาประเทศ");
      return;
    }
    ent.gold -= 40;
    const id = "nat-" + crypto.randomBytes(3).toString("hex");
    world.nations.push({
      id, name: clean, color: COLORS[world.nations.length % COLORS.length],
      food: 120, gold: 100, military: 40, leaderId: ent.id, atWarWith: []
    });
    ent.nationId = id;
    pushEvent(`${ent.name} สถาปนาประเทศ "${clean}"`);
    saveWorld();
    io.emit("world:state", getPublicState());
  });

  socket.on("nation:join", ({ nationId }) => {
    const entId = socketToEntity.get(socket.id);
    const ent = entId && world.entities[entId];
    if (!ent) return;
    const nat = world.nations.find((n) => n.id === nationId);
    if (!nat) return;
    ent.nationId = nat.id;
    pushEvent(`${ent.name} เข้าร่วม ${nat.name}`);
    saveWorld();
    io.emit("world:state", getPublicState());
  });

  socket.on("nation:war", ({ targetNationId }) => {
    const entId = socketToEntity.get(socket.id);
    const ent = entId && world.entities[entId];
    if (!ent || !ent.nationId) return;
    const myNat = world.nations.find((n) => n.id === ent.nationId);
    const enemy = world.nations.find((n) => n.id === targetNationId);
    if (!myNat || !enemy || myNat.id === enemy.id) return;
    if (!myNat.atWarWith.includes(enemy.id)) myNat.atWarWith.push(enemy.id);
    if (!enemy.atWarWith.includes(myNat.id)) enemy.atWarWith.push(myNat.id);
    pushEvent(`สงคราม! ${myNat.name} ประกาศสงครามกับ ${enemy.name}`);
    saveWorld();
    io.emit("world:state", getPublicState());
  });

  socket.on("cult:create", ({ name, tenet }) => {
    const entId = socketToEntity.get(socket.id);
    const ent = entId && world.entities[entId];
    if (!ent) return;
    const clean = String(name || "").trim().slice(0, 28);
    if (!clean) return;
    const id = "cult-" + crypto.randomBytes(3).toString("hex");
    world.cults.push({ id, name: clean, tenet: String(tenet || "ศรัทธาไร้ขอบเขต").trim().slice(0, 40), founderId: ent.id });
    ent.cultId = id;
    pushEvent(`${ent.name} ก่อตั้งลัทธิ "${clean}"`);
    saveWorld();
    io.emit("world:state", getPublicState());
  });

  socket.on("cult:join", ({ cultId }) => {
    const entId = socketToEntity.get(socket.id);
    const ent = entId && world.entities[entId];
    if (!ent) return;
    const cult = world.cults.find((c) => c.id === cultId);
    if (!cult) return;
    ent.cultId = cult.id;
    pushEvent(`${ent.name} เข้าร่วมลัทธิ "${cult.name}"`);
    saveWorld();
    io.emit("world:state", getPublicState());
  });

  socket.on("family:marry", ({ partnerId }) => {
    const entId = socketToEntity.get(socket.id);
    const a = entId && world.entities[entId];
    const b = world.entities[partnerId];
    if (!a || !b || a.id === b.id || a.spouseId || b.spouseId) return;
    a.spouseId = b.id;
    b.spouseId = a.id;
    world.families.push({ id: "fam-" + Date.now(), label: `${a.name} & ${b.name}` });
    pushEvent(`${a.name} และ ${b.name} แต่งงานสร้างครอบครัว`);
    saveWorld();
    io.emit("world:state", getPublicState());
  });

  socket.on("chat:send", ({ message }) => {
    const entId = socketToEntity.get(socket.id);
    const ent = entId && world.entities[entId];
    const text = String(message || "").trim().slice(0, 200);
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
```[span_3](start_span)[span_3](end_span)

## 5. `index.html` (วางที่ `/`)
```html
<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>PsycheRealm 3D Earth Ultra</title>
  <script src="https://cdn.socket.io/4.7.5/socket.io.min.js"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js"></script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: system-ui, -apple-system, sans-serif; }
    body { background: #020617; color: #f8fafc; overflow: hidden; height: 100vh; width: 100vw; }
    #sceneContainer { position: fixed; inset: 0; z-index: 1; }
    .hud-top { position: fixed; top: 12px; left: 12px; right: 12px; z-index: 10; display: flex; flex-wrap: wrap; gap: 8px; justify-content: space-between; pointer-events: none; }
    .glass { pointer-events: auto; background: rgba(15, 23, 42, 0.78); backdrop-filter: blur(10px); border: 1px solid rgba(148,163,184,0.25); border-radius: 12px; padding: 7px 12px; }
    .row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
    .badge { padding: 3px 9px; border-radius: 999px; font-size: 0.76rem; font-weight: 600; }
    .online { background: rgba(34,197,94,0.22); color: #86efac; border: 1px solid #22c55e; }
    .offline { background: rgba(239,68,68,0.22); color: #fca5a5; border: 1px solid #ef4444; }
    input, select, button { background: rgba(30,41,59,0.92); color: #f8fafc; border: 1px solid rgba(148,163,184,0.3); border-radius: 8px; padding: 6px 10px; font-size: 0.82rem; }
    button { background: #0284c7; border: none; font-weight: 600; cursor: pointer; }
    button:hover { background: #0369a1; }
    button.active { background: #38bdf8; color: #082f49; }
    button.warn { background: #b91c1c; }
    .hud-side { position: fixed; top: 72px; right: 12px; bottom: 12px; width: 320px; z-index: 10; display: flex; flex-direction: column; gap: 8px; pointer-events: none; }
    @media (max-width: 768px) { .hud-side { width: auto; left: 12px; top: auto; max-height: 42vh; } }
    .panel { pointer-events: auto; background: rgba(15,23,42,0.8); backdrop-filter: blur(10px); border: 1px solid rgba(148,163,184,0.25); border-radius: 12px; padding: 10px; display: flex; flex-direction: column; gap: 8px; overflow: hidden; }
    .list { overflow-y: auto; max-height: 150px; display: flex; flex-direction: column; gap: 5px; font-size: 0.8rem; }
    .item { background: rgba(30,41,59,0.75); padding: 6px 8px; border-radius: 7px; }
    .hud-bottom { position: fixed; left: 12px; bottom: 12px; z-index: 10; display: flex; flex-direction: column; gap: 6px; pointer-events: none; }
    .muted { color: #94a3b8; font-size: 0.76rem; }
    .err { color: #fca5a5; font-size: 0.78rem; }
    label { font-size: 0.76rem; color: #cbd5e1; display: flex; align-items: center; gap: 4px; }
  </style>
</head>
<body>
  <div id="sceneContainer"></div>

  <div class="hud-top">
    <div class="glass row">
      <strong>PsycheRealm 3D Ultra</strong>
      <span class="muted">ผู้เล่นจริง <strong id="playerCount">0</strong></span>
      <span class="muted">วันที่ <strong id="dayText">1</strong></span>
      <span id="coordText" class="muted">15.0°N, 101.0°E</span>
      <span id="connBadge" class="badge offline">กำลังเชื่อมต่อ...</span>
    </div>
    <div class="glass row">
      <button id="viewGlobeBtn" class="active">มุมมองโลก</button>
      <button id="viewFollowBtn">ติดตามตัวละคร</button>
      <button id="viewShoulderBtn">ระดับสายตา</button>
      <button id="autoRotBtn">หมุนโลกอัตโนมัติ</button>
    </div>
  </div>

  <div class="hud-bottom">
    <div class="glass row" id="authBox">
      <input id="nameInput" placeholder="ชื่อตัวละคร" maxlength="24" style="width:120px;" />
      <input id="secretInput" type="password" placeholder="รหัสลับ ≥4" style="width:95px;" />
      <button id="authBtn">ลงจอด</button>
      <span id="authErr" class="err"></span>
    </div>
    <div class="glass muted">
      คลิกผิวโลกเพื่อวาร์ป · <strong>W/A/S/D</strong> เดิน · ลากเมาส์หมุน · สกรอลล์ซูม
    </div>
  </div>

  <aside class="hud-side">
    <div class="panel">
      <div class="row">
        <button class="tab active" data-tab="players">ผู้เล่น</button>
        <button class="tab" data-tab="avatar">แต่งตัว 3D</button>
        <button class="tab" data-tab="nations">ประเทศ</button>
        <button class="tab" data-tab="chat">แชท</button>
      </div>

      <div id="tab-players" class="list"></div>

      <div id="tab-avatar" style="display:none; flex-direction:column; gap:8px;">
        <div class="row">
          <label>ผิว <input id="skinColor" type="color" value="#f1c27d" /></label>
          <label>ผม <input id="hairColor" type="color" value="#1f130d" /></label>
          <label>ชุด <input id="outfitColor" type="color" value="#38bdf8" /></label>
        </div>
        <button id="saveStyleBtn">อัปเดตตัวละคร 3D</button>
        <div class="row">
          <button id="tpThailandBtn">ไปไทย</button>
          <button id="tpTokyoBtn">ไปโตเกียว</button>
          <button id="tpParisBtn">ไปปารีส</button>
          <button id="tpNyBtn">ไปนิวยอร์ก</button>
        </div>
      </div>

      <div id="tab-nations" style="display:none; flex-direction:column; gap:6px;">
        <div class="row">
          <input id="nationName" placeholder="ชื่อประเทศ (40 ทอง)" />
          <button id="createNationBtn">สร้าง</button>
        </div>
        <div class="row">
          <select id="nationSelect" style="flex:1;"></select>
          <button id="joinNationBtn">เข้า</button>
          <button id="warBtn" class="warn">สงคราม</button>
        </div>
        <div id="nationList" class="list"></div>
      </div>

      <div id="tab-chat" style="display:none; flex-direction:column; gap:6px;">
        <div id="chatList" class="list" style="max-height:170px;"></div>
        <div class="row">
          <input id="chatInput" placeholder="พิมพ์แชท..." />
          <button id="chatSend">ส่ง</button>
        </div>
      </div>
    </div>
  </aside>

  <script>
    const SERVER_URL = "https://psycherealm-online-mp-1.onrender.com";
    const STORAGE_KEY = "psycherealm_identity_token";
    const EARTH_RADIUS = 5;

    const container = document.getElementById("sceneContainer");
    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.02, 500);
    camera.position.set(0, 6.5, 13.5);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    container.appendChild(renderer.domElement);

    const controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 5.15;
    controls.maxDistance = 30;
    controls.autoRotate = false;
    controls.autoRotateSpeed = 0.45;

    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.55);
    scene.add(hemiLight);
    const sunLight = new THREE.DirectionalLight(0xfff7ed, 1.8);
    sunLight.position.set(18, 10, 14);
    scene.add(sunLight);

    const starGeo = new THREE.BufferGeometry();
    const starPos = [];
    for (let i = 0; i < 2400; i++) {
      starPos.push((Math.random() - 0.5) * 340, (Math.random() - 0.5) * 340, (Math.random() - 0.5) * 340);
    }
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3));
    scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.35 })));

    const texLoader = new THREE.TextureLoader();
    const earthMat = new THREE.MeshPhongMaterial({ color: 0x1d4ed8, specular: 0x38bdf8, shininess: 22 });
    texLoader.load("https://unpkg.com/three-globe/example/img/earth-blue-marble.jpg", (t) => {
      earthMat.map = t; earthMat.color.setHex(0xffffff); earthMat.needsUpdate = true;
    });
    texLoader.load("https://unpkg.com/three-globe/example/img/earth-topology.png", (t) => {
      earthMat.bumpMap = t; earthMat.bumpScale = 0.12; earthMat.needsUpdate = true;
    });
    const earthMesh = new THREE.Mesh(new THREE.SphereGeometry(EARTH_RADIUS, 72, 72), earthMat);
    scene.add(earthMesh);

    const cloudMat = new THREE.MeshPhongMaterial({ transparent: true, opacity: 0.34, depthWrite: false, color: 0xffffff });
    texLoader.load("https://unpkg.com/three-globe/example/img/earth-clouds.png", (t) => {
      cloudMat.map = t; cloudMat.needsUpdate = true;
    });
    const cloudMesh = new THREE.Mesh(new THREE.SphereGeometry(EARTH_RADIUS + 0.06, 72, 72), cloudMat);
    scene.add(cloudMesh);

    scene.add(new THREE.Mesh(
      new THREE.SphereGeometry(EARTH_RADIUS + 0.36, 64, 64),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.14, side: THREE.BackSide })
    ));

    function latLonToVec3(lat, lon, r = EARTH_RADIUS) {
      const phi = (90 - lat) * Math.PI / 180;
      const theta = (lon + 180) * Math.PI / 180;
      return new THREE.Vector3(
        -r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi),
        r * Math.sin(phi) * Math.sin(theta)
      );
    }

    function vec3ToLatLon(vec) {
      const r = vec.length();
      const lat = 90 - Math.acos(vec.y / r) * 180 / Math.PI;
      const theta = Math.atan2(vec.z, -vec.x);
      let lon = theta * 180 / Math.PI - 180;
      while (lon < -180) lon += 360;
      while (lon > 180) lon -= 360;
      return { lat, lon };
    }

    function createAvatarMesh(name, style, isMe) {
      const s = style || { skin: "#f1c27d", hair: "#1f130d", outfit: "#38bdf8" };
      const group = new THREE.Group();
      const skinMat = new THREE.MeshStandardMaterial({ color: s.skin, roughness: 0.6 });
      const hairMat = new THREE.MeshStandardMaterial({ color: s.hair, roughness: 0.85 });
      const shirtMat = new THREE.MeshStandardMaterial({ color: s.outfit, roughness: 0.45 });
      const pantMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });

      const body = new THREE.Group();
      const legGeo = new THREE.CylinderGeometry(0.03, 0.025, 0.16, 10);
      const leftLeg = new THREE.Mesh(legGeo, pantMat); leftLeg.position.set(-0.04, 0.08, 0);
      const rightLeg = new THREE.Mesh(legGeo, pantMat); rightLeg.position.set(0.04, 0.08, 0);
      body.add(leftLeg, rightLeg);

      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.08), shirtMat); torso.position.y = 0.25;
      body.add(torso);

      const armGeo = new THREE.CylinderGeometry(0.02, 0.018, 0.15, 8);
      const leftArm = new THREE.Mesh(armGeo, shirtMat); leftArm.position.set(-0.095, 0.25, 0);
      const rightArm = new THREE.Mesh(armGeo, shirtMat); rightArm.position.set(0.095, 0.25, 0);
      body.add(leftArm, rightArm);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.068, 16, 16), skinMat); head.position.y = 0.41;
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.073, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat); hair.position.y = 0.422;
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
      const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.01, 8, 8), eyeMat); eyeL.position.set(-0.024, 0.42, 0.062);
      const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.01, 8, 8), eyeMat); eyeR.position.set(0.024, 0.42, 0.062);
      body.add(head, hair, eyeL, eyeR);

      const pin = new THREE.Mesh(
        new THREE.ConeGeometry(0.04, 0.14, 12),
        new THREE.MeshBasicMaterial({ color: isMe ? 0x38bdf8 : 0xf59e0b })
      );
      pin.rotation.x = Math.PI;
      pin.position.y = 0.85;
      body.add(pin);

      if (isMe) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.17, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
        ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01;
        body.add(ring);
      }

      const c = document.createElement("canvas"); c.width = 256; c.height = 64;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "rgba(15,23,42,0.78)"; ctx.fillRect(12, 12, 232, 40);
      ctx.fillStyle = isMe ? "#38bdf8" : "#f8fafc"; ctx.font = "bold 24px sans-serif"; ctx.textAlign = "center";
      ctx.fillText(name, 128, 40);
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c) }));
      sprite.scale.set(0.78, 0.2, 1); sprite.position.y = 0.65;
      body.add(sprite);

      group.add(body);
      group.userData = { leftLeg, rightLeg, leftArm, rightArm, body, walking: false };
      return group;
    }

    const avatarMeshes = new Map();
    let worldState = { entities: [], nations: [], day: 1, tick: 0 };
    let myEntityId = null;
    let viewMode = "globe";

    function syncAvatars() {
      const active = new Set();
      for (const e of worldState.entities) {
        active.add(e.id);
        let mesh = avatarMeshes.get(e.id);
        const styleKey = JSON.stringify(e.style || {});
        if (!mesh || mesh.userData.styleKey !== styleKey) {
          if (mesh) scene.remove(mesh);
          mesh = createAvatarMesh(e.name, e.style, e.id === myEntityId);
          mesh.userData.styleKey = styleKey;
          scene.add(mesh);
          avatarMeshes.set(e.id, mesh);
        }
        const pos = latLonToVec3(e.lat || 15, e.lon || 101, EARTH_RADIUS);
        mesh.position.copy(pos);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pos.clone().normalize());
      }
      for (const [id, mesh] of avatarMeshes.entries()) {
        if (!active.has(id)) { scene.remove(mesh); avatarMeshes.delete(id); }
      }
    }

    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };
    renderer.domElement.addEventListener("pointerdown", (e) => { downPos = { x: e.clientX, y: e.clientY }; });
    renderer.domElement.addEventListener("pointerup", (e) => {
      if (!myEntityId) return;
      if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 5) return;
      mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const hits = raycaster.intersectObject(earthMesh);
      if (hits.length > 0) {
        const { lat, lon } = vec3ToLatLon(hits[0].point);
        socket.emit("player:move", { lat, lon });
      }
    });

    const keys = {};
    window.addEventListener("keydown", (e) => { keys[e.key.toLowerCase()] = true; });
    window.addEventListener("keyup", (e) => { keys[e.key.toLowerCase()] = false; });

    let lastEmit = 0;
    function handleMovement(dt) {
      if (!myEntityId) return;
      const me = worldState.entities.find((e) => e.id === myEntityId);
      if (!me) return;
      let dLat = 0, dLon = 0;
      const speed = 16 * dt;
      if (keys["w"]) dLat += speed;
      if (keys["s"]) dLat -= speed;
      if (keys["a"]) dLon -= speed;
      if (keys["d"]) dLon += speed;
      const mesh = avatarMeshes.get(myEntityId);
      if (dLat || dLon) {
        me.lat = Math.max(-85, Math.min(85, (me.lat || 15) + dLat));
        me.lon = (me.lon || 101) + dLon;
        if (mesh) mesh.userData.walking = true;
        if (Date.now() - lastEmit > 120) {
          lastEmit = Date.now();
          socket.emit("player:move", { lat: me.lat, lon: me.lon });
        }
        syncAvatars();
      } else if (mesh) {
        mesh.userData.walking = false;
      }
      document.getElementById("coordText").textContent = `${(me.lat || 0).toFixed(1)}°, ${(me.lon || 0).toFixed(1)}°`;
    }

    const socket = io(SERVER_URL, { transports: ["websocket", "polling"] });

    socket.on("connect", () => {
      const b = document.getElementById("connBadge");
      b.textContent = "ออนไลน์"; b.className = "badge online";
      const token = localStorage.getItem(STORAGE_KEY);
      if (token) socket.emit("auth:identity", { token }, (res) => { if (res?.ok) myEntityId = res.entityId; });
    });

    socket.on("disconnect", () => {
      const b = document.getElementById("connBadge");
      b.textContent = "ออฟไลน์"; b.className = "badge offline";
    });

    socket.on("world:notice", (msg) => { document.getElementById("authErr").textContent = msg; });
    socket.on("player:moved", ({ id, lat, lon }) => {
      const p = worldState.entities.find((e) => e.id === id);
      if (p) { p.lat = lat; p.lon = lon; syncAvatars(); }
    });
    socket.on("chat:msg", (m) => {
      const list = document.getElementById("chatList");
      const d = document.createElement("div"); d.className = "item"; d.textContent = `${m.sender}: ${m.text}`;
      list.appendChild(d); list.scrollTop = list.scrollHeight;
    });

    socket.on("world:state", (state) => {
      worldState = state;
      document.getElementById("playerCount").textContent = state.entities.length;
      document.getElementById("dayText").textContent = state.day;

      const pList = document.getElementById("tab-players");
      pList.innerHTML = "";
      state.entities.forEach((e) => {
        const d = document.createElement("div"); d.className = "item";
        d.innerHTML = `<strong>${e.name}</strong> ${e.online ? "🟢" : "⚪"}<div class="muted">${(e.lat||0).toFixed(1)}°, ${(e.lon||0).toFixed(1)}° · ทอง ${e.gold || 0}</div>`;
        pList.appendChild(d);
      });

      const nList = document.getElementById("nationList");
      const nSel = document.getElementById("nationSelect");
      nList.innerHTML = ""; nSel.innerHTML = "";
      state.nations.forEach((n) => {
        const d = document.createElement("div"); d.className = "item";
        d.innerHTML = `<strong style="color:${n.color}">${n.name}</strong> · ประชากร ${n.population} · ทอง ${n.gold}`;
        nList.appendChild(d);
        const o = document.createElement("option"); o.value = n.id; o.textContent = n.name; nSel.appendChild(o);
      });

      syncAvatars();
    });

    function getStyleInput() {
      return {
        skin: document.getElementById("skinColor").value,
        hair: document.getElementById("hairColor").value,
        outfit: document.getElementById("outfitColor").value
      };
    }

    document.getElementById("authBtn").addEventListener("click", () => {
      const name = document.getElementById("nameInput").value.trim();
      const secret = document.getElementById("secretInput").value.trim();
      document.getElementById("authErr").textContent = "";
      socket.emit("auth:identity", { name, secret, style: getStyleInput() }, (res) => {
        if (!res?.ok) { document.getElementById("authErr").textContent = res?.error || "เข้าสู่ระบบไม่สำเร็จ"; return; }
        localStorage.setItem(STORAGE_KEY, res.token);
        myEntityId = res.entityId;
      });
    });

    document.getElementById("saveStyleBtn").addEventListener("click", () => {
      socket.emit("player:style", getStyleInput());
    });

    function teleportTo(lat, lon) {
      if (!myEntityId) return;
      socket.emit("player:move", { lat, lon });
    }
    document.getElementById("tpThailandBtn").addEventListener("click", () => teleportTo(13.7, 100.5));
    document.getElementById("tpTokyoBtn").addEventListener("click", () => teleportTo(35.6, 139.7));
    document.getElementById("tpParisBtn").addEventListener("click", () => teleportTo(48.8, 2.3));
    document.getElementById("tpNyBtn").addEventListener("click", () => teleportTo(40.7, -74.0));

    function setView(mode, btnId) {
      viewMode = mode;
      ["viewGlobeBtn", "viewFollowBtn", "viewShoulderBtn"].forEach((id) => document.getElementById(id).classList.remove("active"));
      document.getElementById(btnId).classList.add("active");
      if (mode === "globe") controls.target.set(0, 0, 0);
    }
    document.getElementById("viewGlobeBtn").addEventListener("click", () => setView("globe", "viewGlobeBtn"));
    document.getElementById("viewFollowBtn").addEventListener("click", () => setView("follow", "viewFollowBtn"));
    document.getElementById("viewShoulderBtn").addEventListener("click", () => setView("shoulder", "viewShoulderBtn"));
    document.getElementById("autoRotBtn").addEventListener("click", (e) => {
      controls.autoRotate = !controls.autoRotate;
      e.target.classList.toggle("active", controls.autoRotate);
    });

    document.querySelectorAll(".tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        const t = btn.dataset.tab;
        ["players", "avatar", "nations", "chat"].forEach((k) => {
          document.getElementById("tab-" + k).style.display = k === t ? "flex" : "none";
        });
      });
    });

    document.getElementById("createNationBtn").addEventListener("click", () => {
      socket.emit("nation:create", { name: document.getElementById("nationName").value });
      document.getElementById("nationName").value = "";
    });
    document.getElementById("joinNationBtn").addEventListener("click", () => {
      socket.emit("nation:join", { nationId: document.getElementById("nationSelect").value });
    });
    document.getElementById("warBtn").addEventListener("click", () => {
      socket.emit("nation:war", { targetNationId: document.getElementById("nationSelect").value });
    });
    document.getElementById("chatSend").addEventListener("click", () => {
      const inp = document.getElementById("chatInput");
      if (!inp.value.trim()) return;
      socket.emit("chat:send", { message: inp.value });
      inp.value = "";
    });

    window.addEventListener("resize", () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    let prev = performance.now();
    function animate(now) {
      requestAnimationFrame(animate);
      const dt = Math.min((now - prev) / 1000, 0.1);
      prev = now;

      cloudMesh.rotation.y += dt * 0.008;
      sunLight.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), dt * 0.03);
      handleMovement(dt);

      avatarMeshes.forEach((mesh) => {
        const u = mesh.userData;
        if (u.walking) {
          const t = now * 0.012;
          u.leftLeg.rotation.x = Math.sin(t) * 0.65;
          u.rightLeg.rotation.x = -Math.sin(t) * 0.65;
          u.leftArm.rotation.x = -Math.sin(t) * 0.5;
          u.rightArm.rotation.x = Math.sin(t) * 0.5;
          u.body.position.y = Math.abs(Math.sin(t)) * 0.025;
        } else {
          u.leftLeg.rotation.x *= 0.85; u.rightLeg.rotation.x *= 0.85;
          u.leftArm.rotation.x *= 0.85; u.rightArm.rotation.x *= 0.85;
          u.body.position.y = Math.sin(now * 0.003) * 0.008;
        }
      });

      if (myEntityId && avatarMeshes.has(myEntityId)) {
        const p = avatarMeshes.get(myEntityId).position.clone();
        const n = p.clone().normalize();
        if (viewMode === "follow") {
          controls.target.lerp(p, 0.08);
          camera.position.lerp(p.clone().add(n.multiplyScalar(1.35)), 0.05);
        } else if (viewMode === "shoulder") {
          controls.target.lerp(p.clone().add(n.clone().multiplyScalar(0.35)), 0.12);
          camera.position.lerp(p.clone().add(n.multiplyScalar(0.55)), 0.12);
        }
      }

      controls.update();
      renderer.render(scene, camera);
    }
    animate(performance.now());
  </script>
</body>
</html>
```[span_4](start_span)[span_4](end_span)
