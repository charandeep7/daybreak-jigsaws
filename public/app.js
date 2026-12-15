import { Soundtrack } from "./music.js";
import {
  sharePhoto,
  openPhoto,
  photoSecret,
  newSecret,
  keys,
  exchange,
} from "./share.js";
import { sizes, grids, table, settle } from "./board.js";
import { connect, newCode, roomCode } from "./coop.js";
let online = null;
import { framePhoto, readPhotos, removePhoto } from "./photos.js";
import { TableAudio } from "./audio.js";
import { die, materialSet } from "./cuts.js";
import { RoundedBoxGeometry } from "./RoundedBoxGeometry.js";
import * as T from "./three.module.js";
import { makeRoom } from "./room.js";
const $ = (s) => document.querySelector(s),
  id = (s) => document.getElementById(s);
const icon = (name) => '<i data-i="' + name + '"></i>';
function icons() {
  document
    .querySelectorAll("i[data-i]")
    .forEach((i) =>
      i.style.setProperty("--icon", "url(icons/" + i.dataset.i + ".svg)"),
    );
  document
    .querySelectorAll("button[title]")
    .forEach((b) => (b.ariaLabel = b.title));
}
icons();
const titles = [
  "Alpine Stillness",
  "Highland Mist",
  "Soft Paws",
  "Kyoto at Dusk",
  "Morning Tide",
  "Golden Bloom",
  "Paris in Pink",
  "Valley Pines",
  "Lake of Dreams",
  "Fuji in Bloom",
  "Italian Riviera",
  "The Boathouse",
  "Rue du Soleil",
];
const photos = titles.map((_, i) => i + 1 + ".jpg");
const builtins = titles.length;
const ids = titles.map((_, i) => i);
function addPhoto(entry) {
  ids.push(entry.id);
  titles.push(entry.title);
  photos.push(URL.createObjectURL(entry.blob));
}
try {
  const savedPhotos = await readPhotos();
  savedPhotos.sort((a, b) => a.created - b.created).forEach(addPhoto);
} catch {
  /* Built-in puzzles can still run if persistent storage is disabled. */
}
const rooms = [
    "Alpine lodge",
    "Ocean deck",
    "Twilight",
    "Lake terrace",
    "Forest hideout",
    "Snow peaks",
  ],
  levels = ["Relaxed", "Classic", "Expert"];
let pic = 12,
  count = 48,
  level = 0,
  room = 0,
  playing = false,
  muted = false,
  musicEnabled = false,
  soundtrack,
  guide = true,
  elapsed = 0,
  audio,
  round = 0;
try {
  musicEnabled = localStorage.getItem("daybreak-music") === "on";
  const s = JSON.parse(localStorage.getItem("daybreak-3d"));
  if (s && sizes.includes(s.count)) {
    ({ count, level, room, muted } = s);
    pic = ids.includes(s.pic) ? ids.indexOf(s.pic) : 12;
  }
} catch {}
function prefs() {
  if (online) return;
  try {
    localStorage.setItem(
      "daybreak-3d",
      JSON.stringify({ pic: ids[pic], count, level, room, muted }),
    );
  } catch {}
}
const canvas = id("world");
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(34, 1, 0.15, 150);
let renderer;
try {
  renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false });
} catch (e) {
  $("#loading small").textContent = "Please enable WebGL 2 to play in 3D.";
  throw e;
}
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
let frame,
  dirty = true;
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
let arriving = 0,
  flight = 0;
function stopIntro() {
  arriving = 0;
}
const clamp = T.MathUtils.clamp;
function refresh() {
  dirty = true;
  request();
}
function request() {
  if (!frame) frame = requestAnimationFrame(render);
}
const roomScene = makeRoom(scene, refresh);
const root = new T.Group();
scene.add(root);
const parts = [],
  ray = new T.Raycaster(),
  plane = new T.Plane(new T.Vector3(0, 1, 0), -0.09);
let cols,
  rows,
  w,
  h,
  texture,
  board,
  slots = [],
  spanX = 6,
  spanZ = 4,
  lifted = null,
  selection = null,
  gesture = null,
  mode = "Seated";
const view = { pitch: 42, yaw: 0, zoom: 1, x: 0, z: 0 },
  goal = { ...view };
