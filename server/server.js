const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const cors = require('cors');
const { Server } = require('socket.io');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3000;
const MAP_WIDTH = 700;
const MAP_HEIGHT = 520;
const DATA_DIR = path.join(__dirname, 'data');
const SAVE_FILE = path.join(DATA_DIR, 'worlds.json');

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

function clamp(v, min = 0, max = 100) {
  return Math.max(min, Math.min(max, Math.round(v)));
}

function createEmptyServer(name) {
  const resources = [];
  const types = ['food', 'mat', 'gold'];
  for (let i = 0; i < 40; i++) {
    resources.push({
      id: 'res-' + Math.random().toString(36).slice(2, 8),
      type: types[Math.floor(Math.random() * types.length)],
      x: 25 + Math.random() * (MAP_WIDTH - 50),
      y: 25 + Math.random() * (MAP_HEIGHT - 50),
      amount: 10 + Math.floor(Math.random() * 12)
    });
  }
  return {
    id: name,
    name,
    bots: [],
    resources,
    nations: [],
    religions: [],
    chat: [{ sender: 'SYSTEM', text: `ยินดีต้อนรับสู่เซิร์ฟเวอร์ ${name} (Multiplayer Online)`, ts: Date.now() }],
    logs: [{ msg: `🌐 เซิร์ฟเวอร์ <b>${name}</b> พร้อมทำงาน`, type: 'nation', year: 1 }],
    tick: 0,
    wars: 0
  };
}

function generateHumanDNA(text) {
  const t = String(text || '').toLowerCase();
  const s = {
    iq: 90 + Math.random() * 25,
    eq: 50 + Math.random() * 30,
    creativity: 40 + Math.random() * 35,
    wisdom: 35 + Math.random() * 25,
    morality: 50 + Math.random() * 20,
    empathy: 45 + Math.random() * 25,
    malice: 10 + Math.random() * 15,
    cunning: 20 + Math.random() * 20,
    ego: 25 + Math.random() * 25,
    faith: 25 + Math.random() * 25,
    ambition: 35 + Math.random() * 30,
    social: 45 + Math.random() * 30,
    health: 85 + Math.random() * 15,
    stress: 15 + Math.random() * 15,
    happiness: 60 + Math.random() * 20
  };

  if (/ฉลาด|วางแผน|วิเคราะห์|กลยุทธ์|นักปราชญ์|smart|genius|iq/.test(t)) { s.iq += 32; s.wisdom += 20; }
  if (/สร้างสรรค์|ศิลปะ|คิดค้น|creative|art/.test(t)) { s.creativity += 35; s.iq += 10; }
  if (/ดี|เมตตา|ยุติธรรม|สงสาร|ใจดี|อบอุ่น|good|kind|empath|love/.test(t)) { s.morality += 35; s.empathy += 35; s.malice -= 15; }
  if (/ชั่ว|ร้าย|โหด|ฆ่า|ปล้น|อันตราย|สงคราม|evil|war|kill|dark/.test(t)) { s.malice += 55; s.morality -= 30; s.empathy -= 25; s.cunning += 25; }
  if (/เหลี่ยม|โกง|หักหลัง|เจ้าเล่ห์|ปั่น|cunning|betray|manipulate/.test(t)) { s.cunning += 55; s.morality -= 20; s.eq += 10; }
  if (/ผู้นำ|ราชา|ประเทศ|อาณาจักร|ยิ่งใหญ่|อำนาจ|king|leader|nation|empire/.test(t)) { s.ego += 45; s.ambition += 45; s.social += 20; }
  if (/ศาสนา|ลัทธิ|เทพ|ศรัทธา|พระเจ้า|ความเชื่อ|religion|cult|faith|god/.test(t)) { s.faith += 60; s.eq += 15; s.social += 15; }
  if (/สันโดษ|คนเดียว|เก็บตัว|เงียบ|alone|introvert|solo/.test(t)) { s.social -= 40; s.wisdom += 10; }
  if (/เงิน|รวย|ค้าขาย|ธุรกิจ|gold|money|trade|rich/.test(t)) { s.ambition += 35; s.cunning += 20; s.iq += 10; }

  Object.keys(s).forEach((k) => {
    s[k] = k === 'iq' ? Math.min(165, Math.round(s[k])) : clamp(s[k]);
  });

  s.mbti = `${s.social >= 50 ? 'E' : 'I'}${s.iq >= 108 ? 'N' : 'S'}${s.empathy >= 52 ? 'F' : 'T'}${s.iq >= 108 || s.ambition >= 60 ? 'J' : 'P'}`;
  s.color = s.malice > 55 ? '#f43f5e' : s.faith > 65 ? '#c084fc' : s.ego > 65 ? '#facc15' : s.empathy > 65 ? '#10b981' : '#38bdf8';
  return s;
}

