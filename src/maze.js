/** Procedural Backrooms maze: 0 = open, 1 = wall */

export function generateMaze(width, height, seed = Date.now()) {
  const rng = mulberry32(seed);
  const w = width | 1;
  const h = height | 1;
  const grid = Array.from({ length: h }, () => Array(w).fill(1));

  // Recursive backtracker on odd cells
  const stack = [];
  const start = { x: 1, y: 1 };
  grid[start.y][start.x] = 0;
  stack.push(start);

  const dirs = [
    [0, -2],
    [0, 2],
    [-2, 0],
    [2, 0],
  ];

  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = dirs
      .map(([dx, dy]) => ({ x: cur.x + dx, y: cur.y + dy, dx, dy }))
      .filter((n) => n.x > 0 && n.y > 0 && n.x < w - 1 && n.y < h - 1 && grid[n.y][n.x] === 1);

    if (!options.length) {
      stack.pop();
      continue;
    }

    const next = options[Math.floor(rng() * options.length)];
    grid[cur.y + next.dy / 2][cur.x + next.dx / 2] = 0;
    grid[next.y][next.x] = 0;
    stack.push({ x: next.x, y: next.y });
  }

  // Carve rooms / loops for that endless Backrooms feel
  const openCount = Math.floor(w * h * 0.12);
  for (let i = 0; i < openCount; i++) {
    const x = 1 + Math.floor(rng() * (w - 2));
    const y = 1 + Math.floor(rng() * (h - 2));
    grid[y][x] = 0;
  }

  // Larger open chambers
  for (let i = 0; i < 8; i++) {
    const cx = 2 + Math.floor(rng() * (w - 4));
    const cy = 2 + Math.floor(rng() * (h - 4));
    const rw = 2 + Math.floor(rng() * 3);
    const rh = 2 + Math.floor(rng() * 3);
    for (let y = cy - rh; y <= cy + rh; y++) {
      for (let x = cx - rw; x <= cx + rw; x++) {
        if (x > 0 && y > 0 && x < w - 1 && y < h - 1) grid[y][x] = 0;
      }
    }
  }

  // Keep outer border solid
  for (let x = 0; x < w; x++) {
    grid[0][x] = 1;
    grid[h - 1][x] = 1;
  }
  for (let y = 0; y < h; y++) {
    grid[y][0] = 1;
    grid[y][w - 1] = 1;
  }

  const openCells = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (grid[y][x] === 0) openCells.push({ x, y });
    }
  }

  return { grid, width: w, height: h, openCells, seed };
}

export function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function farthestCell(openCells, from) {
  let best = openCells[0];
  let bestD = -1;
  for (const c of openCells) {
    const d = (c.x - from.x) ** 2 + (c.y - from.y) ** 2;
    if (d > bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

export function pickDistant(openCells, from, minDist, rng, count) {
  const candidates = openCells
    .map((c) => ({
      ...c,
      d: Math.hypot(c.x - from.x, c.y - from.y),
    }))
    .filter((c) => c.d >= minDist)
    .sort((a, b) => b.d - a.d);

  const pool = candidates.slice(0, Math.max(count * 8, 60));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const picked = [];
  const tryPick = (minSep) => {
    for (const c of pool) {
      if (picked.length >= count) break;
      if (picked.some((p) => p.x === c.x && p.y === c.y)) continue;
      if (picked.some((p) => Math.hypot(p.x - c.x, p.y - c.y) < minSep)) continue;
      picked.push(c);
    }
  };

  tryPick(3);
  if (picked.length < count) tryPick(1.5);
  if (picked.length < count) {
    for (const c of candidates) {
      if (picked.length >= count) break;
      if (picked.some((p) => p.x === c.x && p.y === c.y)) continue;
      picked.push(c);
    }
  }
  return picked;
}

/**
 * Spread `count` points evenly across the whole map (not clustered in one room).
 * Uses map sectors + max-min distance sampling.
 */
export function pickScattered(openCells, from, minDistFromSpawn, rng, count) {
  const candidates = openCells.filter(
    (c) => Math.hypot(c.x - from.x, c.y - from.y) >= minDistFromSpawn
  );
  if (!candidates.length) return [];

  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const c of candidates) {
    if (c.x < minX) minX = c.x;
    if (c.x > maxX) maxX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.y > maxY) maxY = c.y;
  }

  const cols = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  const cellW = (maxX - minX + 1) / cols;
  const cellH = (maxY - minY + 1) / rows;

  const picked = [];
  const used = new Set();

  // 1) One pick per map sector so guns cover the whole layout
  for (let r = 0; r < rows && picked.length < count; r++) {
    for (let col = 0; col < cols && picked.length < count; col++) {
      const x0 = minX + col * cellW;
      const y0 = minY + r * cellH;
      const sector = candidates.filter(
        (c) =>
          c.x >= x0 &&
          c.x < x0 + cellW &&
          c.y >= y0 &&
          c.y < y0 + cellH &&
          !used.has(`${c.x},${c.y}`)
      );
      if (!sector.length) continue;
      const choice = sector[Math.floor(rng() * sector.length)];
      used.add(`${choice.x},${choice.y}`);
      picked.push(choice);
    }
  }

  // 2) Fill remaining with farthest-from-already-picked (true scatter)
  while (picked.length < count) {
    let best = null;
    let bestScore = -1;
    for (const c of candidates) {
      const key = `${c.x},${c.y}`;
      if (used.has(key)) continue;
      let nearest = Infinity;
      for (const p of picked) {
        const d = Math.hypot(c.x - p.x, c.y - p.y);
        if (d < nearest) nearest = d;
      }
      // Prefer points far from other picks; tiny jitter for variety
      const score = nearest + rng() * 0.2;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    if (!best) break;
    used.add(`${best.x},${best.y}`);
    picked.push(best);
  }

  return picked;
}
