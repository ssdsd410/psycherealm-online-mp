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

const NAMES_POOL = [
  "อารัน", "ลูเซีย", "คาลิด", "เมย์ร่า", "ซาเรน", "เอลร่า", "โธริน", "ไนอา",
  "วาลิส", "เซราฟ", "ดาริโอ", "ฟินน์", "มิร่า", "ออร์สัน", "โซลิส", "เวร่า"
];
const TRAITS = ["ทะเยอทะยาน", "ศรัทธาแรงกล้า", "นักการค้า", "นักรบ", "นักปราชญ์", "เจ้าเล่ห์"];
const COLORS = ["#38bdf8", "#f43f5e", "#f59e0b", "#10b981", "#a855f7", "#fb923c", "#2dd4bf"];

function rand(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function createInitialWorld() {
  const nations = [
    {
      id: "nat-solaria",
      name: "จักรวรรดิโซลาเรีย",
      color: "#38bdf8",
      food: 180,
      gold: 160,
      military: 65,
      faith: 40,
      leaderId: null,
      atWarWith: []
    },
    {
      id: "nat-valen",
      name: "สหพันธรัฐวาเลน",
      color: "#10b981",
      food: 190,
      gold: 140,
      military: 55,
      faith: 50,
      leaderId: null,
      atWarWith: []
    }
  ];

  const cults = [
    {
      id: "cult-dawn",
      name: "ลัทธิแห่งรุ่งอรุณ",
      tenet: "บูชาแสงและระเบียบ",
      members: 0,
      founderId: null
    }
  ];

  const entities = {};
  for (let i = 0; i < 12; i++) {
    const id = "bot-" + (i + 1);
    const nation = i % 2 === 0 ? nations[0] : nations[1];
    entities[id] = {
      id,
      name: NAMES_POOL[i % NAMES_POOL.length] + (i >= NAMES_POOL.length ? ` ${i}` : ""),
      isBot: true,
      online: true,
      trait: pick(TRAITS),
      nationId: nation.id,
      cultId: i % 3 === 0 ? cults[0].id : null,
      spouseId: null,
      parents: [],
      children: [],
      x: rand(80, 720),
      y: rand(80, 420),
      hp: 100,
      hunger: rand(10, 35),
      gold: rand(20, 60),
      age: rand(18, 42),
      alive: true,
      lastAction: "ตั้งรกราก"
    };
  }

  return {
    tick: 0,
    day: 1,
    identities: {}, // token -> { id, name, secretHash, createdAt }
    entities,
    nations,
    cults,
    families: [],
    events: [
      { id: "ev-0", text: "โลก PsycheRealm กำเนิดขึ้น พร้อมอารยธรรมเริ่มต้น 2 แห่ง", time: Date.now() }
    ]
  };
}

function loadWorld() {
  if (fs.existsSync(SAVE_FILE)) {
    try {
      const raw = JSON.parse(fs.readFileSync(SAVE_FILE, "utf8"));
      if (raw && raw.entities && raw.nations) {
        return raw;
      }
    } catch (e) {
      console.error("Failed to load world.json, recreating:", e.message);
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
  if (world.events.length > 80) {
    world.events.length = 80;
  }
}

function hashSecret(secret) {
  return crypto.createHash("sha256").update(String(secret)).digest("hex");
}

function getPublicState() {
  const cultCounts = {};
  for (const c of world.cults) cultCounts[c.id] = 0;
  for (const e of Object.values(world.entities)) {
    if (e.alive && e.cultId && cultCounts[e.cultId] !== undefined) {
      cultCounts[e.cultId]++;
    }
  }
  const cults = world.cults.map((c) => ({ ...c, members: cultCounts[c.id] || 0 }));

  const nationPop = {};
  for (const n of world.nations) nationPop[n.id] = 0;
  for (const e of Object.values(world.entities)) {
    if (e.alive && e.nationId && nationPop[e.nationId] !== undefined) {
      nationPop[e.nationId]++;
    }
  }
  const nations = world.nations.map((n) => ({ ...n, population: nationPop[n.id] || 0 }));

  return {
    tick: world.tick,
    day: world.day,
    entities: Object.values(world.entities),
    nations,
    cults,
    families: world.families.slice(-40),
    events: world.events.slice(0, 40)
  };
}

// Health check for Render
app.get("/health", (req, res) => {
  res.json({
    ok: true,
    day: world.day,
    tick: world.tick,
    entities: Object.keys(world.entities).length
  });
});

app.get("/state", (req, res) => {
  res.json(getPublicState());
});

// Optional static serve if user places index.html in ../public or ../
const staticCandidates = [
  path.join(__dirname, "public"),
  path.join(__dirname, "..")
];
for (const dir of staticCandidates) {
  if (fs.existsSync(path.join(dir, "index.html"))) {
    app.use(express.static(dir));
    break;
  }
}

const socketToEntity = new Map();

io.on("connection", (socket) => {
  socket.emit("world:state", getPublicState());

  // Register or login with permanent identity lock
  socket.on("auth:identity", ({ name, secret, token }, cb) => {
    const cleanName = String(name || "").trim().slice(0, 24);
    const cleanSecret = String(secret || "").trim();

    if (token && world.identities[token]) {
      const rec = world.identities[token];
      const ent = world.entities[rec.id];
      if (ent) {
        ent.online = true;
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
        if (typeof cb === "function") cb({ ok: false, error: "ชื่อนี้ถูกจับจองและล็อกตัวตนไว้แล้ว รหัสลับไม่ถูกต้อง" });
        return;
      }
      const ent = world.entities[rec.id];
      if (ent) {
        ent.online = true;
        ent.alive = true;
        ent.hp = Math.max(ent.hp, 60);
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

    world.identities[newToken] = {
      id: entityId,
      name: cleanName,
      secretHash,
      createdAt: Date.now()
    };

    world.entities[entityId] = {
      id: entityId,
      name: cleanName,
      isBot: false,
      online: true,
      trait: pick(TRAITS),
      nationId: defaultNation ? defaultNation.id : null,
      cultId: null,
      spouseId: null,
      parents: [],
      children: [],
      x: rand(120, 680),
      y: rand(100, 400),
      hp: 100,
      hunger: 10,
      gold: 50,
      age: 20,
      alive: true,
      lastAction: "เข้าสู่โลก"
    };

    socketToEntity.set(socket.id, entityId);
    pushEvent(`${cleanName} ล็อกตัวตนและเข้าสู่โลก PsycheRealm`);
    saveWorld();

    socket.emit("auth:ok", { token: newToken, entityId, name: cleanName });
    io.emit("world:state", getPublicState());
    if (typeof cb === "function") cb({ ok: true, token: newToken, entityId });
  });

  socket.on("nation:create", ({ name }) => {
    const entId = socketToEntity.get(socket.id);
    const ent = entId && world.entities[entId];
    if (!ent || !ent.alive) return;
    const clean = String(name || "").trim().slice(0, 28);
    if (!clean) return;
    if (ent.gold < 40) {
      socket.emit("world:notice", "ต้องมีทองอย่างน้อย 40 เพื่อสถาปนาประเทศ");
      return;
    }
    ent.gold -= 40;
    const id = "nat-" + crypto.randomBytes(3).toString("hex");
    const nation = {
      id,
      name: clean,
      color: COLORS[world.nations.length % COLORS.length],
      food: 120,
      gold: 100,
      military: 40,
      faith: 20,
      leaderId: ent.id,
      atWarWith: []
    };
    world.nations.push(nation);
    ent.nationId = id;
    ent.lastAction = `สถาปนา ${clean}`;
    pushEvent(`${ent.name} สถาปนาประเทศ "${clean}" สำเร็จ!`);
    saveWorld();
    io.emit("world:state", getPublicState());
  });

  socket.on("nation:join", ({ nationId }) => {
    const entId = socketToEntity.get(socket.id);
    const ent = entId && world.entities[entId];
    if (!ent || !ent.alive) return;
    const nat = world.nations.find((n) => n.id === nationId);
    if (!nat) return;
    ent.nationId = nat.id;
    ent.lastAction = `ย้ายเข้า ${nat.name}`;
    pushEvent(`${ent.name} เข้าร่วม ${nat.name}`);
    saveWorld();
    io.emit("world:state", getPublicState());
  });

  socket.on("nation:war", ({ targetNationId }) => {
    const entId = socketToEntity.get(socket.id);
    const ent = entId && world.entities[entId];
    if (!ent || !ent.alive || !ent.nationId) return;
    const myNat = world.nations.find((n) => n.id === ent.nationId);
    const enemy = world.nations.find((n) => n.id === targetNationId);
    if (!myNat || !enemy || myNat.id === enemy.id) return;
    if (!myNat.atWarWith.includes(enemy.id)) myNat.atWarWith.push(enemy.id);
    if (!enemy.atWarWith.includes(myNat.id)) enemy.atWarWith.push(myNat.id);
    pushEvent(`สงครามปะทุ! ${myNat.name} ประกาศสงครามกับ ${enemy.name}`);
    saveWorld();
    io.emit("world:state", getPublicState());
  });

  socket.on("cult:create", ({ name, tenet }) => {
    const entId = socketToEntity.get(socket.id);
    const ent = entId && world.entities[entId];
    if (!ent || !ent.alive) return;
    const clean = String(name || "").trim().slice(0, 28);
    if (!clean) return;
    const id = "cult-" + crypto.randomBytes(3).toString("hex");
    world.cults.push({
      id,
      name: clean,
      tenet: String(tenet || "ศรัทธาไร้ขอบเขต").trim().slice(0, 40),
      members: 1,
      founderId: ent.id
    });
    ent.cultId = id;
    ent.lastAction = `ก่อตั้งลัทธิ ${clean}`;
    pushEvent(`${ent.name} ก่อตั้งลัทธิ "${clean}"`);
    saveWorld();
    io.emit("world:state", getPublicState());
  });

  socket.on("cult:join", ({ cultId }) => {
    const entId = socketToEntity.get(socket.id);
    const ent = entId && world.entities[entId];
    if (!ent || !ent.alive) return;
    const cult = world.cults.find((c) => c.id === cultId);
    if (!cult) return;
    ent.cultId = cult.id;
    ent.lastAction = `เข้าร่วมลัทธิ ${cult.name}`;
    pushEvent(`${ent.name} เข้าร่วมลัทธิ "${cult.name}"`);
    saveWorld();
    io.emit("world:state", getPublicState());
  });

  socket.on("family:marry", ({ partnerId }) => {
    const entId = socketToEntity.get(socket.id);
    const a = entId && world.entities[entId];
    const b = world.entities[partnerId];
    if (!a || !b || !a.alive || !b.alive || a.id === b.id) return;
    if (a.spouseId || b.spouseId) {
      socket.emit("world:notice", "ฝ่ายใดฝ่ายหนึ่งมีคู่สมรสอยู่แล้ว");
      return;
    }
    a.spouseId = b.id;
    b.spouseId = a.id;
    world.families.push({
      id: "fam-" + Date.now(),
      members: [a.id, b.id],
      label: `${a.name} & ${b.name}`
    });
    pushEvent(`${a.name} และ ${b.name} แต่งงานสร้างครอบครัว`);
    saveWorld();
    io.emit("world:state", getPublicState());
  });

  socket.on("family:child", () => {
    const entId = socketToEntity.get(socket.id);
    const a = entId && world.entities[entId];
    if (!a || !a.alive || !a.spouseId) {
      socket.emit("world:notice", "ต้องแต่งงานก่อนจึงจะมีทายาทได้");
      return;
    }
    const b = world.entities[a.spouseId];
    const childId = "child-" + crypto.randomBytes(3).toString("hex");
    const childName = pick(NAMES_POOL) + " น้อย";
    world.entities[childId] = {
      id: childId,
      name: childName,
      isBot: true,
      online: true,
      trait: pick(TRAITS),
      nationId: a.nationId,
      cultId: a.cultId,
      spouseId: null,
      parents: [a.id, b ? b.id : null].filter(Boolean),
      children: [],
      x: Math.min(760, Math.max(40, a.x + rand(-25, 25))),
      y: Math.min(460, Math.max(40, a.y + rand(-25, 25))),
      hp: 100,
      hunger: 0,
      gold: 10,
      age: 1,
      alive: true,
      lastAction: "ถือกำเนิด"
    };
    a.children.push(childId);
    if (b) b.children.push(childId);
    pushEvent(`ครอบครัวของ ${a.name}${b ? " และ " + b.name : ""} ให้กำเนิด ${childName}`);
    saveWorld();
    io.emit("world:state", getPublicState());
  });

  socket.on("chat:send", ({ message }) => {
    const entId = socketToEntity.get(socket.id);
    const ent = entId && world.entities[entId];
    const text = String(message || "").trim().slice(0, 200);
    if (!ent || !text) return;
    io.emit("chat:msg", {
      id: Date.now(),
      sender: ent.name,
      text,
      time: Date.now()
    });
  });

  socket.on("disconnect", () => {
    const entId = socketToEntity.get(socket.id);
    if (entId && world.entities[entId]) {
      world.entities[entId].online = false;
    }
    socketToEntity.delete(socket.id);
    io.emit("world:state", getPublicState());
  });
});

// Simulation loop every 5 seconds
setInterval(() => {
  world.tick += 1;
  if (world.tick % 12 === 0) {
    world.day += 1;
  }

  const aliveList = Object.values(world.entities).filter((e) => e.alive);

  for (const e of aliveList) {
    if (e.isBot) {
      e.x = Math.min(760, Math.max(40, e.x + rand(-36, 36)));
      e.y = Math.min(460, Math.max(40, e.y + rand(-28, 28)));
      e.gold += rand(1, 4);
      e.hunger = Math.min(100, e.hunger + rand(1, 4));
      if (e.hunger > 80) {
        e.hp = Math.max(10, e.hp - 5);
        e.lastAction = "ขาดแคลนอาหาร";
      } else {
        e.hunger = Math.max(0, e.hunger - 6);
        e.lastAction = pick(["เพาะปลูก", "ค้าขาย", "สวดมนต์", "ลาดตระเวน", "สนทนา"]);
      }

      // Autonomous marriage chance
      if (!e.spouseId && Math.random() < 0.015) {
        const candidate = aliveList.find((o) => o.id !== e.id && !o.spouseId && o.nationId === e.nationId);
        if (candidate) {
          e.spouseId = candidate.id;
          candidate.spouseId = e.id;
          pushEvent(`${e.name} และ ${candidate.name} แต่งงานกันเองในโลก`);
        }
      }
    }
  }

  // Nations economy & war tick
  for (const nat of world.nations) {
    nat.food += rand(6, 14);
    nat.gold += rand(5, 12);
    nat.military = Math.min(200, nat.military + rand(1, 3));

    if (nat.atWarWith.length > 0 && Math.random() < 0.35) {
      const enemyId = pick(nat.atWarWith);
      const enemy = world.nations.find((n) => n.id === enemyId);
      if (enemy) {
        const dmg = rand(4, 12);
        enemy.military = Math.max(5, enemy.military - dmg);
        enemy.food = Math.max(0, enemy.food - rand(5, 15));
        if (Math.random() < 0.25) {
          pushEvent(`ปะทะชายแดน: ${nat.name} โจมตี ${enemy.name} (เสียหาย ${dmg})`);
        }
      }
    }
  }

  // Autonomous war declaration occasionally
  if (world.nations.length >= 2 && Math.random() < 0.04) {
    const a = pick(world.nations);
    const b = pick(world.nations.filter((n) => n.id !== a.id));
    if (a && b && !a.atWarWith.includes(b.id)) {
      a.atWarWith.push(b.id);
      b.atWarWith.push(a.id);
      pushEvent(`บอทผู้นำ ${a.name} ประกาศสงครามกับ ${b.name}!`);
    }
  }

  if (world.tick % 6 === 0) {
    saveWorld();
  }

  io.emit("world:state", getPublicState());
}, 5000);

server.listen(PORT, () => {
  console.log(`PsycheRealm server listening on port ${PORT}`);
});
