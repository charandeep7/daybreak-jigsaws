import { RoundedBoxGeometry } from "./RoundedBoxGeometry.js";
import * as T from "./three.module.js";
const vec = (...v) => new T.Vector3(...v);
export function makeRoom(scene, refresh) {
  const loader = new T.TextureLoader();
  function load(path) {
    const t = loader.load(path, refresh);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  const wood = load("oak.jpg");
  const oak = new T.MeshStandardMaterial({
    map: wood,
    color: 0xf9dbc3,
    roughness: 0.65,
  });
  const dark = new T.MeshStandardMaterial({ map: wood, color: 0x69574c });
  const brass = new T.MeshStandardMaterial({
    color: 0xcd9852,
    metalness: 0.38,
    roughness: 0.29,
  });
  const ceramic = new T.MeshStandardMaterial({
    color: 0xffedd6,
    roughness: 0.27,
  });
  const basic = (color) => new T.MeshBasicMaterial({ color });
  function put(parent, geo, m, x, y, z) {
    const o = new T.Mesh(
      geo,
      m.isMaterial ? m : new T.MeshStandardMaterial({ color: m }),
    );
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    parent.add(o);
    return o;
  }
  const group = (parent, x = 0, y = 0, z = 0) => {
    const o = new T.Group();
    parent.add(o);
    o.position.set(x, y, z);
    return o;
  };
  const box = (p, m, w, h, d, ...xyz) =>
    put(p, new T.BoxGeometry(w, h, d), m, ...xyz);
  const cyl = (p, m, r, b, h, ...xyz) =>
    put(p, new T.CylinderGeometry(r, b, h, 48), m, ...xyz);
  const ball = (p, m, w, h, d, ...xyz) => {
    const b = put(p, new T.SphereGeometry(1, 24, 16), m, ...xyz);
    b.scale.set(w, h, d);
    return b;
  };
  const ring = (p, m, r, t, x, y, z) =>
    put(p, new T.TorusGeometry(r, t, 12, 64), m, x, y, z);
  function plane(p, m, w, d, x, y, z) {
    const o = put(p, new T.PlaneGeometry(w, d), m, x, y, z);
    o.rotation.x = -Math.PI / 2;
    o.castShadow = false;
    return o;
  }
  const sun = new T.DirectionalLight(0xffe3bc, 2.2);
  sun.position.set(-8, 13, -6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -13,
    right: 13,
    top: 13,
    bottom: -13,
    near: 0.1,
    far: 42,
  });
  sun.shadow.normalBias = 0.014;
  sun.shadow.bias = -0.00025;
  sun.shadow.radius = 4;
  const hemi = new T.HemisphereLight(0xfff9e6, 0xffc692, 1.64);
  scene.add(sun, hemi);
  const table = group(scene);
  const grain = load("walnut.jpg");
  grain.center.set(0.5, 0.5);
  grain.rotation = Math.PI / 2;
  grain.wrapS = grain.wrapT = T.RepeatWrapping;
  grain.repeat.set(1.35, 1.25);
  const walnut = new T.MeshStandardMaterial({ map: grain, roughness: 0.76 });
  walnut.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `
    #include <map_fragment>
    float pool=1.-smoothstep(.12,.78,distance(vMapUv,vec2(.67,.76)));
    diffuseColor.rgb=pow(diffuseColor.rgb,vec3(.73))*vec3(1.24,1.42,1.64)+vec3(.022,.011,.006);
    diffuseColor.rgb*=.77+pool*.55;
    `,
    );
  };
  box(table, walnut, 22, 0.5, 15, 0, -0.25, 0);
  box(table, dark, 21, 0.38, 14, 0, -0.65, 0);
  for (const i of [-1, 1])
    for (const j of [-1, 1])
      cyl(table, dark, 0.44, 0.29, 6, i * 9.7, -3.4, j * 6.6);
  // Soft directional pools of sunlight from the window.
  const lightCanvas = document.createElement("canvas");
  lightCanvas.width = 1024;
  lightCanvas.height = 768;
  const g = lightCanvas.getContext("2d");
  g.filter = "blur(17px)";
  g.fillStyle = "#1d0b01";
  g.translate(500, 350);
  g.rotate(-0.48);
  for (let i = -2; i <= 2; i++) g.fillRect(-790, i * 335 - 96, 1600, 44);
  g.fillRect(-182, -800, 54, 1600);
  g.fillRect(395, -800, 70, 1600);
  g.fillRect(-800, 254, 1600, 600);
  const bands = plane(
    table,
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(lightCanvas),
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    }),
    22,
    15,
    0,
    0.004,
    0,
  );
  const decor = group(scene);
  function book(parent, color, w, d, h, x, y, z, a) {
    const b = group(parent, x, y, z);
    b.rotation.y = a;
    box(b, 0xecd2a5, w - 0.07, h - 0.045, d - 0.09, 0, h / 2, 0);
    for (const v of [0.016, h - 0.016]) box(b, color, w, 0.033, d, 0, v, 0);
    box(b, color, 0.07, h, d, -w / 2 + 0.022, h / 2, 0);
    for (const v of [-1, 1])
      for (const k of [0, 0.06])
        box(
          b,
          brass,
          0.081,
          h + 0.005,
          0.023,
          -w / 2 + 0.02,
          h / 2,
          v * (d / 2 - 0.25 - k),
        );
    return b;
  }
  book(decor, 0x86351e, 2.25, 2.78, 0.25, -7.32, -0.001, -2.97, 0.09);
  book(decor, 0x214c3d, 2.2, 2.68, 0.29, -7.3, 0.25, -2.99, -0.12);
  const cup = group(decor, 6.96, 0, -2.98);
  cyl(cup, 0x79422a, 1.2, 1.17, 0.075, 0, 0.04, 0);
  ring(cup, brass, 1.14, 0.018, 0, 0.08, 0).rotation.x = Math.PI / 2;
  const profile = [
    [0, 0.09],
    [0.52, 0.09],
    [0.59, 0.1],
    [0.63, 0.16],
    [0.69, 0.26],
    [0.76, 0.49],
    [0.78, 0.9],
    [0.79, 1.32],
    [0.77, 1.36],
    [0.72, 1.36],
    [0.7, 1.3],
    [0.68, 0.6],
    [0, 0.5],
  ];
  put(
    cup,
    new T.LatheGeometry(
      profile.map((v) => new T.Vector2(...v)),
      64,
    ),
    ceramic,
    0,
    0,
    0,
  );
  ring(cup, ceramic, 0.42, 0.093, 0.82, 0.81, 0);
  ring(cup, brass, 0.755, 0.022, 0, 1.357, 0).rotation.x = Math.PI / 2;
  cyl(cup, 0x311307, 0.716, 0.688, 0.03, 0, 1.218, 0);
  ring(cup, 0x9c582d, 0.696, 0.019, 0, 1.235, 0).rotation.x = Math.PI / 2;
  cup.rotation.y = -0.32;
  const pot = group(decor, -7.32, 0.54, -3.13);
  function plant(p) {
    cyl(p, 0xa24528, 0.78, 0.51, 1.15, 0, 0.58, 0);
    cyl(p, 0xc36236, 0.83, 0.82, 0.19, 0, 1.11, 0);
    cyl(p, 0x3f271c, 0.75, 0.75, 0.02, 0, 1.215, 0);
    for (let i = 0; i < 34; i++) {
      const a = i * 2.4,
        s = Math.sin(a),
        c = Math.cos(a),
        l = 1.02 + (i % 8) * 0.17,
        h = 1.15 + (i % 7) * 0.32;
      const curve = new T.QuadraticBezierCurve3(
        vec(0, 1, 0),
        vec(0.36 * l * c, 1.28 + h, 0.36 * l * s),
        vec(l * c, 1 + h * 0.57, l * s),
      );
      put(p, new T.TubeGeometry(curve, 9, 0.018, 5), 0x405121, 0, 0, 0);
      const pos = [],
        indices = [];
      for (let j = 0; j <= 12; j++) {
        const v = j / 12,
          pt = curve.getPoint(0.29 + v * 0.71),
          w = Math.sin(Math.PI * v) ** 0.76 * (0.22 + 0.1 * (i % 3));
        for (const k of [-1, 0, 1])
          pos.push(
            pt.x + k * w * s,
            pt.y - Math.abs(k) * w * 0.43,
            pt.z - k * w * c,
          );
        const m = j * 3;
        if (j)
          for (const f of [m, m + 1])
            indices.push(f - 3, f, f - 2, f - 2, f, f + 1);
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      put(
        p,
        geo,
        new T.MeshStandardMaterial({
          color: [0x47682c, 0x728c33, 0x29522f, 0x334818][i % 4],
          side: T.DoubleSide,
        }),
        0,
        0,
        0,
      );
    }
  }
  plant(pot);
  const pencil = group(decor, 7.51, 0.082, 1.05);
  pencil.rotation.y = -0.55;
  pencil.rotation.z = Math.PI / 2;
  cyl(pencil, 0xd69132, 0.08, 0.08, 2.3, 0, 0, 0);
  cyl(pencil, brass, 0.082, 0.082, 0.23, 0, -1.16, 0);
  cyl(pencil, 0xf78a72, 0.08, 0.08, 0.16, 0, -1.34, 0);
  cyl(pencil, 0xe5bf83, 0.015, 0.08, 0.28, 0, 1.29, 0);
  cyl(pencil, 0x332217, 0.001, 0.026, 0.09, 0, 1.44, 0);
  const back = group(scene);
  box(back, dark, 72, 0.15, 48, 0, -6.28, 0);
  box(back, 0xa04e32, 29, 0.06, 20, 0, -6.17, 1);
  for (const i of [-1, 1])
    for (let k = 0; k < 4; k++) {
      box(
        back,
        k % 2 ? 0x423329 : 0xd4ab73,
        28 - k * 0.26,
        0.015,
        0.09,
        0,
        -6.13,
        i * (9 - k * 0.14) + 1,
      );
      box(
        back,
        k % 2 ? 0x423329 : 0xd4ab73,
        0.09,
        0.015,
        18 - k * 0.26,
        i * (14 - k * 0.13),
        -6.13,
        1,
      );
    }
  const rug = document.createElement("canvas");
  rug.width = 1400;
  rug.height = 1000;
  const r = rug.getContext("2d");
  r.fillStyle = "#ac5136";
  r.fillRect(0, 0, 1400, 1000);
  const ink = ["#e7bb82", "#3b4140", "#bb5937", "#efcf90", "#293c39"];
  for (let j = 0; j < 9; j++) {
    r.lineWidth = [8, 16, 6][j % 3];
    r.strokeStyle = ink[j % 5];
    r.strokeRect(j * 14, j * 14, 1400 - 28 * j, 1000 - 28 * j);
  }
  for (let x = 0; x < 14; x++)
    for (let y = 0; y < 10; y++) {
      r.save();
      r.translate(50 + x * 100, 50 + y * 100);
      r.rotate(Math.PI / 4);
      for (let j = 0; j < 5; j++) {
        const side = 67 - j * 14;
        r.fillStyle = ink[(j + ((x + y) % 2) * 2) % 5];
        r.fillRect(-side / 2, -side / 2, side, side);
      }
      r.restore();
    }
  const mat = new T.CanvasTexture(rug);
  mat.colorSpace = T.SRGBColorSpace;
  mat.anisotropy = 4;
  plane(back, new T.MeshStandardMaterial({ map: mat }), 29, 20, 0, -6.1, 1);
  const views = ["lodge.jpg", "5.jpg", "dusk.jpg"].map(load);
  const vista = new T.MeshBasicMaterial({ map: views[0] });
  put(back, new T.PlaneGeometry(68, 41), vista, 0, 4, -17).castShadow = false;
  for (let i = -6; i <= 6; i++)
    box(back, dark, 0.27, 23, 0.46, i * 5.6, 4, -12);
  box(back, oak, 70, 4, 0.5, 0, -4.5, -12);
  for (const y of [-2.45, 6.6, 13]) box(back, dark, 70, 0.26, 0.58, 0, y, -12);
  box(back, oak, 70, 0.19, 1.1, 0, -2.26, -11.8);
  for (const i of [-1, 1]) {
    box(back, oak, 12, 24, 46, i * 24, 4, 0);
    for (let k = 0; k < 22; k++)
      cyl(
        back,
        k % 2 ? 0xd4b48b : 0xe7c69e,
        0.35,
        0.38,
        22,
        i * (10 + 0.29 * k),
        4,
        -11.1 + (k % 2) * 0.25,
      );
  }
  const lamp = group(back, 8.8, -6.15, -8.1);
  cyl(lamp, brass, 1.12, 1.28, 0.25, 0, 0.15, 0);
  cyl(lamp, brass, 0.089, 0.089, 9.2, 0, 4.7, 0);
  cyl(lamp, basic(0xffde97), 1.13, 1.91, 2.49, 0, 9.15, 0);
  for (let i = 0; i < 2; i++)
    ring(
      lamp,
      brass,
      i ? 1.13 : 1.91,
      0.045,
      0,
      7.92 + 2.47 * i,
      0,
    ).rotation.x = Math.PI / 2;
  const bulb = new T.PointLight(0xffac52, 54, 17);
  bulb.position.set(8.7, 1.44, -7.9);
  back.add(bulb);
  const textile = document.createElement("canvas");
  textile.width = textile.height = 256;
  const weave = textile.getContext("2d");
  for (let y = 0; y < 256; y++)
    for (let x = 0; x < 256; x++) {
      const a = Math.floor(155 + Math.random() * 68 + 22 * ((y + x) % 2));
      weave.fillStyle = "rgb(" + a + "," + a + "," + a + ")";
      weave.fillRect(x, y, 1, 1);
    }
  const fabric = new T.CanvasTexture(textile);
  fabric.wrapS = fabric.wrapT = T.RepeatWrapping;
  fabric.repeat.set(1.5, 1.5);
  const seat = group(back, -3, -4.6, -9);
  function pad(color, w, h, d, x, y, z, angle) {
    const obj = put(
      seat,
      new RoundedBoxGeometry(w, h, d, 5, Math.min(0.69, d * 0.41)),
      new T.MeshStandardMaterial({
        color,
        map: fabric,
        bumpMap: fabric,
        bumpScale: 0.08,
      }),
      x,
      y,
      z,
    );
    obj.rotation.x = angle;
    return obj;
  }
  box(seat, dark, 12, 1, 4, 0, 0.72, 0);
  for (let k = -1; k < 2; k++) {
    pad(0xd69659, 3.87, 4.7, 1.48, k * 3.85, 3.33, -1.32, -0.25);
    pad(0xd6925c, 3.9, 1.26, 4.58, k * 3.87, 1.6, 0, 0);
  }
  for (let i of [-1, 1]) {
    pad(0xbb7040, 1.32, 3.4, 4.9, i * 6, 2.1, 0, -0.05);
    pad(
      i === 1 ? 0x365849 : 0xf3d4a5,
      3.08,
      3.12,
      1.3,
      i * 3.56,
      3.45,
      -0.05,
      -0.31,
    ).rotation.z = i * 0.33;
  }
  seat.position.x = -1.8;
  const green = group(back, -10.8, -6, -8.6);
  green.scale.setScalar(2.68);
  plant(green);
  // Wrap each outdoor view around the table. The decking, rail, posts
  // and lights are independent meshes, so parallax follows camera motion.
  const outdoors = group(scene);
  const horizons = [null, "5.jpg", null, "9.jpg", "river.jpg", "peak.jpg"];
  const panoramas = {};
  const horizon = basic(0xffffff);
  horizon.side = T.BackSide;
  const panorama = put(
    outdoors,
    new T.CylinderGeometry(60, 60, 100, 110, 1, true),
    horizon,
    0,
    -19,
    0,
  );
  panorama.scale.x = -1;
  panorama.castShadow = panorama.receiveShadow = false;
  const railing = group(outdoors);
  const paint = new T.MeshStandardMaterial();
  const ropeMat = new T.MeshStandardMaterial({ color: 0xd3b589 });
  const garland = group(scene);
  const cord = new T.MeshStandardMaterial({ color: 0x362d24 });
  const lights = basic(0xffeba1);
  const tube = (p, curve, m, r) =>
    put(p, new T.TubeGeometry(curve, 24, r, 7), m, 0, 0, 0);
  box(railing, oak, 62, 0.3, 32, 0, -6.25, 8.2);
  for (let i = -3; i <= 3; i++) {
    const x = i * 7 + 3.5;
    box(railing, paint, 0.4, 6, 0.4, x, -3.25, -11.5);
    box(railing, paint, 0.61, 0.13, 0.61, x, -0.24, -11.5);
    if (i < 3)
      tube(
        railing,
        new T.QuadraticBezierCurve3(
          vec(x, -0.5, -11.5),
          vec(x + 3.5, -2.35, -11.5),
          vec(x + 7, -0.5, -11.5),
        ),
        ropeMat,
        0.068,
      );
  }
  for (let k = -2; k < 2; k++) {
    const x = 8 * k + 1.6;
    const strand = new T.QuadraticBezierCurve3(
      vec(x, 4.85, -9.2),
      vec(x + 4, 1.85, -9.2),
      vec(x + 8, 4.85, -9.2),
    );
    tube(garland, strand, cord, 0.024);
    for (let j = 0; j < 6; j++) {
      const v = strand.getPoint(j / 6);
      cyl(garland, cord, 0.064, 0.07, 0.19, v.x, v.y - 0.07, v.z);
      ball(garland, lights, 0.119, 0.16, 0.119, v.x, v.y - 0.265, v.z);
    }
  }
  const extra = group(outdoors);
  for (const side of [-1, 1]) {
    const fern = group(extra, side * 10.8, -6, -9.5);
    fern.scale.setScalar(2.62);
    plant(fern);
  }

  function palette(index) {
    back.visible = index === 0 || index === 2;
    outdoors.visible = !back.visible;
    extra.visible = index === 4 || index === 1;
    garland.visible = index === 2 || index === 4;
    if (outdoors.visible) {
      if (!panoramas[index]) {
        const t = load(horizons[index]);
        t.wrapS = T.MirroredRepeatWrapping;
        t.repeat.x = 3;
        t.offset.x = -1;
        panoramas[index] = t;
      }
      horizon.map = panoramas[index];
      horizon.needsUpdate = true;
      panorama.userData.centerY = [0, -4, 0, -4, -6, -24][index];
      paint.color.set(
        index === 1 ? 0xfff5db : index === 5 ? 0x583a26 : 0x975b35,
      );
    } else vista.map = views[index];
    const night = index === 2;
    seat.children
      .slice(1, 7)
      .forEach((o) => o.material.color.set(night ? 0x466264 : 0xd69659));
    for (const i of [7, 9])
      seat.children[i].material.color.set(night ? 0x26494d : 0xbb7040);
    seat.children[8].material.color.set(night ? 0xd59143 : 0xf3d4a5);
    seat.children[10].material.color.set(night ? 0xce6a43 : 0x365849);
    ceramic.color.set(
      [0xffedd6, 0x8bbebc, 0xe7a56f, 0xfff8ed, 0x83a695, 0xc25335][index],
    );
    scene.background = new T.Color(
      [0xdec6ac, 0xaccbdc, 0x362337, 0xbad7e2, 0x729067, 0xdad2cc][index],
    );
    walnut.map = [1, 3, 5].includes(index) ? wood : grain;
    walnut.color.set(
      [0xfff1df, 0xfffdf9, 0xb98669, 0xe7bb86, 0xd8ad83, 0x98583d][index],
    );
    walnut.emissive.set(
      [0x000000, 0x977f69, 0x000000, 0x4a2a10, 0x180c01, 0x1c1009][index],
    );
    oak.color.set(
      [0xfbe3c7, 0xfff5de, 0xbe9690, 0xeac28e, 0x825533, 0x664329][index],
    );
    hemi.color.set(
      [0xfff9ef, 0xe5f8ff, 0xb0baff, 0xfff4de, 0xd3e7c4, 0xe1ecff][index],
    );
    sun.color.set(
      [0xffe4ba, 0xfff8ea, 0xfeac78, 0xffe4bd, 0xffdfaa, 0xffe4d0][index],
    );
    bulb.intensity = night ? 145 : 46;
    bands.material.opacity = night ? 0.09 : index === 4 ? 0.32 : 0.19;
    refresh();
  }
  function layout(playing, mobile, span) {
    table.position.z = playing ? 0 : 1.94;
    table.scale.x = playing ? 1.18 : 1;
    table.scale.z = playing ? Math.max(1, span / 6.6) : 1;
    decor.visible = true;
    decor.position.z = playing ? -3.12 - (table.scale.z - 1) * 7 : 0;
    decor.scale.setScalar(playing ? 0.8 : 1);
    cup.position.x = playing ? 14.25 : 6.96;
    pencil.visible = !playing;
    pot.position.x = playing ? -14.25 : -7.32;
    decor.children[0].position.x = playing ? -14.25 : -7.32;
    decor.children[1].position.x = playing ? -14.25 : -7.3;
    back.position.z = playing ? -Math.max(0, span - 6) : 0;
    railing.position.z = garland.position.z = back.position.z;
  }
  // Keep the distant horizon in the camera's field as it tilts down.
  function frameView(pitch) {
    if (outdoors.visible)
      panorama.position.y =
        panorama.userData.centerY - 16 * T.MathUtils.smoothstep(pitch, 18, 34);
  }
  return { layout, palette, frameView };
}
