const canvas = document.getElementById("sim");
const ctx = canvas.getContext("2d");
const W = canvas.width;
const H = canvas.height;

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

class SpatialHash {
  constructor(cell = 42) {
    this.cell = cell;
    this.buckets = new Map();
  }
  clear() { this.buckets.clear(); }
  key(x, y) { return `${x},${y}`; }
  add(item, x, y) {
    const ix = Math.floor(x / this.cell);
    const iy = Math.floor(y / this.cell);
    const k = this.key(ix, iy);
    if (!this.buckets.has(k)) this.buckets.set(k, []);
    this.buckets.get(k).push(item);
  }
  query(x, y, r) {
    const c = this.cell;
    const minX = Math.floor((x - r) / c);
    const maxX = Math.floor((x + r) / c);
    const minY = Math.floor((y - r) / c);
    const maxY = Math.floor((y + r) / c);
    const out = [];
    for (let iy = minY; iy <= maxY; iy++) {
      for (let ix = minX; ix <= maxX; ix++) {
        const b = this.buckets.get(this.key(ix, iy));
        if (b) out.push(...b);
      }
    }
    return out;
  }
}

const field = {
  scale: 70,
  strength: 0.06,
  seedA: rand(0, 999),
  seedB: rand(0, 999),
};

function hash2(x, y, s) {
  return Math.sin(x * 12.9898 + y * 78.233 + s * 37.719) * 43758.5453;
}
function flowAt(x, y, t) {
  const gx = x / field.scale;
  const gy = y / field.scale;
  const n = hash2(gx + t * 0.12, gy - t * 0.08, field.seedA);
  const m = hash2(gx - t * 0.05, gy + t * 0.11, field.seedB);
  const a = ((n - Math.floor(n)) * 6.28318 + (m - Math.floor(m)) * 1.2);
  return { x: Math.cos(a), y: Math.sin(a) };
}

const swarm = [];
const obstacles = [];
const hash = new SpatialHash(44);

function makeAgent(x = rand(0, W), y = rand(0, H)) {
  const a = rand(0, Math.PI * 2);
  return {
    x, y,
    vx: Math.cos(a) * rand(30, 120),
    vy: Math.sin(a) * rand(30, 120),
    maxSpeed: rand(145, 210),
    id: Math.random().toString(36).slice(2),
    hue: rand(175, 345),
  };
}

for (let i = 0; i < 260; i++) swarm.push(makeAgent());
for (let i = 0; i < 6; i++) obstacles.push({ x: rand(120, W - 120), y: rand(120, H - 120), r: rand(28, 50) });

const weights = {
  align: 0.58,
  cohesion: 0.37,
  separate: 0.92,
  flow: 0.53,
  obstacle: 1.25,
};

let last = performance.now();
let t = 0;

function update(dt) {
  t += dt;
  hash.clear();
  for (const b of swarm) hash.add(b, b.x, b.y);

  for (const b of swarm) {
    const near = hash.query(b.x, b.y, 72);

    let ax = 0, ay = 0;
    let mx = 0, my = 0;
    let cx = 0, cy = 0;
    let count = 0;

    for (const n of near) {
      if (n === b) continue;
      const dx = n.x - b.x;
      const dy = n.y - b.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 72 * 72 || d2 < 1) continue;
      const d = Math.sqrt(d2);
      mx += n.vx;
      my += n.vy;
      cx += n.x;
      cy += n.y;
      count++;

      if (d < 30) {
        ax -= (dx / d) * (30 - d) * weights.separate;
        ay -= (dy / d) * (30 - d) * weights.separate;
      }
    }

    if (count > 0) {
      mx /= count; my /= count;
      const ml = Math.hypot(mx, my) || 1;
      mx = (mx / ml) * b.maxSpeed;
      my = (my / ml) * b.maxSpeed;
      ax += (mx - b.vx) * weights.align * 0.015;
      ay += (my - b.vy) * weights.align * 0.015;

      cx /= count; cy /= count;
      ax += (cx - b.x) * weights.cohesion * 0.0022;
      ay += (cy - b.y) * weights.cohesion * 0.0022;
    }

    const f = flowAt(b.x, b.y, t);
    ax += f.x * b.maxSpeed * field.strength * weights.flow;
    ay += f.y * b.maxSpeed * field.strength * weights.flow;

    for (const o of obstacles) {
      const dx = b.x - o.x;
      const dy = b.y - o.y;
      const d = Math.hypot(dx, dy) || 1;
      const range = o.r + 55;
      if (d < range) {
        const force = (range - d) / range;
        ax += (dx / d) * force * b.maxSpeed * 0.75 * weights.obstacle;
        ay += (dy / d) * force * b.maxSpeed * 0.75 * weights.obstacle;
      }
    }

    const edge = 54;
    if (b.x < edge) ax += (edge - b.x) * 0.8;
    if (b.x > W - edge) ax -= (b.x - (W - edge)) * 0.8;
    if (b.y < edge) ay += (edge - b.y) * 0.8;
    if (b.y > H - edge) ay -= (b.y - (H - edge)) * 0.8;

    b.vx += ax * dt;
    b.vy += ay * dt;

    const s = Math.hypot(b.vx, b.vy) || 1;
    const cap = b.maxSpeed;
    if (s > cap) {
      b.vx = (b.vx / s) * cap;
      b.vy = (b.vy / s) * cap;
    }

    b.x += b.vx * dt;
    b.y += b.vy * dt;

    b.x = clamp(b.x, 0, W);
    b.y = clamp(b.y, 0, H);
  }
}

