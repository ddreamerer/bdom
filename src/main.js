import * as THREE from "three";
import { buildWorld } from "./world.js";
import { createMonsters, updateMonsters, damageMonster } from "./monsters.js";
import { GameAudio } from "./audio.js";

const canvas = document.getElementById("game");
const overlay = document.getElementById("overlay");
const startBtn = document.getElementById("start-btn");
const titleEl = document.getElementById("title");
const subtitleEl = document.getElementById("subtitle");
const hud = document.getElementById("hud");
const hpBar = document.getElementById("hp-bar");
const hpText = document.getElementById("hp-text");
const ammoText = document.getElementById("ammo-text");
const weaponName = document.getElementById("weapon-name");
const objective = document.getElementById("objective");
const damageVignette = document.getElementById("damage-vignette");
const pickupToast = document.getElementById("pickup-toast");

const audio = new GameAudio();

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2a2414);
scene.fog = new THREE.FogExp2(0x2a2414, 0.028);

const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.08, 80);
camera.rotation.order = "YXZ";

let world = null;
let monsters = [];
let running = false;
let won = false;
let lost = false;
let pointerLocked = false;

// Manual FPS look — reliable left/right + up/down
let yaw = 0;
let pitch = 0;
const LOOK_SENS = 0.0022;

const player = {
  hp: 100,
  maxHp: 100,
  radius: 0.4,
  height: 1.65,
  speed: 5.2,
  sprint: 8.2,
  hasShotgun: false,
  ammo: 0,
  shootCooldown: 0,
  invuln: 0,
  bobPhase: 0,
};

const keys = new Set();
const muzzleFlash = makeMuzzleFlash();
camera.add(muzzleFlash);

const flashlight = new THREE.SpotLight(0xfff2c8, 2.4, 22, Math.PI / 5.5, 0.45, 1.2);
flashlight.position.set(0, 0, 0.1);
const flashlightTarget = new THREE.Object3D();
flashlightTarget.position.set(0, 0, -6);
camera.add(flashlight);
camera.add(flashlightTarget);
flashlight.target = flashlightTarget;
scene.add(camera);

const gunView = makeGunView();
camera.add(gunView.root);

let toastTimer = 0;
const clock = new THREE.Clock();

const amb = new THREE.AmbientLight(0x8a7a45, 0.85);
scene.add(amb);
const hemi = new THREE.HemisphereLight(0xfff2c8, 0x5a4820, 0.65);
scene.add(hemi);
const fill = new THREE.DirectionalLight(0xffe9a8, 0.45);
fill.position.set(8, 12, 4);
scene.add(fill);

function applyLook() {
  camera.rotation.order = "YXZ";
  camera.rotation.y = yaw;
  camera.rotation.x = pitch;
  camera.rotation.z = 0;
}

function resetGame() {
  if (world) {
    scene.remove(world.group);
    world.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
  }
  for (const m of monsters) {
    if (m.mesh.parent) m.mesh.parent.remove(m.mesh);
  }

  world = buildWorld(scene);
  monsters = createMonsters(world.monsterSpawns, world.group);

  player.hp = 100;
  player.hasShotgun = false;
  player.ammo = 0;
  player.shootCooldown = 0;
  player.invuln = 0;
  player.bobPhase = 0;
  won = false;
  lost = false;

  camera.position.set(world.spawn.x, player.height, world.spawn.z);
  const dx = world.exit.position.x - camera.position.x;
  const dz = world.exit.position.z - camera.position.z;
  yaw = Math.atan2(-dx, -dz);
  pitch = 0;
  applyLook();

  updateHud();
  gunView.root.visible = false;
  weaponName.textContent = "КУЛАКИ / УДАР";
  ammoText.textContent = "—";
  objective.textContent = `НАЙДИ ДРОБОВИК · СУЩНОСТИ: ${monsters.length}/12`;
}

function makeMuzzleFlash() {
  const light = new THREE.PointLight(0xffcc66, 0, 6);
  light.position.set(0.25, -0.15, -0.8);
  return light;
}