const portrait = () => innerWidth < innerHeight * 1.03;
function homePitch() {
  return room === 0 || room === 2 ? 39 : 33;
}
let viewLocked = false;
function lockCamera(locked) {
  viewLocked = locked;
  const button = id("viewLock");
  button.title = locked ? "Unlock camera" : "Lock camera";
  button.setAttribute("aria-pressed", String(locked));
  button.innerHTML = icon(locked ? "lock" : "lock-open");
  for (const name of ["camera", "plus", "minus", "fit"])
    id(name).disabled = locked;
  icons();
  if (locked) {
    stopIntro();
    Object.assign(goal, view);
    closePop();
  }
  request();
}
id("viewLock").onclick = () => {
  lockCamera(!viewLocked);
  toast(
    viewLocked
      ? "Camera locked · You can still move pieces"
      : "Camera unlocked",
  );
};
function resetView(name) {
  if (viewLocked) return;
  stopIntro();
  mode = name;
  Object.assign(goal, {
    pitch:
      name === "Room"
        ? 16
        : name === "Overhead"
          ? 89.96
          : name === "Table"
            ? 76
            : homePitch(),
    yaw: 0,
    zoom: 1,
    x: 0,
    z: 0,
  });
  request();
}
function updateCamera() {
  const { yaw, pitch, zoom, x, z } = view,
    az = (yaw * Math.PI) / 180,
    el = (pitch * Math.PI) / 180;
  const ca = Math.cos(az),
    sa = Math.sin(az),
    ce = Math.cos(el),
    se = Math.sin(el);
  const t = Math.tan((camera.fov * Math.PI) / 360);
  let distance = 0;
  const pad = playing
    ? innerWidth <= 840
      ? 114
      : 99
    : innerWidth <= 840
      ? 136
      : 109;
  const height = Math.max(0.48, 1 - (2 * pad) / innerHeight);
  const ax = playing ? spanX : portrait() ? 4.92 : count <= 12 ? 7.3 : 5.75,
    azm = playing ? spanZ : 3.23;
  for (const u of [-ax, ax])
    for (const v of [-azm, azm]) {
      const f = u * sa + v * ca;
      distance = Math.max(
        distance,
        ce * f +
          Math.max(
            Math.abs(u * ca - v * sa) /
              (camera.aspect * t * (playing ? 0.965 : 0.92)),
            Math.abs(f * se) / (t * height),
          ),
      );
    }
  const roomFactor = clamp((32 - pitch) / 16, 0, 1);
  distance = Math.max(distance, playing ? 0 : 14.25);
  distance =
    T.MathUtils.lerp(
      distance,
      Math.max(24, (playing ? spanX * 4.1 : 19.5) / camera.aspect),
      roomFactor,
    ) / zoom;
  const tz = z + (playing ? 0.3 : 0.38) * (1 - roomFactor) * ce;
  camera.position.set(
    x + sa * ce * distance,
    se * distance,
    tz + ca * ce * distance,
  );
  roomScene.frameView(pitch);
  camera.lookAt(x, 0, tz);
  camera.updateMatrixWorld();
}
function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.8));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  if (parts.length) {
    const old = isTall;
    layout();
    if (old !== isTall) {
      if (playing) scatter(false);
      else {
        makePuzzle();
        showcase();
      }
    }
  }
  refresh();
}
function render(now) {
  frame = null;
  let moving = false;
  if (arriving) {
    const t = clamp((now - arriving - 380) / 1850, 0, 1);
    const k = t * t * (3 - 2 * t);
    view.pitch = 16 + (homePitch() - 16) * k;
    view.yaw = -7 * (1 - k);
    moving = true;
    if (t === 1) stopIntro();
  } else
    for (const a of Object.keys(view)) {
      const delta = goal[a] - view[a];
      if (Math.abs(delta) > 0.001) {
        view[a] += delta * 0.16;
        moving = true;
      } else view[a] = goal[a];
    }
  updateCamera();
  for (const p of parts) {
    p.rim.material = selection === p.team ? highlight : brass;
    const overBoard =
      Math.abs(p.x) < 4.52 + w * 0.5 && Math.abs(p.z) < 3.02 + h * 0.5;
    const floor = overBoard ? 0.139 : 0.013;
    const angle =
      p.fixed || (selection === p.team && level !== 2) ? 0 : p.angle;
    if (Math.abs(Math.sin((angle - p.mesh.rotation.z) / 2)) > 0.00025) {
      p.mesh.rotation.z +=
        Math.atan2(
          Math.sin(angle - p.mesh.rotation.z),
          Math.cos(angle - p.mesh.rotation.z),
        ) * 0.28;
      moving = dirty = true;
    } else p.mesh.rotation.z = angle;
    let dest =
      lifted === p.team.id || online?.lock === p.team.id
        ? floor + 0.43
        : selection === p.team
          ? floor + 0.28
          : p.fixed
            ? 0.151
            : floor + 0.019;
    if (
      overBoard &&
      !p.fixed &&
      selection !== p.team &&
      parts.some(
        (q) => q.fixed && Math.abs(p.x - q.x) < w && Math.abs(p.z - q.z) < h,
      )
    )
      dest += 0.109;
    const to = [p.x, dest, p.z];
    const pos = p.mesh.position;
    if (p.auto) {
      const t = clamp((now - p.auto.start) / 560, 0, 1);
      const k = t * t * (3 - 2 * t);
      pos.lerpVectors(p.auto.from, temp.set(...to), k);
      pos.y += Math.sin(t * Math.PI) * 0.92;
      if (t < 1) moving = dirty = true;
      else p.auto = null;
    } else if (flight && p.launch) {
      const t = clamp((now - flight - ((p.i * 37) % 17) * 11) / 520, 0, 1);
      const k = t * t * (3 - 2 * t);
      pos.lerpVectors(p.launch, temp.set(...to), k);
      pos.y += Math.sin(t * Math.PI) * (0.38 + (p.i % 5) * 0.086);
      p.mesh.rotation.y = Math.sin(t * Math.PI) * Math.sin(p.i) * 0.25;
      if (t < 1) moving = dirty = true;
      else p.launch = null;
    } else if (
      Math.abs(pos.x - p.x) + Math.abs(pos.y - dest) + Math.abs(pos.z - p.z) >
      0.001
    ) {
      pos.lerp(temp.set(...to), p.team?.id === lifted ? 0.6 : 0.23);
      moving = dirty = true;
    } else pos.set(...to);
    p.shadow.position.set(
      pos.x + 0.038 + (pos.y - floor) * 0.36,
      floor,
      pos.z + 0.048 + (pos.y - floor) * 0.37,
    );
    p.shadow.rotation.z = p.mesh.rotation.z;
    p.shadow.material.opacity = Math.max(0.16, 0.65 - (pos.y - floor) * 0.85);
    p.shadow.renderOrder = 3;
    p.shadow.scale.setScalar(1 + Math.max(0, pos.y - floor) * 0.14);
  }
  if (flight && !parts.some((p) => p.launch)) flight = 0;
  if (dirty) {
    renderer.shadowMap.needsUpdate = true;
    dirty = false;
  }
  if (online?.cursor) {
    const v = online.cursor.clone().project(camera);
    id("partner").style.transform =
      "translate(" +
      ((v.x + 1) * innerWidth) / 2 +
      "px," +
      ((1 - v.y) * innerHeight) / 2 +
      "px)";
  }
  renderer.render(scene, camera);
  if (moving) request();
}
const temp = new T.Vector3();
let isTall, selectedIndex;
function layout() {
  isTall = online && playing ? online.tall : portrait();
  ({ slots, spanX, spanZ } = table(
    count,
    w,
    h,
    isTall,
    online && playing ? 1.6 : innerWidth / innerHeight,
  ));
  roomScene.layout(playing, isTall, spanZ);
}
let shape;
const shadowMaps = new Map();
function shade(path, key) {
  if (shadowMaps.has(key)) return shadowMaps.get(key);
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  g.filter = "blur(2.25px)";
  g.beginPath();
  for (const p of path.getPoints(10))
    g.lineTo(64 + (p.x * 70) / w, 64 - (p.y * 70) / h);
  g.fill();
  const map = new T.CanvasTexture(c);
  shadowMaps.set(key, map);
  return map;
}
const inset = new T.MeshBasicMaterial({ color: 0x987550 });
const paper = new T.MeshBasicMaterial({ color: 0xefe6d1 });
const ao = document.createElement("canvas");
ao.width = 840;
ao.height = 600;
const ctx = ao.getContext("2d");
ctx.filter = "blur(9px)";
ctx.fillRect(50, 50, 740, 500);
const boardShade = new T.MeshBasicMaterial({
  map: new T.CanvasTexture(ao),
  transparent: true,
  depthWrite: false,
  opacity: 0.64,
});
const boardColor = new T.MeshStandardMaterial({ color: 0xf5e7cf });
const { top: pieceTop, edge: sides } = materialSet();
const guideMat = new T.MeshBasicMaterial({
  transparent: true,
  opacity: 0.42,
  depthWrite: false,
});
const highlight = new T.LineBasicMaterial({ color: 0xffd661 });
const brass = new T.LineBasicMaterial({
  color: 0xfff1bc,
  opacity: 0.32,
  transparent: true,
});
const darkLine = new T.LineBasicMaterial({
  color: 0x231711,
  opacity: 0.24,
  transparent: true,
});
function makePuzzle() {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.userData.shadow) o.material.dispose();
  });
  root.clear();
  parts.length = 0;

  selection = lifted = null;
  [cols, rows] = grids[sizes.indexOf(count)];
  w = 9 / cols;
  h = 6 / rows;
  layout();
  shape = die(
    cols,
    rows,
    pic < builtins
      ? pic
      : parseInt((online?.game?.keyId || ids[pic]).slice(0, 7), 16) || 0,
  );
  for (const tex of shadowMaps.values()) tex.dispose();
  shadowMaps.clear();
  const bottom = new T.Mesh(
    new RoundedBoxGeometry(9.24, 0.12, 6.24, 3, 0.046),
    boardColor,
  );
  bottom.position.y = 0.061;
  bottom.castShadow = true;
  {
    const base = new T.Mesh(new T.BoxGeometry(9.034, 0.012, 6.034), inset);
    base.position.y = 0.123;
    root.add(base);
    const surface = new T.Mesh(new T.BoxGeometry(9, 0.01, 6), paper);
    surface.position.y = 0.129;
    root.add(surface);
    const shade = new T.Mesh(new T.PlaneGeometry(10.5, 7.5), boardShade);
    shade.rotation.x = -Math.PI / 2;
    shade.position.set(0.07, 0.01, 0.105);
    root.add(shade);
  }
  bottom.receiveShadow = true;
  root.add(bottom);
  bottom.visible = true;
  board = new T.Mesh(new T.PlaneGeometry(9, 6), guideMat);
  board.rotation.x = -Math.PI / 2;
  board.position.y = 0.135;
  root.add(board);
  board.visible = playing ? guide : level === 0;
  for (let i = 0; i < count; i++) {
    const tx = ((i % cols) + 0.5) * w - 4.5,
      tz = (Math.floor(i / cols) + 0.5) * h - 3;
    const path = shape(i);
    const geo = new T.ExtrudeGeometry(path, {
      depth: 0.078,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.007,
      bevelSegments: 2,
      curveSegments: 9,
    });
    const { position, uv } = geo.attributes;
    for (let j = 0; j < position.count; j++)
      uv.setXY(
        j,
        (position.getX(j) + tx) / 9 + 0.5,
        0.5 + (position.getY(j) - tz) / 6,
      );
    const mesh = new T.Mesh(geo, [pieceTop, sides]);
    mesh.castShadow = true;
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.set(0.986, 0.986, 1);
    mesh.userData.idx = i;
    const outline = new T.BufferGeometry().setFromPoints(path.getPoints(9));
    const rim = new T.LineLoop(outline, brass);
    rim.position.z = 0.091;
    mesh.add(rim);
    const trace = new T.LineLoop(outline, darkLine);
    trace.rotation.x = -Math.PI / 2;
    trace.position.set(tx, 0.137, tz);
    trace.visible = level !== 2;
    root.add(trace);
    const shadow = new T.Mesh(
      new T.PlaneGeometry((w * 128) / 70, (h * 128) / 70),
      new T.MeshBasicMaterial({
        map: shade(path, count + "-" + i),
        transparent: true,
        depthWrite: false,
      }),
    );
    shadow.userData.shadow = true;
    shadow.rotation.x = -Math.PI / 2;
    root.add(mesh, shadow);
    const team = { id: i };
    const edges = [0, 0, 0, 0];
    for (const pt of path.getPoints(7)) {
      const a = pt.x / w,
        b = -pt.y / h;
      edges[0] = Math.max(edges[0], a);
      edges[1] = Math.max(edges[1], b);
      edges[2] = Math.max(edges[2], -a);
      edges[3] = Math.max(edges[3], -b);
    }
    const p = {
      edges,
      tx,
      tz,
      i,
      x: tx,
      z: tz,
      rim,
      mesh,
      shadow,
      team,
      angle: 0,
      fixed: false,
    };
    mesh.position.set(tx, 0.018, tz);
    parts.push(p);
  }
  refresh();
}
function showcase() {
  const missing = [cols, cols * 2 - 1, count - cols, count - 2];
  if (level === 1)
    missing.splice(0, 4, 1, cols * 2 - 2, count - cols + 1, count - cols - 2);
  if (level === 2)
    missing.splice(
      0,
      4,
      cols + 1,
      2 * cols - 2,
      count - cols * 2 + 1,
      count - cols - 2,
    );
  const places = [
    [-5.66, -0.68, -0.21],
    [5.67, -0.84, 0.23],
    [-5.47, 2.1, 0.28],
    [5.47, 2.15, -0.27],
  ];
  if (count <= 12) {
    missing.splice(
      0,
      4,
      level === 0 ? cols : level === 1 ? 1 : 0,
      level === 0 ? count - 1 : level === 1 ? count - 2 : count - cols,
    );
    places.splice(0, 4, [-6.47, 1.32, -0.14], [6.47, 1.32, 0.14]);
  }
  missing.forEach((i, j) => {
    const p = parts[i];
    [p.x, p.z, p.angle] = places[j];
    if (level === 2) p.angle = ((1 + (j % 3)) * Math.PI) / 2;
    if (isTall) {
      p.x = (j % 2 ? 1 : -1) * 2.7;
      p.z = (j < missing.length / 2 ? -1 : 1) * (3 + h * 0.89);
    }
  });
  for (const p of parts) p.mesh.position.set(p.x, 0.018, p.z);
  refresh();
}
function scatter(split = true) {
  const pool = slots.slice();
  if (split && parts.some((p) => !p.fixed)) sound("deal");
  if (!reduced && split) {
    flight = performance.now();
    for (const p of parts) if (!p.fixed) p.launch = p.mesh.position.clone();
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const arranged = [];
  const teams = new Set();
  for (const p of parts) {
    if (p.fixed) continue;
    if (split) p.team = { id: p.i };
    if (teams.has(p.team)) continue;
    teams.add(p.team);
    // Disfavor positions with two outward tabs facing one another.
    let best = 0,
      cost = Infinity;
    for (let i = 0; i < pool.length; i++) {
      const slot = pool[i];
      let risk = 0;
      for (const q of arranged) {
        const dx = (q.x - slot.x) / w,
          dz = (q.z - slot.z) / h;
        if (Math.abs(dx) < 0.6 && Math.abs(dz) < 1.6)
          risk += Math.max(
            0,
            p.edges[dz > 0 ? 1 : 3] +
              q.edges[dz > 0 ? 3 : 1] -
              Math.abs(dz) +
              0.04,
          );
        if (Math.abs(dz) < 0.6 && Math.abs(dx) < 1.6)
          risk += Math.max(
            0,
            p.edges[dx > 0 ? 0 : 2] +
              q.edges[dx > 0 ? 2 : 0] -
              Math.abs(dx) +
              0.04,
          );
      }
      if (risk < cost) {
        best = i;
        cost = risk;
      }
      if (!risk) break;
    }
    const [slot] = pool.splice(best, 1);
    p.angle = parts.some((q) => q !== p && q.team === p.team)
      ? 0
      : level === 2
        ? (Math.floor(Math.random() * 4) * Math.PI) / 2
        : (Math.random() - 0.5) * 0.315;
    move(
      p,
      slot.x + (Math.random() - 0.5) * w * 0.05,
      slot.z + (Math.random() - 0.5) * h * 0.05,
    );
    arranged.push(p);
  }
  clearHint();
  refresh();
}
function move(p, x, z) {
  const group = parts.filter((q) => q.team === p.team);
  let dx = x - p.x,
    dz = z - p.z;
  for (const q of group) {
    dx = clamp(dx, -spanX + w * 0.46 - q.x, spanX - w * 0.46 - q.x);
    dz = clamp(dz, -spanZ + h * 0.46 - q.z, spanZ - h * 0.46 - q.z);
  }
  for (const q of group) {
    q.x += dx;
    q.z += dz;
  }
  request();
}
function clearHint() {
  selection = lifted = null;

  request();
}
function title() {
  $("h1").textContent = titles[pic];
  document.body.classList.toggle("running", playing);
  id("dots").replaceChildren();
  titles.forEach((t, i) => {
    if (titles.length > 15 && Math.abs(i - pic) > 6) return;
    const b = document.createElement("button");
    b.title = t;
    b.classList.toggle("active", pic === i);
    b.onclick = () => show(i);
    id("dots").append(b);
  });
  $("#size b").textContent = count + " pieces";
  $("#difficulty b").textContent = levels[level];
  $("#room b").textContent = rooms[room];
  id("start").innerHTML =
    (saved() ? "Resume solo" : "Play solo") + icon("arrow-right");
  id("sound").title = muted ? "Enable sound effects" : "Mute sound effects";
  id("music").title = musicEnabled ? "Mute music" : "Play music";
  id("music").setAttribute("aria-pressed", String(musicEnabled));
  id("sound").innerHTML = icon(muted ? "volume-x" : "volume-2");
  icons();
}
const cache = {},
  key = () =>
    "daybreak-v3-" + ids[pic] + "-" + count + (level ? "-" + level : "");
function saved() {
  try {
    return cache[key()] ?? JSON.parse(localStorage.getItem(key()));
  } catch {
    return cache[key()];
  }
}
async function show(index = pic) {
  const token = ++round;
  playing = false;
  if (viewLocked) lockCamera(false);
  pic = (index + titles.length) % titles.length;
  title();
  prefs();
  roomScene.palette(room);
  const image = new Image();
  image.src = photos[pic];
  await image.decode();
  if (token !== round) return;
  texture?.dispose();
  texture = new T.Texture(image);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  pieceTop.map = guideMat.map = texture;
  pieceTop.needsUpdate = guideMat.needsUpdate = true;
  makePuzzle();
  showcase();
  resetView("Seated");
  if (token === 1 && !reduced) {
    arriving = performance.now();
  }
  id("loading").style.opacity = 0;
}
resize();
addEventListener("resize", resize);
show();
function unlock() {
  if ((muted && !musicEnabled) || !window.AudioContext) return;
  audio ??= new TableAudio(new AudioContext());
  if (audio.ctx.state === "suspended") audio.ctx.resume();
  if (musicEnabled && !document.hidden) {
    soundtrack ??= new Soundtrack(audio.ctx);
    soundtrack.start();
  }
}
function sound(name, pan = 0, step = 0, delay = 0) {
  if (!muted) audio?.effect(name, pan, step, delay);
}
document.addEventListener("pointerdown", unlock, { capture: true });
document.addEventListener("keydown", unlock, { capture: true });
document.addEventListener(
  "click",
  (e) => {
    const b = e.target.closest("button");
    if (b && !["sound", "hint", "start", "shuffle"].includes(b.id))
      sound("press");
  },
  true,
);
let toastTimer;
function toast(message) {
  id("toast").textContent = message;
  id("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (id("toast").hidden = true), 3000);
}
function modal(html) {
  closePop();
  $("article").innerHTML = html;
  if (!$("dialog").open) $("dialog").showModal();
  $("dialog").scrollTop = 0;
}
id("close").onclick = () => $("dialog").close();
$("dialog").onclick = (e) => {
  if (e.target === $("dialog")) e.target.close();
};
id("help").onclick = () =>
  modal(
    '<div class="copy"><h2>How to play</h2><p>Drag pieces onto the board, or join matching edges anywhere on the table. Tap a piece and its destination in Relaxed or Classic. In Expert, tap to rotate a loose piece before fitting it.</p><p>Drag an empty area to orbit and tilt. Scroll or pinch to zoom. Right-drag or Shift-drag to pan. Fit resets the camera. Tap the padlock to freeze or unlock the view while moving pieces.</p><p>Hint places the selected piece or finds a missing one for you. Solo progress saves on this device. In co-op, share the room link with one friend. Both players can place pieces and use hints for 24 hours from room creation. Your photos stay local unless you explicitly share an encrypted crop for co-op. Remove them from My photos in the gallery.</p></div>',
  );
function gallery(nextRound = false) {
  const next = nextRound === true ? online : null;
  modal(
    '<div id="shelf"><h2>Puzzle gallery</h2><div class="galleryActions"><button id="addPhoto">' +
      icon("upload") +
      "Upload photo</button><span>Local until shared in co-op</span></div></div>",
  );
  if (next) {
    $("#shelf h2").textContent = "Next puzzle";
    $("#shelf .galleryActions span").textContent =
      "Choose for both players in this room";
    $("#shelf .galleryActions").insertAdjacentHTML(
      "afterend",
      `<div class="nextSettings">
    <label>Size<select id="nextSize">${sizes.map((n) => '<option value="' + n + '">' + n + " pieces</option>").join("")}</select></label>
    <label>Difficulty<select id="nextLevel">${levels.map((l, i) => '<option value="' + i + '">' + l + "</option>").join("")}</select></label>
    </div>`,
    );
    id("nextSize").value = next.choice?.count ?? count;
    id("nextLevel").value = next.choice?.level ?? level;
    const settings = () =>
      (next.choice = {
        count: Number(id("nextSize").value),
        level: Number(id("nextLevel").value),
      });
    id("nextSize").onchange = id("nextLevel").onchange = settings;
    settings();
  }
  id("addPhoto").onclick = () => id("file").click();
  function card(i) {
    const item = document.createElement("div");
    item.className = "galleryCard";
    const b = document.createElement("button");
    const image = new Image();
    image.src = photos[i];
    image.alt = "";
    image.loading = "lazy";
    const name = document.createElement("span");
    name.textContent = titles[i];
    b.append(image, name);
    b.classList.toggle("active", pic === i);
    b.onclick = () => {
      if (next) return confirmNext(i, next);
      $("dialog").close();
      show(i);
    };
    item.append(b);
    if (!next && i >= builtins) {
      const del = document.createElement("button");
      del.className = "deletePhoto";
      del.title = "Delete " + titles[i];
      del.innerHTML = icon("trash-2");
      del.onclick = () => confirmRemoval(i);
      item.append(del);
    }
    id("shelf").append(item);
  }
  if (titles.length > builtins + (next?.tempPhoto ? 1 : 0)) {
    id("shelf").insertAdjacentHTML("beforeend", "<h3>My photos</h3>");
    for (let i = titles.length - 1; i >= builtins; i--)
      if (ids[i] !== next?.code) card(i);
  }
  id("shelf").insertAdjacentHTML("beforeend", "<h3>Collection</h3>");
  for (let i = 0; i < builtins; i++) card(i);
  icons();
}
function confirmRemoval(i) {
  modal(
    '<div class="copy"><h2>Delete puzzle?</h2><p id="removeWhat"></p><p>This removes the photo and saved progress from this browser. Shared rooms expire separately after 24 hours.</p><button id="cancelRemove">Cancel</button><button id="remove" class="primary">Delete puzzle</button></div>',
  );
  id("removeWhat").textContent = titles[i];
  id("cancelRemove").onclick = gallery;
  id("remove").onclick = async () => {
    const uid = ids[i];
    try {
      await removePhoto(uid);
    } catch {
      id("removeWhat").textContent =
        "Could not remove the photo. Please try again.";
      return;
    }
    for (const size of sizes)
      for (const l of ["", "-1", "-2"]) {
        const k = "daybreak-v3-" + uid + "-" + size + l;
        delete cache[k];
        try {
          localStorage.removeItem(k);
        } catch {}
      }
    URL.revokeObjectURL(photos[i]);
    for (const arr of [ids, titles, photos]) arr.splice(i, 1);
    if (pic === i) await show(12);
    else {
      if (pic > i) pic--;
      prefs();
      title();
    }
    gallery();
  };
}
id("gallery").onclick = gallery;
id("upload").onclick = () => id("file").click();
id("file").onchange = async (e) => {
  const session = online,
    version = session?.game?.version;
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = "";
  try {
    await framePhoto(file, {
      modal,
      icons,
      active: () => online === session && session?.game?.version === version,
      created: (entry) => {
        addPhoto(entry);
        if (session) {
          if (session === online && session.game.version === version)
            confirmNext(photos.length - 1, session);
          return;
        }
        show(photos.length - 1);
      },
    });
  } catch {
    modal(
      '<div class="copy">Could not read this image. Choose a JPEG or PNG.</div>',
    );
  }
};
id("fullscreen").onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    toast("Fullscreen unavailable in this browser");
  }
};
id("music").onclick = () => {
  if (!window.AudioContext)
    return toast("Music is unavailable in this browser");
  musicEnabled = !musicEnabled;
  if (musicEnabled) unlock();
  else soundtrack?.stop();
  try {
    localStorage.setItem("daybreak-music", musicEnabled ? "on" : "off");
  } catch {}
  title();
  toast(musicEnabled ? "Music on" : "Music off");
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) soundtrack?.stop();
  else if (musicEnabled && audio) unlock();
});
id("sound").onclick = () => {
  muted = !muted;
  unlock();
  audio?.mute(muted);
  sound("fit");
  title();
  prefs();
};
id("prev").onclick = () => show(pic - 1);
id("next").onclick = () => show(pic + 1);
id("home").onclick = () => resetView("Seated");
const pop = id("pop");
let owner;
function closePop() {
  pop.hidden = true;
  owner = null;
}
function openPop(button) {
  if (owner === button) {
    closePop();
    return false;
  }
  owner = button;
  pop.replaceChildren();
  pop.hidden = false;
  id("toast").hidden = true;
  return true;
}
function centerPop() {
  const b = owner.getBoundingClientRect();
  pop.style.left =
    clamp(
      b.x + b.width / 2,
      pop.offsetWidth / 2 + 12,
      innerWidth - pop.offsetWidth / 2 - 12,
    ) + "px";
}
document.addEventListener("pointerdown", (e) => {
  if (owner && !owner.contains(e.target) && !pop.contains(e.target)) closePop();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closePop();
});
function options(key, items, get, change, desc) {
  const el = id(key);
  el.onclick = () => {
    if (!openPop(el)) return;
    items.forEach((name, i) => {
      const b = document.createElement("button");
      b.textContent = name;
      b.classList.toggle("active", get() === i);
      b.onclick = () => {
        closePop();
        change(i);
        title();
        prefs();
      };
      pop.append(b);
    });
    if (desc)
      pop.insertAdjacentHTML("beforeend", "<small>" + desc + "</small>");
    centerPop();
  };
}
options(
  "size",
  sizes.map((x) => x + " pieces"),
  () => sizes.indexOf(count),
  (i) => {
    count = sizes[i];
    makePuzzle();
    showcase();
    resetView("Seated");
  },
);
id("difficulty").onclick = () => {
  modal('<div id="levels"><h2>Difficulty</h2></div>');
  const text = [
    "Faint photo, outlines and a generous snap",
    "Outlines only, with a closer fit",
    "Blank board. Tap pieces to rotate.",
  ];
  levels.forEach((name, i) => {
    const button = document.createElement("button");
    button.innerHTML =
      icon("chart-no-axes-column-increasing") +
      "<div><b>" +
      name +
      "</b><small>" +
      text[i] +
      "</small></div>" +
      (i === level ? icon("check") : "");
    button.classList.toggle("active", i === level);
    button.onclick = () => {
      $("dialog").close();
      level = i;
      title();
      prefs();
      makePuzzle();
      showcase();
      resetView("Seated");
    };
    id("levels").append(button);
  });
  icons();
};
function chooseScene() {
  modal('<div id="scenes"><h2>Choose a scene</h2><div id="views"></div></div>');
  rooms.forEach((name, i) => {
    const b = document.createElement("button");
    b.innerHTML =
      '<img alt="" src="scenes/' +
      i +
      '.jpg"><span>' +
      name +
      "</span>" +
      (i === room ? icon("check") : "");
    b.setAttribute("aria-pressed", i === room);
    b.onclick = () => {
      room = i;
      roomScene.palette(i);
      if (!playing) resetView("Seated");
      title();
      prefs();
      $("dialog").close();
      if (playing) save();
    };
    id("views").append(b);
  });
  icons();
}
id("room").onclick = id("setting").onclick = chooseScene;
function cameraPanel() {
  pop.replaceChildren();
  for (const v of ["Overhead", "Seated", "Room"]) {
    const b = document.createElement("button");
    b.textContent = v + " view";
    b.classList.toggle("active", mode === v);
    b.onclick = () => {
      resetView(v);
      closePop();
    };
    pop.append(b);
  }
  for (const [key, name, min, max, step] of [
    ["pitch", "Elevation", 12, 90, 1],
    ["yaw", "Orbit", -90, 90, 1],
    ["zoom", "Zoom", 0.6, 3, 0.05],
  ]) {
    const label = document.createElement("label");
    label.innerHTML =
      name +
      '<input type="range" min="' +
      min +
      '" max="' +
      max +
      '" step="' +
      step +
      '" value="' +
      goal[key] +
      '">';
    label.lastChild.oninput = (e) => {
      stopIntro();
      goal[key] = +e.target.value;
      mode = "Custom";
      request();
    };
    pop.append(label);
  }
  centerPop();
}
id("camera").onclick = () => {
  if (openPop(id("camera"))) cameraPanel();
};
const done = () => parts.filter((p) => p.fixed).length;
function progress() {
  const d = done();
  id("score").textContent = d + " / " + count;
  $("meter").max = count;
  $("meter").value = d;
  id("time").textContent = [Math.floor(elapsed / 60), elapsed % 60]
    .map((i) => String(i).padStart(2, "0"))
    .join(":");
}
function save() {
  if (!playing || online) return;
  const state =
    done() === count
      ? null
      : {
          elapsed,
          isTall,
          parts: parts.map((p) => [p.x, p.z, p.team.id, p.fixed, p.angle]),
        };
  cache[key()] = state;
  try {
    if (state) localStorage.setItem(key(), JSON.stringify(state));
    else localStorage.removeItem(key());
  } catch {}
}
window.addEventListener("pagehide", save);
setInterval(() => {
  if (online && playing) {
    syncClock();
    progress();
    return;
  }
  if (playing && !document.hidden && !$("dialog").open && done() < count) {
    elapsed++;
    progress();
    if (elapsed % 15 === 0) save();
  }
}, 1000);
function start(fresh = false) {
  if (
    !texture ||
    texture.image.src !== new URL(photos[pic], location.href).href
  )
    return;
  playing = true;
  guide = level === 0;
  const s = fresh ? null : saved();
  elapsed = s?.elapsed || 0;
  title();
  makePuzzle();
  id("guide").classList.toggle("active", guide);
  if (s) {
    const teams = {};
    parts.forEach((p, i) => {
      const [x, z, id, fixed, angle = 0] = s.parts[i];
      Object.assign(p, { x, z, fixed, angle, team: (teams[id] ??= { id }) });
    });
    if (
      s.isTall !== isTall ||
      s.parts.some(([x, z]) => Math.abs(x) > spanX || Math.abs(z) > spanZ)
    )
      scatter(false);
  } else scatter();
  resetView("Table");
  progress();
  save();
  toast(
    level === 2
      ? "Tap to rotate · Drag to place"
      : "Drag a piece to place it · Drag the table to orbit",
  );
}
id("start").onclick = () => {
  if (!online) start();
};
id("back").onclick = () => {
  if (online) return leave();
  save();
  id("toast").hidden = true;
  show();
};
id("guide").onclick = () => {
  guide = !guide;
  board.visible = guide;
  id("guide").classList.toggle("active", guide);
  request();
};
id("preview").onclick = () =>
  modal('<img alt="Puzzle preview" src="' + photos[pic] + '">');