function mixDNA(d1, d2) {
  const avg = (a, b) => clamp((a + b) / 2 + (Math.random() - 0.5) * 18);
  const dna = {
    iq: Math.min(165, Math.round((d1.iq + d2.iq) / 2 + (Math.random() - 0.5) * 14)),
    eq: avg(d1.eq, d2.eq),
    creativity: avg(d1.creativity, d2.creativity),
    wisdom: avg(d1.wisdom, d2.wisdom),
    morality: avg(d1.morality, d2.morality),
    empathy: avg(d1.empathy, d2.empathy),
    malice: avg(d1.malice, d2.malice),
    cunning: avg(d1.cunning, d2.cunning),
    ego: avg(d1.ego, d2.ego),
    faith: avg(d1.faith, d2.faith),
    ambition: avg(d1.ambition, d2.ambition),
    social: avg(d1.social, d2.social),
    health: 95,
    stress: 10,
    happiness: 80
  };
  dna.mbti = `${dna.social >= 50 ? 'E' : 'I'}${dna.iq >= 108 ? 'N' : 'S'}${dna.empathy >= 52 ? 'F' : 'T'}${dna.iq >= 108 || dna.ambition >= 60 ? 'J' : 'P'}`;
  dna.color = '#c084fc';
  return dna;
}

function addLog(world, msg, type = '') {
  world.logs.unshift({ msg, type, year: Math.floor(world.tick / 120) + 1 });
  if (world.logs.length > 90) world.logs.pop();
}

function createBot(world, ownerId, ownerName, name, promptText, dnaOverride = null, gen = 1, x = null, y = null) {
  const dna = dnaOverride || generateHumanDNA(promptText);
  const bot = {
    id: 'bot-' + Math.random().toString(36).slice(2, 9),
    ownerId,
    ownerName: String(ownerName || 'Guest').slice(0, 20),
    name: String(name || '').trim().slice(0, 24) || `Human-${world.bots.length + 1}`,
    promptLocked: String(promptText || 'Gen 2 inherited').trim().slice(0, 400),
    locked: true,
    gen,
    x: x ?? (50 + Math.random() * (MAP_WIDTH - 100)),
    y: y ?? (50 + Math.random() * (MAP_HEIGHT - 100)),
    age: gen > 1 ? 0 : 18 + Math.floor(Math.random() * 10),
    food: 45,
    mat: 15,
    gold: 25,
    weapon: false,
    alive: true,
    hasChild: false,
    nationId: null,
    religionId: null,
    partnerId: null,
    dna
  };
  world.bots.push(bot);
  addLog(world, `🔒 <b>${bot.name}</b> (${dna.mbti}) โดย <i>${bot.ownerName}</i> ถูกล็อกตัวตนถาวร!`);
  return bot;
}

function spawnSamples(world) {
  const samples = [
    ['อาเธอร์', 'ผู้นำ ทะเยอทะยาน ฉลาด วางแผนเก่ง อยากก่อตั้งประเทศและอาณาจักร ยุติธรรม'],
    ['เวสเปอร์', 'เหลี่ยมจัด เจ้าเล่ห์ ชั่วร้าย โหด อันตราย ชอบทำสงครามและหักหลัง'],
    ['โซเฟีย', 'ศรัทธาสูง อยากสร้างลัทธิศาสนาความสงบ ใจดี เมตตา'],
    ['ไค', 'ฉลาด ค้าขายเก่ง อยากรวย สร้างระบบเศรษฐกิจ สันโดษ'],
    ['ลูน่า', 'อบอุ่น ใจดี มีความรัก อยากสร้างครอบครัว มีลูก'],
    ['มาร์คัส', 'นักรบ ทะเยอทะยาน ฉลาด เหลี่ยมนิดหน่อย อยากเป็นผู้นำกองทัพ']
  ];
  samples.forEach(([n, p]) => createBot(world, 'system', 'World', n, p));
}

