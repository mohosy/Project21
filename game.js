const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const overlay = document.getElementById("overlay");

const W = canvas.width;
const H = canvas.height;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist2 = (a, b) => {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
};

const rand = (a, b) => a + Math.random() * (b - a);

class SpatialHash {
  constructor(cell = 70) {
    this.cell = cell;
    this.map = new Map();
  }

  clear() {
    this.map.clear();
  }

  _key(ix, iy) {
    return `${ix},${iy}`;
  }

  _cellRange(x, y, r = 0) {
    const c = this.cell;
    const minX = Math.floor((x - r) / c);
    const minY = Math.floor((y - r) / c);
    const maxX = Math.floor((x + r) / c);
    const maxY = Math.floor((y + r) / c);
    return { minX, minY, maxX, maxY };
  }

  insert(item, x, y, r = 0) {
    const { minX, minY, maxX, maxY } = this._cellRange(x, y, r);
    for (let iy = minY; iy <= maxY; iy++) {
      for (let ix = minX; ix <= maxX; ix++) {
        const k = this._key(ix, iy);
        if (!this.map.has(k)) this.map.set(k, []);
        this.map.get(k).push(item);
      }
    }
  }

  query(x, y, r = 0) {
    const { minX, minY, maxX, maxY } = this._cellRange(x, y, r);
    const out = [];
    const seen = new Set();
    for (let iy = minY; iy <= maxY; iy++) {
      for (let ix = minX; ix <= maxX; ix++) {
        const arr = this.map.get(this._key(ix, iy));
        if (!arr) continue;
        for (const item of arr) {
          if (seen.has(item)) continue;
          seen.add(item);
          out.push(item);
        }
      }
    }
    return out;
  }
}

function circleRectCollision(c, r, rect) {
  const nx = clamp(c.x, rect.x, rect.x + rect.w);
  const ny = clamp(c.y, rect.y, rect.y + rect.h);
  const dx = c.x - nx;
  const dy = c.y - ny;
  return dx * dx + dy * dy <= r * r;
}

class PriorityQueue {
  constructor() {
    this.arr = [];
  }

  push(node, p) {
    this.arr.push({ node, p });
  }

  pop() {
    if (!this.arr.length) return null;
    let best = 0;
    for (let i = 1; i < this.arr.length; i++) {
      if (this.arr[i].p < this.arr[best].p) best = i;
    }
    const [item] = this.arr.splice(best, 1);
    return item.node;
  }

  get length() {
    return this.arr.length;
  }
}

class GridNav {
  constructor(cols, rows, cell, blockedFn) {
    this.cols = cols;
    this.rows = rows;
    this.cell = cell;
    this.blocked = new Uint8Array(cols * rows);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        this.blocked[y * cols + x] = blockedFn(x, y) ? 1 : 0;
      }
    }
  }

  idx(x, y) {
    return y * this.cols + x;
  }

  inBounds(x, y) {
    return x >= 0 && y >= 0 && x < this.cols && y < this.rows;
  }

  isBlocked(x, y) {
    return this.blocked[this.idx(x, y)] === 1;
  }

  worldToCell(x, y) {
    return {
      x: clamp(Math.floor(x / this.cell), 0, this.cols - 1),
      y: clamp(Math.floor(y / this.cell), 0, this.rows - 1),
    };
  }

  cellToWorldCenter(x, y) {
    return { x: x * this.cell + this.cell * 0.5, y: y * this.cell + this.cell * 0.5 };
  }

  neighbors(cx, cy) {
    const out = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (!this.inBounds(nx, ny) || this.isBlocked(nx, ny)) continue;
        out.push({ x: nx, y: ny, cost: dx === 0 || dy === 0 ? 1 : 1.4142 });
      }
    }
    return out;
  }

  findPath(startW, goalW, maxExpand = 2600) {
    const start = this.worldToCell(startW.x, startW.y);
    const goal = this.worldToCell(goalW.x, goalW.y);
    if (this.isBlocked(start.x, start.y) || this.isBlocked(goal.x, goal.y)) return null;

    const open = new PriorityQueue();
    const startId = this.idx(start.x, start.y);
    const goalId = this.idx(goal.x, goal.y);
    const g = new Float32Array(this.cols * this.rows);
    const parent = new Int32Array(this.cols * this.rows);
    g.fill(Infinity);
    parent.fill(-1);

    const h = (x, y) => {
      const dx = x - goal.x;
      const dy = y - goal.y;
      return Math.hypot(dx, dy);
    };

    g[startId] = 0;
    open.push(start, h(start.x, start.y));
    let expanded = 0;

    while (open.length && expanded < maxExpand) {
      expanded++;
      const cur = open.pop();
      const curId = this.idx(cur.x, cur.y);
      if (curId === goalId) {
        const path = [];
        let p = curId;
        while (p !== -1) {
          const x = p % this.cols;
          const y = (p / this.cols) | 0;
          path.push(this.cellToWorldCenter(x, y));
          p = parent[p];
        }
        path.reverse();
        return path;
      }

      const ng = g[curId];
      for (const n of this.neighbors(cur.x, cur.y)) {
        const nid = this.idx(n.x, n.y);
        const candidate = ng + n.cost;
        if (candidate < g[nid]) {
          g[nid] = candidate;
          parent[nid] = curId;
          open.push({ x: n.x, y: n.y }, candidate + h(n.x, n.y));
        }
      }
    }
    return null;
  }
}