function drawBackground() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#0b1a2a");
  g.addColorStop(1, "#081320");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  ctx.globalAlpha = 0.18;
  ctx.strokeStyle = "#6da4ff";
  for (let x = 0; x < W; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x + Math.sin(t * 0.4 + x * 0.03) * 4, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawFlowHints() {
  ctx.globalAlpha = 0.24;
  ctx.strokeStyle = "#75d9ffaa";
  for (let y = 18; y < H; y += 90) {
    for (let x = 18; x < W; x += 90) {
      const f = flowAt(x, y, t);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + f.x * 19, y + f.y * 19);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

function drawObstacles() {
  for (const o of obstacles) {
    const gg = ctx.createRadialGradient(o.x, o.y, 2, o.x, o.y, o.r + 35);
    gg.addColorStop(0, "#ff5d8fbb");
    gg.addColorStop(1, "#ff5d8f00");
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.arc(o.x, o.y, o.r + 35, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ff5d8f88";
    ctx.beginPath();
    ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSwarm() {
  for (const b of swarm) {
    const a = Math.atan2(b.vy, b.vx);
    const r = 5.6;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(a);
    ctx.fillStyle = `hsl(${b.hue},95%,68%)`;
    ctx.beginPath();
    ctx.moveTo(r * 1.7, 0);
    ctx.lineTo(-r, -r * 0.85);
    ctx.lineTo(-r, r * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function render() {
  drawBackground();
  drawFlowHints();
  drawObstacles();
  drawSwarm();

  ctx.fillStyle = "#e9f4ff";
  ctx.font = "700 16px Manrope";
  ctx.fillText(`Agents: ${swarm.length}`, 18, 28);
  ctx.fillText(`Repulsors: ${obstacles.length}`, 18, 50);
}

function loop(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  update(dt);
  render();
  requestAnimationFrame(loop);
}

canvas.addEventListener("click", (e) => {
  const rect = canvas.getBoundingClientRect();
  const sx = canvas.width / rect.width;
  const sy = canvas.height / rect.height;
  const x = (e.clientX - rect.left) * sx;
  const y = (e.clientY - rect.top) * sy;

  if (e.shiftKey) {
    if (!obstacles.length) return;
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      const d = (o.x - x) ** 2 + (o.y - y) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    obstacles.splice(best, 1);
  } else {
    obstacles.push({ x, y, r: rand(24, 54) });
  }
});

window.addEventListener("keydown", (e) => {
  if (e.code === "KeyR") {
    field.seedA = rand(0, 999);
    field.seedB = rand(0, 999);
  }
  if (e.code === "KeyB") {
    for (let i = 0; i < 80; i++) swarm.push(makeAgent(rand(0, W), rand(0, H)));
  }
  if (e.code === "KeyC") {
    obstacles.length = 0;
  }
});

requestAnimationFrame(loop);