function makeGunView() {
  const root = new THREE.Group();
  root.position.set(0.28, -0.32, -0.55);

  const barrel = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.12, 0.85),
    new THREE.MeshStandardMaterial({ color: 0x2a2a2a, metalness: 0.7, roughness: 0.3 })
  );
  barrel.position.set(0, 0.05, -0.2);

  const stock = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.16, 0.35),
    new THREE.MeshStandardMaterial({ color: 0x5c3a1e, roughness: 0.9 })
  );
  stock.position.set(0, -0.02, 0.35);

  const pump = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.1, 0.25),
    new THREE.MeshStandardMaterial({ color: 0x1f1f1f })
  );
  pump.position.set(0, -0.02, -0.05);

  root.add(barrel, stock, pump);
  root.visible = false;
  return { root, pump, kick: 0 };
}

function updateHud() {
  const pct = Math.max(0, (player.hp / player.maxHp) * 100);
  hpBar.style.width = `${pct}%`;
  hpText.textContent = String(Math.max(0, Math.ceil(player.hp)));
  if (player.hasShotgun) {
    ammoText.textContent = String(player.ammo);
    weaponName.textContent = "ДРОБОВИК";
  }
}

function showToast(msg) {
  pickupToast.textContent = msg;
  pickupToast.style.opacity = "1";
  toastTimer = 2;
}

function lockPointer() {
  canvas.requestPointerLock?.() || document.body.requestPointerLock?.();
}

function unlockPointer() {
  if (document.pointerLockElement) document.exitPointerLock();
}

function tryStart() {
  audio.unlock();
  resetGame();
  overlay.classList.add("hidden");
  hud.classList.remove("hidden");
  running = true;
  clock.start();
  lockPointer();
}

startBtn.addEventListener("click", () => {
  if (!running || won || lost) tryStart();
  else {
    overlay.classList.add("hidden");
    hud.classList.remove("hidden");
    lockPointer();
  }
});

document.addEventListener("pointerlockchange", () => {
  pointerLocked = document.pointerLockElement === canvas || document.pointerLockElement === document.body;
  if (pointerLocked) {
    overlay.classList.add("hidden");
    hud.classList.remove("hidden");
  } else if (running && !won && !lost) {
    titleEl.textContent = "ПАУЗА";
    subtitleEl.textContent = "Кликни «Продолжить» и двигай мышью влево/вправо.";
    startBtn.textContent = "ПРОДОЛЖИТЬ";
    overlay.classList.remove("hidden");
  }
});

document.addEventListener("mousemove", (e) => {
  if (!pointerLocked || !running || won || lost) return;
  yaw -= e.movementX * LOOK_SENS;
  pitch -= e.movementY * LOOK_SENS;
  pitch = Math.max(-1.35, Math.min(1.35, pitch));
  applyLook();
});

addEventListener("keydown", (e) => {
  keys.add(e.code);
  if (e.code === "KeyE") tryInteract();
  if (e.code === "Escape" && running) {
    // let browser unlock; pause UI handled by pointerlockchange
  }
});
addEventListener("keyup", (e) => keys.delete(e.code));

addEventListener("mousedown", (e) => {
  if (e.button !== 0) return;
  if (!running || won || lost) return;
  if (!pointerLocked) {
    lockPointer();
    return;
  }
  shoot();
});

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

function tryInteract() {
  if (!running || !world) return;
  const distExit = camera.position.distanceTo(world.exit.position);
  if (distExit < world.exit.radius + 0.5) winGame();
}

function hurtPlayer(amount) {
  if (player.invuln > 0 || lost || won) return;
  player.hp -= amount;
  player.invuln = 0.55;
  audio.hurt();
  damageVignette.style.opacity = "1";
  setTimeout(() => {
    damageVignette.style.opacity = "0";
  }, 120);
  updateHud();
  if (player.hp <= 0) loseGame();
}

function winGame() {
  won = true;
  running = false;
  unlockPointer();
  audio.win();
  titleEl.textContent = "ТЫ СБЕЖАЛ";
  subtitleEl.textContent =
    "Дверь в реальность открылась. Жёлтые стены остались позади — но гул ламп ещё слышен.";
  startBtn.textContent = "СНОВА В BACKROOMS";
  overlay.classList.remove("hidden");
  hud.classList.add("hidden");
}