class ArenaGame {
  constructor() {
    this.keys = new Set();
    this.particles = [];
    this.bullets = [];
    this.drones = [];
    this.pickups = [];
    this.hash = new SpatialHash(72);

    this.obstacles = this.makeObstacles();
    const cell = 32;
    this.nav = new GridNav(Math.floor(W / cell), Math.floor(H / cell), cell, (x, y) => {
      const cx = x * cell + cell * 0.5;
      const cy = y * cell + cell * 0.5;
      return this.obstacles.some((o) => circleRectCollision({ x: cx, y: cy }, 13, o));
    });

    this.players = [
      this.makePlayer(1, 140, H / 2, "#2ae8ff", {
        up: "KeyW", down: "KeyS", left: "KeyA", right: "KeyD", shoot: "KeyG", dash: "KeyF", drone: "KeyQ"
      }),
      this.makePlayer(2, W - 140, H / 2, "#ff6a8f", {
        up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight", shoot: "KeyL", dash: "KeyK", drone: "Slash"
      }),
    ];

    this.core = { x: W / 2, y: H / 2, r: 32, pulse: 0 };
    this.winText = "";
    this.gameOver = false;
    this.round = 1;
    this.fixedDt = 1 / 120;
    this.acc = 0;
    this.last = performance.now();

    this.pickupTimer = 0;

    this.bindEvents();
    requestAnimationFrame(this.loop.bind(this));
  }

  makePlayer(id, x, y, color, controls) {
    return {
      id,
      x,
      y,
      vx: 0,
      vy: 0,
      r: 18,
      color,
      hp: 100,
      energy: 0,
      score: 0,
      shootCd: 0,
      dashCd: 0,
      dashTime: 0,
      droneCd: 0,
      hitFlash: 0,
      controls,
    };
  }

  makeObstacles() {
    return [
      { x: 260, y: 130, w: 120, h: 220 },
      { x: 260, y: 470, w: 120, h: 120 },
      { x: 820, y: 110, w: 130, h: 200 },
      { x: 820, y: 430, w: 130, h: 160 },
      { x: 530, y: 260, w: 140, h: 70 },
      { x: 530, y: 390, w: 140, h: 70 },
    ];
  }

