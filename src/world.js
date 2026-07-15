import * as THREE from "three";
import { generateMaze, farthestCell, pickDistant, pickScattered, mulberry32 } from "./maze.js";

export const CELL = 4;
export const WALL_H = 3.2;

const WALL_COLOR = 0xc9b96a;
const CARPET_COLOR = 0xb8a84a;
const CEILING_COLOR = 0xd8c97a;

export function buildWorld(scene) {
  const maze = generateMaze(31, 31);
  const rng = mulberry32(maze.seed ^ 0xabc123);
  const group = new THREE.Group();

  // Textured materials via canvas
  // Slight emissive so corridors read yellow even with few point lights
  const wallMat = new THREE.MeshStandardMaterial({
    color: WALL_COLOR,
    map: makeWallpaper(),
    roughness: 0.95,
    metalness: 0,
    emissive: 0x4a4020,
    emissiveIntensity: 0.35,
  });
  const floorMat = new THREE.MeshStandardMaterial({
    color: CARPET_COLOR,
    map: makeCarpet(),
    roughness: 1,
    metalness: 0,
    emissive: 0x3a3418,
    emissiveIntensity: 0.25,
  });
  const ceilMat = new THREE.MeshStandardMaterial({
    color: CEILING_COLOR,
    roughness: 0.9,
    metalness: 0,
    emissive: 0x6a5a28,
    emissiveIntensity: 0.4,
  });

  const wallGeom = new THREE.BoxGeometry(CELL, WALL_H, CELL);
  const floorGeom = new THREE.PlaneGeometry(CELL, CELL);
  const lightGeom = new THREE.BoxGeometry(1.4, 0.08, 0.55);

  const walls = [];
  const colliders = [];
  let realLights = 0;
  const MAX_LIGHTS = 14;

  for (let y = 0; y < maze.height; y++) {
    for (let x = 0; x < maze.width; x++) {
      const wx = x * CELL;
      const wz = y * CELL;

      if (maze.grid[y][x] === 1) {
        const wall = new THREE.Mesh(wallGeom, wallMat);
        wall.position.set(wx, WALL_H / 2, wz);
        group.add(wall);
        walls.push(wall);
        colliders.push({
          minX: wx - CELL / 2 + 0.15,
          maxX: wx + CELL / 2 - 0.15,
          minZ: wz - CELL / 2 + 0.15,
          maxZ: wz + CELL / 2 - 0.15,
        });
      } else {
        const floor = new THREE.Mesh(floorGeom, floorMat);
        floor.rotation.x = -Math.PI / 2;
        floor.position.set(wx, 0, wz);
        group.add(floor);

        const ceil = new THREE.Mesh(floorGeom, ceilMat);
        ceil.rotation.x = Math.PI / 2;
        ceil.position.set(wx, WALL_H, wz);
        group.add(ceil);

        // Visual fluorescent panels; few real PointLights (WebGL limit)
        if (rng() < 0.88) {
          const panel = new THREE.Mesh(
            lightGeom,
            new THREE.MeshBasicMaterial({ color: 0xfff6d0 })
          );
          panel.position.set(wx, WALL_H - 0.06, wz);
          group.add(panel);
        }
        if (realLights < MAX_LIGHTS && rng() < 0.12) {
          const light = new THREE.PointLight(0xfff0c0, 3.2, CELL * 7, 1);
          light.position.set(wx, WALL_H - 0.35, wz);
          group.add(light);
          realLights++;
        }
      }
    }
  }

  scene.add(group);

  const spawn = maze.openCells[Math.floor(rng() * Math.min(12, maze.openCells.length))] || {
    x: 1,
    y: 1,
  };
  const exitCell = farthestCell(maze.openCells, spawn);

  // Exit portal
  const exit = makeExit(exitCell.x * CELL, exitCell.y * CELL);
  group.add(exit.mesh);

  // Pickups — shotguns scattered across the whole map (not one room)
  const shotgunCells = pickScattered(maze.openCells, spawn, 3, rng, 7).filter(
    (c) => !(c.x === exitCell.x && c.y === exitCell.y)
  );
  // Top up to 7 if exit filtered one out
  if (shotgunCells.length < 7) {
    const extra = pickScattered(maze.openCells, spawn, 2, rng, 7);
    for (const c of extra) {
      if (shotgunCells.length >= 7) break;
      if (c.x === exitCell.x && c.y === exitCell.y) continue;
      if (shotgunCells.some((s) => s.x === c.x && s.y === c.y)) continue;
      shotgunCells.push(c);
    }
  }

  const ammoCells = pickScattered(maze.openCells, spawn, 2, rng, 14);
  const pickups = [];

  for (const c of shotgunCells) {
    pickups.push(makePickup("shotgun", c.x * CELL, c.y * CELL, group));
  }
  for (const c of ammoCells) {
    if (c.x === exitCell.x && c.y === exitCell.y) continue;
    if (shotgunCells.some((s) => s.x === c.x && s.y === c.y)) continue;
    pickups.push(makePickup("ammo", c.x * CELL, c.y * CELL, group));
  }

  // Exactly 12 hunt spawn points around the map
  const monsterSpawns = pickDistant(maze.openCells, spawn, 4, rng, 12);

  return {
    maze,
    colliders,
    spawn: cellToWorld(spawn),
    exit,
    pickups,
    monsterSpawns: monsterSpawns.map(cellToWorld),
    group,
  };
}