id("shuffle").onclick = () => {
  scatter();
  save();
};
id("reset").onclick = () => {
  modal(
    '<div class="copy"><h2>Start over?</h2><p>This clears your progress on this puzzle.</p><button id="confirm" class="primary">Restart puzzle</button></div>',
  );
  id("confirm").onclick = () => {
    $("dialog").close();
    start(true);
  };
};
id("fit").onclick = () => resetView("Table");
function zoom(by) {
  if (viewLocked) return;
  stopIntro();
  goal.zoom = clamp(goal.zoom * by, 0.6, 3);
  request();
}
id("minus").onclick = () => zoom(0.83);
id("plus").onclick = () => zoom(1.2);
function hint() {
  if (online && (!canPlay() || gesture)) return;
  const free = parts.filter((p) => !p.fixed && p.team.id !== online?.lock);
  if (!free.length) return;
  const chosen =
    free.find((p) => p.team === selection) ||
    free[Math.floor(Math.random() * free.length)];
  sound("hint", chosen.x / spanX);
  if (goal.zoom > 1.1 || goal.x || goal.z) resetView("Table");
  if (online) {
    grab(chosen);
    return commit(chosen, "hint");
  }
  for (const q of free)
    if (q.team === chosen.team) {
      q.launch = null;
      q.mesh.rotation.y = 0;
      if (!reduced)
        q.auto = { start: performance.now(), from: q.mesh.position.clone() };
      q.x = q.tx;
      q.z = q.tz;
    }
  drop(chosen, true);
}
id("hint").onclick = hint;
function drop(p, automatic = false) {
  if (online) return commit(p, "drop");
  const effect = settle(parts, p, level, cols, w, h, automatic);
  if (effect === "fit") {
    sound("fit", p.x / spanX, done() - 1, automatic && !reduced ? 0.495 : 0.05);
  } else sound(effect, p.x / spanX);
  clearHint();
  progress();
  save();
  refresh();
  celebrate();
}
function celebrate() {
  if (done() === count) {
    resetView("Seated");
    const token = round;
    setTimeout(() => {
      if (!playing || round !== token || done() !== count) return;
      if (online) id("nextRound").hidden = false;
      sound("complete");
      modal(
        '<div class="copy"><h2>Beautifully done!</h2><p>' +
          count +
          " pieces in " +
          id("time").textContent +
          (online
            ? "<br>Player 1 · " +
              online.game.scores[0] +
              " &nbsp; Player 2 · " +
              online.game.scores[1]
            : "") +
          '</p><button class="primary" id="again">Choose another puzzle</button><button id="look">Admire puzzle</button></div>',
      );
      id("again").onclick = () => {
        $("dialog").close();
        if (online) gallery(true);
        else show(pic + 1);
      };
      if (online) {
        id("again").textContent = "Next puzzle";
        id("look").insertAdjacentHTML(
          "afterend",
          '<button id="exitRoom">Leave room</button>',
        );
        id("exitRoom").onclick = () => leave();
      }
      id("look").onclick = () => $("dialog").close();
    }, 770);
  }
}
function floorAt(e) {
  ray.setFromCamera(
    {
      x: (e.clientX / innerWidth) * 2 - 1,
      y: 1 - (e.clientY / innerHeight) * 2,
    },
    camera,
  );
  return ray.ray.intersectPlane(plane, new T.Vector3());
}
const pointers = new Map();
function spread() {
  const [a, b] = pointers.values();
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}
canvas.oncontextmenu = (e) => e.preventDefault();
canvas.onwheel = (e) => {
  e.preventDefault();
  zoom(Math.exp(-e.deltaY * 0.0017));
};
canvas.onpointerdown = (e) => {
  stopIntro();
  if (flight) {
    for (const p of parts) {
      p.launch = null;
      p.mesh.rotation.y = 0;
    }
    flight = 0;
  }
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, e);
  if (pointers.size > 1) {
    cancelGrab();
    lifted = null;
    gesture = { pinch: spread(), zoom: goal.zoom };
    request();
    return;
  }
  const hit = floorAt(e);
  const pan = e.button !== 0 || e.shiftKey;
  const mesh =
    playing &&
    !pan &&
    ray.intersectObjects(
      parts.filter((p) => !p.fixed).map((p) => p.mesh),
      false,
    )[0]?.object;
  const p = mesh ? parts[mesh.userData.idx] : null;
  if (!hit && (pan || p)) return;
  if (p && online) {
    if (!canPlay()) return;
    if (online.lock === p.team.id) {
      toast("Your partner is moving that piece");
      return;
    }
    grab(p);
  }
  gesture = {
    id: e.pointerId,
    p,
    orbit: !pan && !p,
    x: e.clientX,
    y: e.clientY,
    hit,
    px: p?.x,
    pz: p?.z,
    origin: { ...view },
  };
  if (p) {
    if (p.team !== selection) clearHint();
    selectedIndex = p.i;
    selection = p.team;
    lifted = p.team.id;
    sound("lift", p.x / spanX);
    request();
  }
  canvas.style.cursor = "grabbing";
};
canvas.onpointermove = (e) => {
  if (!pointers.has(e.pointerId)) {
    if (playing) {
      const cursor = floorAt(e);
      if (online && cursor) stream("cursor", cursor);
      canvas.style.cursor = ray.intersectObjects(
        parts.filter((p) => !p.fixed).map((p) => p.mesh),
        false,
      ).length
        ? "grab"
        : "move";
    } else canvas.style.cursor = "grab";
    return;
  }
  pointers.set(e.pointerId, e);
  const g = gesture;
  if (!g) return;
  if (g.pinch) {
    if (!viewLocked && pointers.size === 2) {
      goal.zoom = clamp((g.zoom * spread()) / g.pinch, 0.6, 3);
      request();
    }
    return;
  }
  if (e.pointerId !== g.id) return;
  const dx = e.clientX - g.x,
    dy = e.clientY - g.y;
  if (Math.hypot(dx, dy) > 4) g.moved = true;
  if (!g.moved || (viewLocked && !g.p)) return;
  if (g.orbit) {
    goal.yaw = clamp(g.origin.yaw - dx * 0.22, -90, 90);
    goal.pitch = clamp(g.origin.pitch + dy * 0.2, 12, 89.96);
    mode = "Custom";
    request();
  } else {
    const q = floorAt(e);
    if (!q) return;
    if (g.p) {
      move(g.p, g.px + q.x - g.hit.x, g.pz + q.z - g.hit.z);
      if (online) stream("drag", g.p);
      sound("slide", g.p.x / spanX);
    } else {
      goal.x = clamp(view.x + g.hit.x - q.x, -spanX, spanX);
      goal.z = clamp(view.z + g.hit.z - q.z, -spanZ, spanZ);
      request();
    }
  }
};
canvas.onpointercancel = (e) => {
  cancelGrab();
  pointers.delete(e.pointerId);
  gesture = null;
  lifted = null;
  request();
};
canvas.onpointerup = (e) => {
  pointers.delete(e.pointerId);
  const g = gesture;
  gesture = null;
  lifted = null;
  canvas.style.cursor = "grab";
  request();
  if (
    !g ||
    (g.orbit && g.moved) ||
    g.pinch ||
    !playing ||
    e.button !== 0 ||
    e.shiftKey
  ) {
    if (online && g?.p) cancelGrab();
    return;
  }
  if (online && g.p && !g.moved) {
    if (level === 2 && !parts.some((q) => q !== g.p && q.team === g.p.team))
      commit(g.p, "rotate");
    else {
      online.link.send({ type: "cancel" });
      if (level === 2) clearHint();
    }
    return;
  }
  if (g.p) {
    if (g.moved) drop(g.p);
    else if (level === 2) {
      const p = g.p;
      if (parts.some((q) => q !== p && q.team === p.team)) {
        clearHint();
        return;
      }
      p.angle = (p.angle + Math.PI * 1.5) % (Math.PI * 2);
      sound("press");
      clearHint();
      if (
        p.angle < 0.01 &&
        Math.hypot(p.x - p.tx, p.z - p.tz) < 0.17 * Math.min(w, h)
      )
        drop(p);
      else save();
    }
    return;
  }
  if (!g.moved && selection) {
    const hit = floorAt(e),
      p =
        parts.find((q) => q.team === selection && q.i === selectedIndex) ||
        parts.find((q) => q.team === selection);
    if (p && hit) {
      if (online) {
        if (!canPlay() || online.lock === p.team.id) return;
        grab(p);
      }
      move(p, hit.x, hit.z);
      drop(p);
    }
  }
};

