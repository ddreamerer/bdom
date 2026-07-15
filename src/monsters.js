import * as THREE from "three";
import { CELL } from "./world.js";

const MONSTER_COUNT = 12;
const RESPAWN_DELAY = 4.5;

export function createMonsters(spawns, parent) {
  // Always keep a pool of 12; pad with far cells if needed
  const points = spawns.slice(0, MONSTER_COUNT);
  while (points.length < MONSTER_COUNT && spawns.length) {
    points.push(spawns[points.length % spawns.length].clone());
  }
  return points.map((pos, i) => createMonster(pos, parent, i));
}

function createMonster(pos, parent, id) {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x2a1010,
    roughness: 0.7,
    emissive: 0x551111,
    emissiveIntensity: 0.55,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.4, 0.55), bodyMat);
  body.position.y = 1.0;

  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.7, 0.55),
    new THREE.MeshStandardMaterial({
      color: 0x1a0808,
      emissive: 0x330000,
      emissiveIntensity: 0.4,
    })
  );
  head.position.y = 1.95;

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2020 });
  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.08), eyeMat);
  const eyeR = eyeL.clone();
  eyeL.position.set(-0.18, 2.0, 0.3);
  eyeR.position.set(0.18, 2.0, 0.3);

  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.0, 0.22), bodyMat);
  const armR = armL.clone();
  armL.position.set(-0.65, 1.15, 0.1);
  armR.position.set(0.65, 1.15, 0.1);

  const marker = new THREE.Mesh(
    new THREE.PlaneGeometry(0.5, 0.5),
    new THREE.MeshBasicMaterial({ color: 0xff3030, side: THREE.DoubleSide })
  );
  marker.position.set(0, 2.5, 0);

  group.add(body, head, eyeL, eyeR, armL, armR, marker);
  group.position.copy(pos);
  group.position.y = 0;
  parent.add(group);

  return {
    id,
    mesh: group,
    position: group.position,
    spawnPoint: pos.clone(),
    hp: 40 + (id % 3) * 12,
    maxHp: 40 + (id % 3) * 12,
    speed: 4.2 + (id % 4) * 0.35,
    radius: 0.55,
    attackCooldown: 0,
    attackRange: 1.65,
    alive: true,
    hitFlash: 0,
    path: [],
    pathTimer: 0,
    stuckTimer: 0,
    lastPos: pos.clone(),
    respawnTimer: 0,
  };
}

/**
 * Always hunt the player through the maze (even without line of sight).
 * Dead monsters respawn after a delay at a far spawn point.
 */
export function updateMonsters(
  monsters,
  playerPos,
  colliders,
  mazeGrid,
  spawnPoints,
  dt,
  onAttack,
  audio
) {
  const tmp = new THREE.Vector3();
  const goal = worldToCell(playerPos);

  for (const m of monsters) {
    // Respawn dead hunters
    if (!m.alive) {
      m.respawnTimer -= dt;
      if (m.respawnTimer <= 0) {
        respawnMonster(m, playerPos, spawnPoints);
      }
      continue;
    }

    if (m.hitFlash > 0) {
      m.hitFlash -= dt;
      m.mesh.traverse((o) => {
        if (o.isMesh && o.material && o.material.emissive) {
          o.material.emissiveIntensity = m.hitFlash > 0 ? 1.4 : 0.55;
        }
      });
    }

    m.attackCooldown = Math.max(0, m.attackCooldown - dt);
    m.pathTimer -= dt;

    const toPlayer = tmp.copy(playerPos).sub(m.position);
    toPlayer.y = 0;
    const dist = toPlayer.length();

    if (dist < m.attackRange && m.attackCooldown <= 0) {
      m.attackCooldown = 0.9;
      onAttack(12 + Math.random() * 8);
      audio.monster();
    }

    if (m.pathTimer <= 0 || m.path.length === 0) {
      m.pathTimer = 0.35 + (m.id % 5) * 0.05;
      const start = worldToCell(m.position);
      m.path = findPath(mazeGrid, start, goal);
    }

    let move = getHuntDirection(m, playerPos);

    const moved = m.position.distanceTo(m.lastPos);
    if (moved < 0.02 * (dt * 60)) {
      m.stuckTimer += dt;
      if (m.stuckTimer > 0.25) {
        m.pathTimer = 0;
        m.stuckTimer = 0;
        move = new THREE.Vector3(-move.z, 0, move.x);
        if (Math.random() < 0.5) move.negate();
      }
    } else {
      m.stuckTimer = 0;
    }
    m.lastPos.copy(m.position);

    const chaseMul = dist < 6 ? 1.35 : 1.15;
    const step = m.speed * chaseMul * dt;
    const next = m.position.clone().addScaledVector(move, step);
    resolveCircle(next, m.radius, colliders);
    m.position.copy(next);

    if (move.lengthSq() > 0.01) {
      m.mesh.rotation.y = Math.atan2(move.x, move.z);
    }

    const sway = Math.sin(performance.now() * 0.012 + m.id) * 0.07;
    m.mesh.children[0].position.y = 1.0 + sway;
  }
}