  bindEvents() {
    window.addEventListener("keydown", (e) => {
      this.keys.add(e.code);
      if (e.code === "Space" && this.gameOver) this.resetRound();
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
  }

  isPressed(code) {
    return this.keys.has(code);
  }

  resetRound() {
    this.players[0].x = 140;
    this.players[0].y = H / 2;
    this.players[1].x = W - 140;
    this.players[1].y = H / 2;
    this.players.forEach((p) => {
      p.hp = 100;
      p.energy = 0;
      p.shootCd = 0;
      p.dashCd = 0;
      p.dashTime = 0;
      p.droneCd = 0;
      p.hitFlash = 0;
      p.vx = 0;
      p.vy = 0;
    });
    this.bullets.length = 0;
    this.drones.length = 0;
    this.particles.length = 0;
    this.pickups.length = 0;
    this.gameOver = false;
    this.winText = "";
    overlay.textContent = "";
  }

  spawnBullet(p) {
    const enemy = this.players[p.id === 1 ? 1 : 0];
    const dx = enemy.x - p.x;
    const dy = enemy.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const sp = 700;
    this.bullets.push({
      x: p.x + (dx / d) * (p.r + 4),
      y: p.y + (dy / d) * (p.r + 4),
      vx: (dx / d) * sp,
      vy: (dy / d) * sp,
      r: 4,
      dmg: 9,
      owner: p.id,
      life: 1.5,
      color: p.color,
    });
  }

  spawnDrone(owner) {
    const enemy = this.players[owner.id === 1 ? 1 : 0];
    this.drones.push({
      owner: owner.id,
      x: owner.x + rand(-12, 12),
      y: owner.y + rand(-12, 12),
      vx: 0,
      vy: 0,
      r: 11,
      hp: 24,
      color: owner.color,
      path: null,
      pathIndex: 0,
      repath: 0,
      targetId: enemy.id,
      attackCd: 0,
    });
  }

  spawnPickup() {
    let tries = 0;
    while (tries++ < 50) {
      const p = { x: rand(70, W - 70), y: rand(70, H - 70), r: 8, v: rand(18, 32), t: 0 };
      const blocked = this.obstacles.some((o) => circleRectCollision(p, p.r + 8, o));
      if (!blocked) {
        this.pickups.push(p);
        break;
      }
    }
  }

  damagePlayer(victim, amount, attacker) {
    victim.hp = Math.max(0, victim.hp - amount);
    victim.hitFlash = 0.18;
    for (let i = 0; i < 10; i++) {
      this.particles.push({
        x: victim.x,
        y: victim.y,
        vx: rand(-120, 120),
        vy: rand(-120, 120),
        life: rand(0.15, 0.32),
        max: 0.32,
        color: victim.color,
        size: rand(1, 3),
      });
    }

    if (victim.hp <= 0 && !this.gameOver) {
      attacker.score += 1;
      this.gameOver = true;
      this.winText = `PLAYER ${attacker.id} WINS ROUND ${this.round}`;
      this.round++;
      overlay.textContent = `${this.winText}  |  PRESS SPACE`;
    }
  }

  moveWithCollision(ent, dt) {
    ent.x += ent.vx * dt;
    ent.y += ent.vy * dt;

    ent.x = clamp(ent.x, ent.r, W - ent.r);
    ent.y = clamp(ent.y, ent.r, H - ent.r);

    for (const o of this.obstacles) {
      if (!circleRectCollision(ent, ent.r, o)) continue;
      const nx = clamp(ent.x, o.x, o.x + o.w);
      const ny = clamp(ent.y, o.y, o.y + o.h);
      const dx = ent.x - nx;
      const dy = ent.y - ny;
      const d = Math.hypot(dx, dy) || 1;
      const push = ent.r - d + 0.2;
      ent.x += (dx / d) * push;
      ent.y += (dy / d) * push;
    }
  }

  updatePlayer(p, dt) {
    const c = p.controls;
    let ax = 0;
    let ay = 0;
    if (this.isPressed(c.left)) ax -= 1;
    if (this.isPressed(c.right)) ax += 1;
    if (this.isPressed(c.up)) ay -= 1;
    if (this.isPressed(c.down)) ay += 1;

    const len = Math.hypot(ax, ay) || 1;
    ax /= len;
    ay /= len;

    const speed = p.dashTime > 0 ? 430 : 220;
    p.vx = ax * speed;
    p.vy = ay * speed;

    if (this.isPressed(c.dash) && p.dashCd <= 0) {
      p.dashCd = 1.3;
      p.dashTime = 0.14;
      if (Math.hypot(ax, ay) < 0.1) {
        p.vx = p.id === 1 ? 350 : -350;
        p.vy = 0;
      }
    }

    if (this.isPressed(c.shoot) && p.shootCd <= 0) {
      this.spawnBullet(p);
      p.shootCd = 0.17;
    }

    if (this.isPressed(c.drone) && p.energy >= 35 && p.droneCd <= 0) {
      this.spawnDrone(p);
      p.energy -= 35;
      p.droneCd = 0.8;
    }

    p.shootCd -= dt;
    p.dashCd -= dt;
    p.dashTime -= dt;
    p.droneCd -= dt;
    p.hitFlash -= dt;

    this.moveWithCollision(p, dt);

    if (dist2(p, this.core) < (p.r + this.core.r + 6) * (p.r + this.core.r + 6)) {
      p.energy = Math.min(100, p.energy + 16 * dt);
    }
  }

  updateBullets(dt) {
    const next = [];

    for (const b of this.bullets) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0 || b.x < -20 || b.x > W + 20 || b.y < -20 || b.y > H + 20) continue;

      let hitWall = false;
      for (const o of this.obstacles) {
        if (circleRectCollision(b, b.r, o)) {
          hitWall = true;
          for (let i = 0; i < 3; i++) {
            this.particles.push({
              x: b.x, y: b.y,
              vx: rand(-80, 80), vy: rand(-80, 80),
              life: 0.18, max: 0.18,
              color: "#d7ecff", size: 1.6
            });
          }
          break;
        }
      }
      if (hitWall) continue;

      const candidates = this.hash.query(b.x, b.y, 26);
      let consumed = false;
      for (const e of candidates) {
        if (!e.type || e.type !== "player") continue;
        if (e.id === b.owner) continue;
        if ((e.x - b.x) ** 2 + (e.y - b.y) ** 2 <= (e.r + b.r) ** 2) {
          const attacker = this.players[b.owner - 1];
          const victim = this.players[e.id - 1];
          this.damagePlayer(victim, b.dmg, attacker);
          attacker.energy = Math.min(100, attacker.energy + 6);
          consumed = true;
          break;
        }
      }
      if (!consumed) next.push(b);
    }

    this.bullets = next;
  }