id("nextRound").onclick = () => gallery(true);
function confirmNext(i, o) {
  if (!o?.game.end || online !== o) return;
  const version = o.game.version ?? 0;
  const custom = i >= builtins;
  const options = { ...o.choice, tall: o.tall, version };
  modal(`<div class="copy lobby"><h2>Next puzzle</h2><img id="nextImage" alt=""><p id="nextTitle"></p>
 <small id="nextNotice">${custom ? "Your partner and anyone with the full invite can view and copy this crop until the next puzzle or room expiry. The name stays private." : "Both players will start a fresh board in this room."}</small>
 <button class="primary" id="playNext">${custom ? "Share photo & play" : "Play together"}</button><button id="changeNext">Choose another</button></div>`);
  id("nextImage").src = photos[i];
  id("nextTitle").textContent =
    titles[i] + " · " + options.count + " pieces · " + levels[options.level];
  id("changeNext").onclick = () => gallery(true);
  id("playNext").onclick = async () => {
    const notice = id("nextNotice"),
      button = id("playNext");
    if (!o.ready) {
      notice.textContent = "Reconnecting. Try again in a moment.";
      return;
    }
    if (!custom) {
      o.link.send({ type: "next", pic: i, ...options });
      return;
    }
    if (!o.secret) {
      notice.textContent = "Open the full invite link to share photos.";
      return;
    }
    button.disabled = true;
    button.textContent = "Sharing…";
    try {
      await sharePhoto(photos[i], options, undefined, o);
    } catch (e) {
      notice.textContent = e.message;
      button.disabled = false;
      button.textContent = "Try again";
    }
  };
}
async function createCollection() {
  const secret = newSecret();
  const options = { pic, count, level, tall: portrait() };
  if (crypto.subtle) options.keyId = (await keys(secret)).code;
  if (!online) enter(newCode(), options, { secret });
}
function joinCollection(value, code) {
  const secret = value.trim().match(/\.([a-f0-9]{64})$/)?.[1];
  enter(code, undefined, { secret });
}
function lobby(error = "") {
  const custom = pic >= builtins;
  modal(`<div class="copy lobby"><h2>Play together</h2>
 <p id="choice"></p>
 ${custom ? "<small>Share an encrypted copy of your cropped photo for 24 hours. Anyone with the full link can view and copy it. Your original file and puzzle name stay on this device.</small>" : ""}
 <button class="primary" id="create">${custom ? "Share photo & create room" : "Create room"}</button>
 <label for="code">Or join a friend’s room</label>
 <form id="join"><input id="code" placeholder="Room code or link" required autocomplete="off" autocapitalize="off" spellcheck="false"><button>Join</button></form>
 <small id="notice" role="status"></small></div>`);
  id("choice").textContent =
    titles[pic] + " · " + count + " pieces · " + levels[level];
  id("notice").textContent =
    error || "Two players · Rooms last 24 hours · Solo saves stay separate";
  id("create").onclick = () => (custom ? photoRoom() : createCollection());
  id("join").onsubmit = (e) => {
    e.preventDefault();
    const value = id("code").value;
    const secret = photoSecret(value);
    const code = roomCode(value);
    if (secret) photoRoom(secret);
    else if (code) joinCollection(value, code);
    else
      id("notice").textContent =
        "Enter a 10-character room code or the full invite link.";
  };
}
async function photoRoom(secret) {
  const controller = new AbortController();
  const { signal } = controller;
  modal(`<div class="copy lobby"><h2>${secret ? "Opening photo…" : "Sharing photo…"}</h2>
 <p>${secret ? "Decrypting the puzzle in this browser." : "Encrypting your cropped photo in this browser."}</p>
 <button id="stopPhoto">Cancel</button></div>`);
  const dialog = $("dialog");
  const cancel = () => {
    controller.abort();
    if (location.hash.startsWith("#photo="))
      history.replaceState(null, "", location.pathname + location.search);
  };
  dialog.addEventListener("close", cancel, { once: true });
  id("stopPhoto").onclick = () => dialog.close();
  try {
    if (!crypto.subtle)
      throw Error("Photo sharing requires HTTPS or localhost.");
    const photo = secret
      ? { secret, code: (await keys(secret)).code }
      : await sharePhoto(
          photos[pic],
          { count, level, tall: portrait() },
          signal,
        );
    if (!signal.aborted && dialog.open) enter(photo.code, undefined, photo);
  } catch (e) {
    if (signal.aborted) return;
    cancel();
    lobby(
      e.name === "Error"
        ? e.message
        : "Photo connection failed. Please try again.",
    );
  } finally {
    dialog.removeEventListener("close", cancel);
  }
}
id("coop").onclick = () => lobby();
function invite() {
  const { code, seat, players, game } = online;
  modal(`<div class="copy lobby"><h2>${players === 2 ? "Playing together" : "Invite a friend"}</h2>
 <p>You’re Player ${seat + 1} · ${players}/2 online</p>
 ${game.photo ? "<small>Private photo · Share the full link to let a friend decrypt the puzzle.</small>" : "<strong>" + code + "</strong>"}
 <input id="link" readonly aria-label="Invite link">
 <button id="copyLink" class="primary">Copy invite link</button>
 <small>Anyone who joins can see photos shared in later rounds. Keep the link and room code private. The room closes 24 hours after creation.</small>
 <button id="returnTable">${game.start ? "Back to puzzle" : "View table"}</button></div>`);
  id("link").value = location.href;
  id("copyLink").onclick = async () => {
    const field = id("link"),
      button = id("copyLink");
    try {
      await navigator.clipboard.writeText(field.value);
      button.textContent = "Link copied";
    } catch {
      field.select();
      button.textContent = "Select and copy the link";
    }
  };
  id("returnTable").onclick = () => $("dialog").close();
}
id("session").onclick = invite;
function removeSharedPhoto(o) {
  if (!o.tempPhoto) return;
  const i = ids.indexOf(o.code);
  if (i >= builtins) {
    URL.revokeObjectURL(photos[i]);
    for (const list of [ids, titles, photos]) list.splice(i, 1);
  }
  o.tempPhoto = false;
}
function leave(error) {
  const o = online;
  if (!o) return;
  o.link.close();
  removeSharedPhoto(o);
  id("nextRound").hidden = true;
  clearTimeout(o.unlock);
  clearTimeout(o.hide);
  online = null;
  gesture = null;
  pointers.clear();
  id("session").hidden = id("partner").hidden = id("toast").hidden = true;
  document.body.classList.remove("shared");
  $("dialog").close();
  history.replaceState(null, "", location.pathname + location.search);
  ({ pic, count, level } = o.solo);
  show();
  if (error) lobby(error);
}
function enter(code, config, photo) {
  const o = (online = {
    code,
    secret: photo?.secret,
    solo: { pic, count, level },
    lock: null,
    players: 0,
    last: 0,
  });
  modal(
    '<div class="copy lobby"><h2>Connecting…</h2><p>Opening the shared table</p><button id="abort">Cancel</button></div>',
  );
  id("abort").onclick = () => leave();
  let queue = Promise.resolve();
  o.link = connect(
    code,
    config,
    (msg) => {
      queue = queue
        .then(() => online === o && receive(o, msg))
        .catch((e) => {
          console.error(e);
          if (online === o) leave("Could not load the shared puzzle.");
        });
    },
    () => {
      o.ready = false;
      o.pending = false;
      gesture = null;
      clearHint();
      $("#session b").textContent = "Retrying…";
      id("session").classList.remove("connected");
    },
    leave,
  );
}
$("dialog").addEventListener("close", () => {
  if (online && !online.game && id("abort") && !$("dialog").open) leave();
});
function syncClock() {
  const { game, offset } = online;
  elapsed = game.start
    ? Math.max(
        0,
        Math.floor(((game.end || Date.now() + offset) - game.start) / 1000),
      )
    : 0;
}
function presence(o) {
  $("#session b").textContent = o.players + "/2";
  id("session").classList.toggle("connected", o.players === 2);
  if (o.players === 2 && $("dialog").open && id("link")) $("dialog").close();
  if (o.players === 1) hidePartner(o);
}
function keepInvite(o) {
  const hash =
    o.code.length === 32
      ? "#photo=" + o.secret
      : "#join=" + o.code + (o.secret ? "." + o.secret : "");
  history.replaceState(null, "", hash);
  if (id("link")) id("link").value = location.href;
}
async function receive(o, m) {
  if (m.type === "keyRequest" || m.type === "keyReply") {
    if (o.code.length !== 10) return;
    try {
      await exchange(o, m);
      if (online === o) keepInvite(o);
    } catch {
      toast("Use the full invite for photo puzzles");
    }
    return;
  }
  if (m.type === "busy") {
    toast("A new puzzle is already loading");
    return;
  }
  if (m.type === "welcome" || m.type === "round") {
    const initial = !o.game;
    const changed = initial || (o.game.version ?? 0) !== (m.game.version ?? 0);
    o.ticket = m.ticket;
    o.seat = m.seat;
    o.players = m.players;
    o.game = m.game;
    o.tall = m.game.tall;
    const offset = m.now - Date.now();
    if (changed) {
      o.ready = false;
      clearTimeout(o.unlock);
      clearTimeout(o.hide);
      hidePartner(o);
      gesture = null;
      pointers.clear();
      o.choice = null;
      id("nextRound").hidden = true;
      if (
        o.game.keyId &&
        o.secret &&
        (await keys(o.secret)).code !== o.game.keyId
      )
        o.secret = null;
      if (!o.game.keyId && !o.secret && o.seat === 0 && !o.game.photo)
        o.secret = newSecret();
      if (o.game.photo && !o.secret)
        return leave("This puzzle needs the original full invite link.");
      if (!initial)
        modal(
          '<div class="copy"><h2>Next puzzle</h2><p>Setting the table…</p></div>',
        );
      const photo = o.game.photo ? await openPhoto(o) : null;
      if (online !== o) return;
      removeSharedPhoto(o);
      ({ count, level } = o.game);
      if (photo) {
        addPhoto({ id: o.code, blob: photo.blob, title: "Shared photo" });
        o.tempPhoto = true;
      }
      await show(photo ? photos.length - 1 : o.game.pic);
      if (online !== o) return;
      playing = true;
      guide = level === 0;
      id("guide").classList.toggle("active", guide);
      title();
      makePuzzle();
      resetView("Table");
      document.body.classList.add("shared");
      id("session").hidden = false;
      keepInvite(o);
      $("dialog").close();
    }
    o.link.setVersion(o.game.version);
    if (!o.secret) await exchange(o);
    o.ready = true;
    o.pending = false;
    o.offset = offset;
    presence(o);
    clearTimeout(o.unlock);
    o.lock = null;
    applyBoard();
    if (m.lock !== null) remoteLock(o, m.lock);
    id("nextRound").hidden = true;
    if (changed && o.players === 1 && !o.game.end) invite();
    else
      toast(
        initial
          ? "Connected · You’re Player " + (o.seat + 1)
          : changed
            ? "New puzzle · " + titles[pic]
            : "Back online",
      );
    if (o.game.end) celebrate();
  } else if (m.type === "presence") {
    o.players = m.players;
    o.game.start = m.start;
    o.offset = m.now - Date.now();
    presence(o);
    if (m.players === 2 && !o.secret) await exchange(o);
    if (m.players === 1) remoteLock(o, null);
    toast(
      m.players === 2
        ? "Your partner joined"
        : "Partner disconnected · Your room is still open",
    );
  } else if (m.type === "cursor" || m.type === "drag" || m.type === "grab") {
    if (m.type !== "cursor") {
      remoteLock(o, m.team);
      if (m.type === "drag") move(parts[m.i], m.x, m.z);
    }
    if (m.type !== "grab") {
      o.cursor = new T.Vector3(m.x, 0.48, m.z);
      id("partner").hidden = false;
      request();
      clearTimeout(o.hide);
      o.hide = setTimeout(() => hidePartner(o), 2000);
    }
  } else if (m.type === "unlock") remoteLock(o, null);
  else if (m.type === "state") {
    o.game = m.game;
    o.offset = m.now - Date.now();
    if (m.seat === o.seat || m.rejected) {
      o.pending = false;
      clearHint();
    } else {
      clearTimeout(o.unlock);
      o.lock = null;
    }
    if (m.rejected) {
      gesture = null;
      toast("Piece unavailable · Board updated");
    }
    applyBoard(m.hint);
    if (m.effect) sound(m.effect);
    if (o.game.end) celebrate();
  }
}
function hidePartner(o) {
  o.cursor = null;
  id("partner").hidden = true;
}
function remoteLock(o, team) {
  clearTimeout(o.unlock);
  o.lock = team;
  if (team === null) applyBoard();
  else {
    if (selection?.id === team) {
      gesture = null;
      clearHint();
    }
    o.unlock = setTimeout(() => remoteLock(o, null), 20000);
  }
  request();
}
function applyBoard(animate = false) {
  const teams = new Map(parts.map((p) => [p.team.id, p.team]));
  for (const q of online.game.parts) {
    const p = parts[q.i];
    if (
      !q.fixed &&
      p.team.id === q.team &&
      (gesture?.p?.team === p.team || online.lock === q.team)
    )
      continue;
    if (animate && q.fixed && !p.fixed && !reduced)
      p.auto = { start: performance.now(), from: p.mesh.position.clone() };
    if (q.fixed || q.team !== p.team.id) {
      if (gesture?.p?.team === p.team) gesture = null;
      if (selection === p.team) clearHint();
    }
    Object.assign(p, {
      x: q.x,
      z: q.z,
      angle: q.angle,
      fixed: q.fixed,
      team: teams.get(q.team),
    });
  }
  syncClock();
  progress();
  refresh();
}
function canPlay() {
  if (!online.ready || !online.game.start) {
    toast(
      online.ready
        ? "Waiting for a friend · Tap 1/2 to invite"
        : "Reconnecting…",
    );
    return false;
  }
  return !online.pending && !online.game.end;
}
function grab(p) {
  online.link.send({ type: "grab", i: p.i, team: p.team.id });
}
function commit(p, type) {
  online.pending = true;
  online.link.send({ type, i: p.i, team: p.team.id, x: p.x, z: p.z });
  clearHint();
}
function cancelGrab() {
  if (!online) return;
  online.link.send({ type: "cancel" });
  gesture = null;
  clearHint();
  applyBoard();
}
function stream(type, p) {
  if (
    !online.ready ||
    online.players !== 2 ||
    online.game.end ||
    performance.now() - online.last < 85
  )
    return;
  online.last = performance.now();
  online.link.send({ type, i: p.i, team: p.team?.id, x: p.x, z: p.z });
}
if (location.hash.startsWith("#photo=")) {
  const secret = photoSecret(location.hash);
  if (secret) photoRoom(secret);
  else lobby("Ask your friend for the full photo invite link.");
} else if (location.hash.startsWith("#join=")) {
  const code = roomCode(location.hash);
  if (code) joinCollection(location.hash, code);
  else lobby("Invalid invite link");
}