function loadWorlds() {
  try {
    if (fs.existsSync(SAVE_FILE)) {
      const raw = JSON.parse(fs.readFileSync(SAVE_FILE, 'utf8'));
      if (raw && typeof raw === 'object' && Object.keys(raw).length > 0) {
        return raw;
      }
    }
  } catch (err) {
    console.warn('Could not load saved worlds:', err.message);
  }
  const initial = {
    alpha: createEmptyServer('alpha'),
    beta: createEmptyServer('beta')
  };
  spawnSamples(initial.alpha);
  return initial;
}

function saveWorlds() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SAVE_FILE, JSON.stringify(servers));
  } catch (err) {
    // Ephemeral filesystem fallback
  }
}

const servers = loadWorlds();
const onlinePlayers = new Map(); // socket.id -> { id, nickname, serverId }

function getOnlineList(serverId) {
  const list = [];
  onlinePlayers.forEach((p) => {
    if (p.serverId === serverId) list.push({ id: p.id, nickname: p.nickname });
  });
  return list;
}

function stepWorld(world) {
  world.tick++;
  const types = ['food', 'mat', 'gold'];

  if (world.resources.length < 30 && world.tick % 40 === 0) {
    for (let i = 0; i < 6; i++) {
      world.resources.push({
        id: 'res-' + Math.random().toString(36).slice(2, 8),
        type: types[Math.floor(Math.random() * types.length)],
        x: 25 + Math.random() * (MAP_WIDTH - 50),
        y: 25 + Math.random() * (MAP_HEIGHT - 50),
        amount: 10
      });
    }
  }

  const alive = world.bots.filter((b) => b.alive);
  const isNewYear = world.tick % 120 === 0;

  for (const b of alive) {
    if (isNewYear) {
      b.age++;
      b.food = Math.max(0, b.food - 4);
      if (b.food <= 0) b.dna.health -= 12;
      if (b.age > 75 || b.dna.health <= 0) {
        b.alive = false;
        addLog(world, `✝ <b>${b.name}</b> เสียชีวิตในวัย ${b.age} ปี`, 'dead');
        continue;
      }
      b.dna.wisdom = clamp(b.dna.wisdom + 1);
    }

    let target = null;
    let minD = Infinity;
    for (const r of world.resources) {
      const d = Math.hypot(r.x - b.x, r.y - b.y);
      if (d < minD) { minD = d; target = r; }
    }

    if (target) {
      const a = Math.atan2(target.y - b.y, target.x - b.x);
      b.x = Math.max(15, Math.min(MAP_WIDTH - 15, b.x + Math.cos(a) * 1.25));
      b.y = Math.max(15, Math.min(MAP_HEIGHT - 15, b.y + Math.sin(a) * 1.25));
    }

    for (let i = world.resources.length - 1; i >= 0; i--) {
      const r = world.resources[i];
      if (Math.hypot(r.x - b.x, r.y - b.y) < 15) {
        if (r.type === 'food') b.food += r.amount;
        else if (r.type === 'mat') b.mat += r.amount;
        else b.gold += r.amount;
        world.resources.splice(i, 1);
      }
    }

    if (!b.weapon && b.mat >= 20 && (b.dna.malice > 40 || b.dna.ambition > 65)) {
      b.mat -= 20;
      b.weapon = true;
      addLog(world, `⚔️ <b>${b.name}</b> สร้างอาวุธเพื่อกองทัพ/ป้องกันตัว`, 'trade');
    }

    if (!b.nationId && b.gold >= 40 && b.dna.ego > 60 && b.dna.ambition > 60) {
      const nId = 'nat-' + Math.random().toString(36).slice(2, 7);
      const nName = `นคร${b.name}`;
      world.nations.push({
        id: nId, name: nName, leaderId: b.id, leaderName: b.name,
        x: b.x, y: b.y, color: b.dna.color, members: [b.id]
      });
      b.nationId = nId;
      b.gold -= 25;
      addLog(world, `🏛️ <b>${b.name}</b> สถาปนาประเทศ <b>${nName}</b>!`, 'nation');
    }

    if (!b.religionId && b.dna.faith > 65 && b.dna.wisdom > 35 && Math.random() < 0.01) {
      const rId = 'rel-' + Math.random().toString(36).slice(2, 7);
      const rName = `ลัทธิแสง${b.name}`;
      world.religions.push({ id: rId, name: rName, founderName: b.name, followers: [b.id] });
      b.religionId = rId;
      addLog(world, `🔮 <b>${b.name}</b> ก่อตั้ง <b>${rName}</b>!`, 'religion');
    }
  }

  for (let i = 0; i < alive.length; i++) {
    for (let j = i + 1; j < alive.length; j++) {
      const a = alive[i];
      const b = alive[j];
      if (Math.hypot(a.x - b.x, a.y - b.y) > 28 || Math.random() > 0.025) continue;

      if (a.nationId && !b.nationId) {
        const nat = world.nations.find((n) => n.id === a.nationId);
        if (nat && b.dna.ego < 70) {
          b.nationId = nat.id;
          nat.members.push(b.id);
          addLog(world, `🏛️ <b>${b.name}</b> เข้าร่วม <b>${nat.name}</b>`, 'nation');
        }
      } else if (a.religionId && !b.religionId && b.dna.faith > 30) {
        const rel = world.religions.find((r) => r.id === a.religionId);
        if (rel) {
          b.religionId = rel.id;
          rel.followers.push(b.id);
          addLog(world, `🔮 <b>${b.name}</b> หันมานับถือ <b>${rel.name}</b>`, 'religion');
        }
      } else if (a.nationId && b.nationId && a.nationId !== b.nationId && (a.dna.malice > 45 || a.dna.cunning > 60)) {
        world.wars++;
        const dmg = a.weapon ? 22 : 10;
        b.dna.health = clamp(b.dna.health - dmg);
        const steal = Math.min(b.gold, 10);
        b.gold -= steal;
        a.gold += steal;
        addLog(world, `⚔️ สงคราม! <b>${a.name}</b> โจมตี <b>${b.name}</b> ชิงทอง ${steal}💰`, 'war');
      } else if (a.food > 35 && b.food < 25 && b.gold >= 10) {
        a.food -= 10; b.food += 10; b.gold -= 10; a.gold += 10;
        addLog(world, `💰 <b>${a.name}</b> ค้าขายอาหารให้ <b>${b.name}</b>`, 'trade');
      } else if (!a.partnerId && !b.partnerId && a.dna.empathy > 50 && b.dna.empathy > 50) {
        a.partnerId = b.id; b.partnerId = a.id;
        addLog(world, `❤️ <b>${a.name}</b> และ <b>${b.name}</b> ตกหลุมรักและสร้างครอบครัว!`, 'love');
      } else if (a.partnerId === b.id && !a.hasChild && !b.hasChild && world.bots.length < 60) {
        a.hasChild = true; b.hasChild = true;
        const childDNA = mixDNA(a.dna, b.dna);
        const child = createBot(world, a.ownerId, a.ownerName, `${a.name.slice(0,2)}${b.name.slice(0,2)}-G${(a.gen||1)+1}`, 'Inherited family DNA', childDNA, (a.gen||1)+1, (a.x+b.x)/2, (a.y+b.y)/2);
        addLog(world, `👶 <b>${a.name}</b> & <b>${b.name}</b> มีลูกชื่อ <b>${child.name}</b>!`, 'love');
      }
    }
  }
}