  updateDrones(dt) {
    const next = [];
    for (const d of this.drones) {
      d.repath -= dt;
      d.attackCd -= dt;

      const target = this.players[d.targetId - 1];
      if (!target || target.hp <= 0) continue;

      if (d.repath <= 0 || !d.path || d.pathIndex >= d.path.length) {
        d.path = this.nav.findPath({ x: d.x, y: d.y }, { x: target.x, y: target.y });
        d.pathIndex = 0;
        d.repath = 0.45;
      }

      let tx = target.x;
      let ty = target.y;
      if (d.path && d.path.length > 1 && d.pathIndex < d.path.length) {
        const p = d.path[d.pathIndex];
        tx = p.x;
        ty = p.y;
        const ddx = tx - d.x;
        const ddy = ty - d.y;
        if (ddx * ddx + ddy * ddy < 16 * 16) d.pathIndex++;
      }

      const dx = tx - d.x;
      const dy = ty - d.y;
      const l = Math.hypot(dx, dy) || 1;
      const desiredX = (dx / l) * 190;
      const desiredY = (dy / l) * 190;

      d.vx += (desiredX - d.vx) * 0.22;
      d.vy += (desiredY - d.vy) * 0.22;

      this.moveWithCollision(d, dt);

      if (dist2(d, target) <= (d.r + target.r + 3) ** 2 && d.attackCd <= 0) {
        const attacker = this.players[d.owner - 1];
        this.damagePlayer(target, 8, attacker);
        d.attackCd = 0.45;
        d.hp -= 8;
      }

      d.hp -= dt * 2.4;
      if (d.hp > 0) next.push(d);
      else {
        for (let i = 0; i < 8; i++) {
          this.particles.push({
            x: d.x,
            y: d.y,
            vx: rand(-100, 100),
            vy: rand(-100, 100),
            life: rand(0.2, 0.4),
            max: 0.4,
            color: d.color,
            size: rand(1.6, 3.4),
          });
        }
      }
    }
    this.drones = next;
  }

  updatePickups(dt) {
    this.pickupTimer += dt;
    if (this.pickupTimer > 2.2 && this.pickups.length < 5) {
      this.spawnPickup();
      this.pickupTimer = 0;
    }

    const next = [];
    for (const p of this.pickups) {
      p.t += dt;
      let eaten = false;
      for (const pl of this.players) {
        if (dist2(p, pl) <= (p.r + pl.r) ** 2) {
          pl.energy = Math.min(100, pl.energy + 14);
          eaten = true;
          break;
        }
      }
      if (!eaten) next.push(p);
    }
    this.pickups = next;
  }

  rebuildSpatialHash() {
    this.hash.clear();
    for (const p of this.players) {
      this.hash.insert({ type: "player", id: p.id, x: p.x, y: p.y, r: p.r }, p.x, p.y, p.r);
    }
  }