function loseGame() {
  lost = true;
  running = false;
  unlockPointer();
  audio.lose();
  titleEl.textContent = "ТЕБЯ НАШЛИ";
  subtitleEl.textContent = "Сущности добрались до тебя. В Backrooms не оставляют свидетелей.";
  startBtn.textContent = "ПОПРОБОВАТЬ СНОВА";
  overlay.classList.remove("hidden");
  hud.classList.add("hidden");
}

function shoot() {
  if (player.shootCooldown > 0 || won || lost) return;

  if (!player.hasShotgun) {
    player.shootCooldown = 0.45;
    audio.punch();
    meleeAttack();
    return;
  }

  if (player.ammo <= 0) {
    audio.tone(200, 0.05, "square", 0.05);
    return;
  }

  player.ammo--;
  player.shootCooldown = 0.75;
  audio.shotgun();
  updateHud();

  gunView.kick = 0.18;
  muzzleFlash.intensity = 4;
  setTimeout(() => {
    muzzleFlash.intensity = 0;
  }, 50);

  const origin = camera.getWorldPosition(new THREE.Vector3());
  const forward = new THREE.Vector3();
  camera.getWorldDirection(forward);

  for (let i = 0; i < 8; i++) {
    const dir = forward.clone();
    dir.x += (Math.random() - 0.5) * 0.18;
    dir.y += (Math.random() - 0.5) * 0.12;
    dir.z += (Math.random() - 0.5) * 0.18;
    dir.normalize();
    fireRay(origin, dir, 28, 14);
  }
}

function meleeAttack() {
  const origin = camera.getWorldPosition(new THREE.Vector3());
  const forward = new THREE.Vector3();
  camera.getWorldDirection(forward);
  fireRay(origin, forward, 2.2, 22);
}

function fireRay(origin, dir, range, damage) {
  let closest = null;
  let closestDist = range;

  for (const m of monsters) {
    if (!m.alive) continue;
    const hit = raySphere(origin, dir, m.position.clone().setY(1.1), m.radius + 0.35);
    if (hit !== null && hit < closestDist) {
      closestDist = hit;
      closest = m;
    }
  }

  const wallHit = rayWalls(origin, dir, closestDist);
  if (wallHit < closestDist) closest = null;

  if (closest) {
    const killed = damageMonster(closest, damage + Math.random() * 6);
    audio.hit();
    spawnHitSpark(origin.clone().addScaledVector(dir, closestDist));
    if (killed) showToast("СУЩНОСТЬ УНИЧТОЖЕНА");
  } else if (wallHit < range) {
    spawnHitSpark(origin.clone().addScaledVector(dir, wallHit));
  }
}

function raySphere(origin, dir, center, radius) {
  const oc = origin.clone().sub(center);
  const b = oc.dot(dir);
  const c = oc.dot(oc) - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : null;
}

function rayWalls(origin, dir, maxDist) {
  const step = 0.25;
  const p = origin.clone();
  for (let d = 0; d < maxDist; d += step) {
    p.addScaledVector(dir, step);
    if (p.y < 0.05 || p.y > 3.1) return d;
    for (const c of world.colliders) {
      if (p.x >= c.minX && p.x <= c.maxX && p.z >= c.minZ && p.z <= c.maxZ) {
        return d;
      }
    }
  }
  return maxDist;
}

function spawnHitSpark(pos) {
  const spark = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 4, 4),
    new THREE.MeshBasicMaterial({ color: 0xffee88 })
  );
  spark.position.copy(pos);
  scene.add(spark);
  setTimeout(() => {
    scene.remove(spark);
    spark.geometry.dispose();
    spark.material.dispose();
  }, 80);
}