function respawnMonster(m, playerPos, spawnPoints) {
  const points = spawnPoints?.length ? spawnPoints : [m.spawnPoint];
  // Prefer a spawn far from the player
  let best = points[0];
  let bestD = -1;
  for (const p of points) {
    const d = p.distanceTo(playerPos);
    if (d > bestD && d > 10) {
      bestD = d;
      best = p;
    }
  }
  if (bestD < 0) {
    // Fallback: farthest anyway
    for (const p of points) {
      const d = p.distanceTo(playerPos);
      if (d > bestD) {
        bestD = d;
        best = p;
      }
    }
  }

  m.position.copy(best);
  m.position.y = 0;
  m.hp = m.maxHp;
  m.alive = true;
  m.mesh.visible = true;
  m.path = [];
  m.pathTimer = 0;
  m.stuckTimer = 0;
  m.hitFlash = 0;
  m.attackCooldown = 0.4;
  m.lastPos.copy(m.position);
  m.respawnTimer = 0;
}

function getHuntDirection(m, playerPos) {
  while (m.path.length > 0) {
    const wp = m.path[0];
    const wx = wp.x * CELL;
    const wz = wp.y * CELL;
    const dx = wx - m.position.x;
    const dz = wz - m.position.z;
    const d = Math.hypot(dx, dz);
    if (d < CELL * 0.35) {
      m.path.shift();
      continue;
    }
    return new THREE.Vector3(dx / d, 0, dz / d);
  }

  const dir = new THREE.Vector3(
    playerPos.x - m.position.x,
    0,
    playerPos.z - m.position.z
  );
  if (dir.lengthSq() < 0.0001) return new THREE.Vector3(1, 0, 0);
  return dir.normalize();
}

function worldToCell(pos) {
  return {
    x: Math.round(pos.x / CELL),
    y: Math.round(pos.z / CELL),
  };
}

function findPath(grid, start, goal) {
  if (!grid || !grid.length) return [];

  const h = grid.length;
  const w = grid[0].length;
  const sx = clamp(start.x, 0, w - 1);
  const sy = clamp(start.y, 0, h - 1);
  const gx = clamp(goal.x, 0, w - 1);
  const gy = clamp(goal.y, 0, h - 1);

  if (grid[sy][sx] === 1) {
    const n = nearestOpen(grid, sx, sy);
    if (!n) return [];
    return findPath(grid, n, goal);
  }
  if (grid[gy][gx] === 1) {
    const n = nearestOpen(grid, gx, gy);
    if (!n) return [];
    return findPath(grid, start, n);
  }
  if (sx === gx && sy === gy) return [];

  const key = (x, y) => y * w + x;
  const came = new Map();
  const q = [{ x: sx, y: sy }];
  came.set(key(sx, sy), null);
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  let found = false;
  let head = 0;
  while (head < q.length) {
    const cur = q[head++];
    if (cur.x === gx && cur.y === gy) {
      found = true;
      break;
    }
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (grid[ny][nx] === 1) continue;
      const k = key(nx, ny);
      if (came.has(k)) continue;
      came.set(k, cur);
      q.push({ x: nx, y: ny });
    }
  }

  if (!found) return [];

  const path = [];
  let cur = { x: gx, y: gy };
  while (cur) {
    path.push(cur);
    cur = came.get(key(cur.x, cur.y));
  }
  path.reverse();
  if (path.length && path[0].x === sx && path[0].y === sy) path.shift();
  return path;
}

function nearestOpen(grid, x, y) {
  const h = grid.length;
  const w = grid[0].length;
  let best = null;
  let bestD = Infinity;
  for (let yy = 0; yy < h; yy++) {
    for (let xx = 0; xx < w; xx++) {
      if (grid[yy][xx] !== 0) continue;
      const d = Math.abs(xx - x) + Math.abs(yy - y);
      if (d < bestD) {
        bestD = d;
        best = { x: xx, y: yy };
      }
    }
  }
  return best;
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

export function damageMonster(m, amount) {
  if (!m.alive) return false;
  m.hp -= amount;
  m.hitFlash = 0.15;
  if (m.hp <= 0) {
    m.alive = false;
    m.mesh.visible = false;
    m.respawnTimer = RESPAWN_DELAY;
    return true;
  }
  return false;
}

function resolveCircle(pos, radius, colliders) {
  for (const c of colliders) {
    const nearestX = Math.max(c.minX, Math.min(pos.x, c.maxX));
    const nearestZ = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
    let dx = pos.x - nearestX;
    let dz = pos.z - nearestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq >= radius * radius) continue;
    if (distSq === 0) {
      const left = pos.x - c.minX;
      const right = c.maxX - pos.x;
      const top = pos.z - c.minZ;
      const bottom = c.maxZ - pos.z;
      const min = Math.min(left, right, top, bottom);
      if (min === left) pos.x = c.minX - radius;
      else if (min === right) pos.x = c.maxX + radius;
      else if (min === top) pos.z = c.minZ - radius;
      else pos.z = c.maxZ + radius;
      continue;
    }
    const dist = Math.sqrt(distSq);
    const push = (radius - dist) / dist;
    pos.x += dx * push;
    pos.z += dz * push;
  }

  const margin = CELL * 0.5;
  pos.x = Math.max(margin, Math.min(pos.x, CELL * 30 - margin));
  pos.z = Math.max(margin, Math.min(pos.z, CELL * 30 - margin));
}