function broadcastWorld(world) {
  io.to(world.id).emit('world:state', {
    servers: Object.keys(servers),
    online: getOnlineList(world.id),
    world
  });
}

setInterval(() => {
  Object.values(servers).forEach((world) => {
    stepWorld(world);
    if (world.tick % 4 === 0) broadcastWorld(world);
  });
  if (servers.alpha && servers.alpha.tick % 120 === 0) saveWorlds();
}, 250);

io.on('connection', (socket) => {
  const defaultServer = 'alpha';
  onlinePlayers.set(socket.id, { id: socket.id, nickname: `Player-${socket.id.slice(0, 4)}`, serverId: defaultServer });
  socket.join(defaultServer);
  broadcastWorld(servers[defaultServer]);

  socket.on('player:auth', ({ clientId, nickname, serverId }) => {
    const key = String(serverId || 'alpha').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'alpha';
    const prev = onlinePlayers.get(socket.id);
    if (prev && prev.serverId !== key) socket.leave(prev.serverId);
    if (!servers[key]) servers[key] = createEmptyServer(key);
    const cleanNick = String(nickname || '').trim().slice(0, 20) || `Player-${(clientId || socket.id).slice(-4)}`;
    onlinePlayers.set(socket.id, { id: clientId || socket.id, nickname: cleanNick, serverId: key });
    socket.join(key);
    broadcastWorld(servers[key]);
  });

  socket.on('server:join', (serverName) => {
    const key = String(serverName || 'alpha').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'alpha';
    const p = onlinePlayers.get(socket.id) || { id: socket.id, nickname: 'Guest', serverId: 'alpha' };
    socket.leave(p.serverId);
    if (!servers[key]) servers[key] = createEmptyServer(key);
    p.serverId = key;
    onlinePlayers.set(socket.id, p);
    socket.join(key);
    broadcastWorld(servers[key]);
  });

  socket.on('server:reset', () => {
    const p = onlinePlayers.get(socket.id);
    const key = p ? p.serverId : 'alpha';
    servers[key] = createEmptyServer(key);
    broadcastWorld(servers[key]);
  });

  socket.on('chat:send', ({ text, clientId, nickname }) => {
    const clean = String(text || '').trim().slice(0, 240);
    if (!clean) return;
    const p = onlinePlayers.get(socket.id);
    const key = p ? p.serverId : 'alpha';
    const world = servers[key];
    const sender = String(nickname || (p && p.nickname) || 'Guest').slice(0, 20);
    world.chat.push({ sender, senderId: clientId || socket.id, text: clean, ts: Date.now() });
    if (world.chat.length > 60) world.chat.shift();
    broadcastWorld(world);
  });

  socket.on('bot:create', ({ name, prompt, clientId, nickname }) => {
    if (!prompt || !String(prompt).trim()) return;
    const p = onlinePlayers.get(socket.id);
    const key = p ? p.serverId : 'alpha';
    const world = servers[key];
    createBot(world, clientId || socket.id, nickname || (p && p.nickname) || 'Player', name, prompt);
    saveWorlds();
    broadcastWorld(world);
  });

  socket.on('bot:delete', ({ botId, clientId }) => {
    const p = onlinePlayers.get(socket.id);
    const key = p ? p.serverId : 'alpha';
    const world = servers[key];
    const target = world.bots.find((b) => b.id === botId);
    if (!target) return;
    if (target.ownerId !== 'system' && target.ownerId !== clientId && target.ownerId !== socket.id) return;
    world.bots = world.bots.filter((b) => b.id !== botId);
    addLog(world, `🗑️ <b>${target.name}</b> ถูกลบออกจากโลกนี้`, 'dead');
    saveWorlds();
    broadcastWorld(world);
  });

  socket.on('bot:samples', () => {
    const p = onlinePlayers.get(socket.id);
    const key = p ? p.serverId : 'alpha';
    const world = servers[key];
    spawnSamples(world);
    broadcastWorld(world);
  });

  socket.on('disconnect', () => {
    const p = onlinePlayers.get(socket.id);
    onlinePlayers.delete(socket.id);
    if (p && servers[p.serverId]) broadcastWorld(servers[p.serverId]);
  });
});

app.get('/health', (_req, res) => res.status(200).json({ ok: true, online: onlinePlayers.size }));

server.listen(PORT, () => {
  console.log(`PsycheRealm Multiplayer server listening on ${PORT}`);
});