function movePlayer(dt) {
  const sprinting = keys.has("ShiftLeft") || keys.has("ShiftRight");
  const speed = (sprinting ? player.sprint : player.speed) * dt;

  // Movement from yaw — independent of broken camera helpers
  const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));

  const wish = new THREE.Vector3();
  if (keys.has("KeyW")) wish.add(forward);
  if (keys.has("KeyS")) wish.sub(forward);
  if (keys.has("KeyD")) wish.add(right);
  if (keys.has("KeyA")) wish.sub(right);

  if (wish.lengthSq() > 0) {
    wish.normalize().multiplyScalar(speed);
    const next = camera.position.clone().add(wish);
    resolvePlayer(next);
    camera.position.x = next.x;
    camera.position.z = next.z;
    player.bobPhase += dt * (sprinting ? 14 : 10);
  }

  camera.position.y = player.height + Math.sin(player.bobPhase) * 0.035;

  if (player.hasShotgun) {
    gunView.root.visible = true;
    gunView.kick = Math.max(0, gunView.kick - dt * 0.7);
    gunView.root.position.set(
      0.28 + Math.sin(player.bobPhase) * 0.01,
      -0.32 - gunView.kick + Math.abs(Math.cos(player.bobPhase)) * 0.015,
      -0.55 + gunView.kick * 0.5
    );
  }
}

function resolvePlayer(pos) {
  const r = player.radius;
  for (const c of world.colliders) {
    const nearestX = Math.max(c.minX, Math.min(pos.x, c.maxX));
    const nearestZ = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
    let dx = pos.x - nearestX;
    let dz = pos.z - nearestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq >= r * r) continue;
    if (distSq === 0) {
      const left = pos.x - c.minX;
      const right = c.maxX - pos.x;
      const top = pos.z - c.minZ;
      const bottom = c.maxZ - pos.z;
      const min = Math.min(left, right, top, bottom);
      if (min === left) pos.x = c.minX - r;
      else if (min === right) pos.x = c.maxX + r;
      else if (min === top) pos.z = c.minZ - r;
      else pos.z = c.maxZ + r;
      continue;
    }
    const dist = Math.sqrt(distSq);
    const push = (r - dist) / dist;
    pos.x += dx * push;
    pos.z += dz * push;
  }
}

function updatePickups() {
  for (const p of world.pickups) {
    if (p.taken) continue;
    p.mesh.rotation.y += 0.03;
    p.mesh.position.y = 0.55 + Math.sin(performance.now() * 0.004 + p.position.x) * 0.08;

    const d = camera.position.distanceTo(p.position);
    if (d < 1.4) {
      p.taken = true;
      p.mesh.visible = false;
      if (p.light) p.light.visible = false;
      audio.pickup();

      if (p.type === "shotgun") {
        player.hasShotgun = true;
        player.ammo += 12;
        showToast("ДРОБОВИК ПОДОБРАН");
      } else {
        player.ammo += p.amount;
        showToast(`+${p.amount} ПАТРОНОВ`);
      }
      updateHud();
    }
  }

  if (camera.position.distanceTo(world.exit.position) < world.exit.radius) {
    winGame();
  }
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (toastTimer > 0) {
    toastTimer -= dt;
    if (toastTimer <= 0) pickupToast.style.opacity = "0";
  }

  applyLook();

  // Keep world alive even if pointer briefly unlocks (pause overlay up)
  if (running && !won && !lost && pointerLocked) {
    player.shootCooldown = Math.max(0, player.shootCooldown - dt);
    player.invuln = Math.max(0, player.invuln - dt);
    movePlayer(dt);
    updatePickups();
    updateMonsters(
      monsters,
      camera.position,
      world.colliders,
      world.maze.grid,
      world.monsterSpawns,
      dt,
      (dmg) => hurtPlayer(dmg),
      audio
    );

    const alive = monsters.filter((m) => m.alive).length;
    objective.textContent = player.hasShotgun
      ? `ВЫХОД ГДЕ-ТО ДАЛЬШЕ · СУЩНОСТИ: ${alive}/12`
      : `НАЙДИ ДРОБОВИК · СУЩНОСТИ: ${alive}/12`;
  }

  if (world) {
    world.group.traverse((o) => {
      if (o.isPointLight && o.color.getHex() === 0xfff0c0) {
        o.intensity = 2.8 + Math.sin(performance.now() * 0.012 + o.position.x) * 0.45;
      }
    });
  }

  renderer.render(scene, camera);
}

animate();