  update(dt) {
    if (this.gameOver) return;

    this.core.pulse += dt * 2.2;

    for (const p of this.players) this.updatePlayer(p, dt);
    this.rebuildSpatialHash();
    this.updateBullets(dt);
    this.updateDrones(dt);
    this.updatePickups(dt);

    const nextParticles = [];
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
      if (p.life > 0) nextParticles.push(p);
    }
    this.particles = nextParticles;
  }

  drawBackground() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#0f1f31");
    g.addColorStop(1, "#0c1626");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.globalAlpha = 0.25;
    ctx.strokeStyle = "#7da7ff2a";
    ctx.lineWidth = 1;
    const s = 40;
    for (let x = 0; x < W; x += s) {
      ctx.beginPath();
      ctx.moveTo(x + Math.sin(performance.now() * 0.0007 + x * 0.03) * 3, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawCore() {
    const r = this.core.r + Math.sin(this.core.pulse) * 6;
    const glow = ctx.createRadialGradient(this.core.x, this.core.y, 4, this.core.x, this.core.y, 88);
    glow.addColorStop(0, "#8bf2ffbb");
    glow.addColorStop(1, "#8bf2ff00");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(this.core.x, this.core.y, 88, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#a6f8ff";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(this.core.x, this.core.y, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  drawObstacles() {
    for (const o of this.obstacles) {
      const grad = ctx.createLinearGradient(o.x, o.y, o.x + o.w, o.y + o.h);
      grad.addColorStop(0, "#1f2e45");
      grad.addColorStop(1, "#2a3f5f");
      ctx.fillStyle = grad;
      ctx.strokeStyle = "#a3bfe946";
      ctx.lineWidth = 2;
      ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.strokeRect(o.x, o.y, o.w, o.h);
    }
  }

  drawEntityGlow(x, y, r, color) {
    const g = ctx.createRadialGradient(x, y, 2, x, y, r * 2.4);
    g.addColorStop(0, `${color}AA`);
    g.addColorStop(1, `${color}00`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.4, 0, Math.PI * 2);
    ctx.fill();
  }

  drawPlayers() {
    for (const p of this.players) {
      this.drawEntityGlow(p.x, p.y, p.r, p.color);
      ctx.beginPath();
      ctx.fillStyle = p.hitFlash > 0 ? "#ffffff" : p.color;
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#09151f";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawBullets() {
    for (const b of this.bullets) {
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawDrones() {
    for (const d of this.drones) {
      this.drawEntityGlow(d.x, d.y, d.r, d.color);
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.moveTo(d.x + d.r, d.y);
      ctx.lineTo(d.x - d.r * 0.6, d.y - d.r * 0.8);
      ctx.lineTo(d.x - d.r * 0.6, d.y + d.r * 0.8);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawPickups() {
    for (const p of this.pickups) {
      const z = Math.sin(p.t * 6) * 2;
      ctx.fillStyle = "#80ffad";
      ctx.beginPath();
      ctx.arc(p.x, p.y + z, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawParticles() {
    for (const p of this.particles) {
      ctx.globalAlpha = p.life / p.max;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  drawHUD() {
    const [p1, p2] = this.players;
    const pad = 16;

    const drawBar = (x, y, w, h, v, max, color) => {
      ctx.fillStyle = "#00000066";
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = color;
      ctx.fillRect(x, y, (v / max) * w, h);
      ctx.strokeStyle = "#d5e6ff44";
      ctx.strokeRect(x, y, w, h);
    };

    drawBar(pad, pad, 280, 14, p1.hp, 100, "#2ae8ff");
    drawBar(pad, pad + 20, 280, 10, p1.energy, 100, "#80ffad");

    drawBar(W - 280 - pad, pad, 280, 14, p2.hp, 100, "#ff6a8f");
    drawBar(W - 280 - pad, pad + 20, 280, 10, p2.energy, 100, "#80ffad");

    ctx.fillStyle = "#eff6ff";
    ctx.font = '700 16px "Space Grotesk"';
    ctx.fillText(`P1 SCORE: ${p1.score}`, pad, 66);
    const t = `P2 SCORE: ${p2.score}`;
    ctx.fillText(t, W - pad - ctx.measureText(t).width, 66);
  }

  render() {
    this.drawBackground();
    this.drawCore();
    this.drawObstacles();
    this.drawPickups();
    this.drawDrones();
    this.drawPlayers();
    this.drawBullets();
    this.drawParticles();
    this.drawHUD();
  }

  loop(now) {
    const frameDt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.acc += frameDt;

    while (this.acc >= this.fixedDt) {
      this.update(this.fixedDt);
      this.acc -= this.fixedDt;
    }

    this.render();
    requestAnimationFrame(this.loop.bind(this));
  }
}

new ArenaGame();