function cellToWorld(c) {
  return new THREE.Vector3(c.x * CELL, 0, c.y * CELL);
}

function makeExit(x, z) {
  const mesh = new THREE.Group();
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 2.8, 0.35),
    new THREE.MeshStandardMaterial({ color: 0x2f6b3a, emissive: 0x145224, emissiveIntensity: 0.6 })
  );
  frame.position.set(x, 1.4, z);
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 0.35),
    new THREE.MeshBasicMaterial({ color: 0x8dff9a, side: THREE.DoubleSide })
  );
  label.position.set(x, 2.55, z);
  mesh.add(frame, label);
  return {
    mesh,
    position: new THREE.Vector3(x, 0, z),
    radius: 1.6,
  };
}

function makePickup(type, x, z, parent) {
  const group = new THREE.Group();
  let mesh;
  if (type === "shotgun") {
    mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.22, 0.18),
      new THREE.MeshStandardMaterial({
        color: 0x3a3a3a,
        metalness: 0.6,
        roughness: 0.35,
        emissive: 0x222222,
      })
    );
    const stock = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 0.18, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x5c3a1e })
    );
    stock.position.set(-0.55, -0.02, 0);
    group.add(mesh, stock);
  } else {
    mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.35, 0.28),
      new THREE.MeshStandardMaterial({
        color: 0xd4a017,
        emissive: 0x6a4a00,
        emissiveIntensity: 0.45,
      })
    );
    group.add(mesh);
  }
  group.position.set(x, 0.55, z);
  parent.add(group);
  return {
    type,
    mesh: group,
    light: null,
    position: new THREE.Vector3(x, 0.55, z),
    taken: false,
    amount: type === "ammo" ? 8 : 0,
  };
}

function makeWallpaper() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#c9b96a";
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = "rgba(140, 120, 50, 0.35)";
  ctx.lineWidth = 2;
  for (let y = 0; y < 128; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y);
    ctx.stroke();
  }
  for (let i = 0; i < 80; i++) {
    ctx.fillStyle = `rgba(120,100,40,${0.03 + Math.random() * 0.06})`;
    ctx.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function makeCarpet() {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#b8a84a";
  ctx.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 400; i++) {
    ctx.fillStyle = `rgba(90,80,30,${Math.random() * 0.15})`;
    ctx.fillRect(Math.random() * 64, Math.random() * 64, 1, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}
