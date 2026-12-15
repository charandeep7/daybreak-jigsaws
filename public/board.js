export const sizes = [6, 12, 24, 48, 54, 96];
export const grids = [
  [3, 2],
  [4, 3],
  [6, 4],
  [8, 6],
  [9, 6],
  [12, 8],
];
export function table(count, w, h, isTall, ratio) {
  const per = count / 2;
  const lines = isTall
    ? [1, 2, 2, 3, 3, 4][sizes.indexOf(count)]
    : (ratio > 1.88 ? [1, 2, 2, 4, 4, 5] : [1, 1, 2, 3, 3, 4])[
        sizes.indexOf(count)
      ];
  const wide = Math.ceil(per / lines);
  let slots = [];
  for (let k = 0; k < per; k++) {
    const row = Math.floor(k / wide),
      along = k % wide,
      limit = Math.min(wide, per - row * wide);
    for (const s of [-1, 1]) {
      const long = (along - (limit - 1) / 2) * 1.295,
        short = 0.87 + row * 1.295;
      slots.push(
        isTall
          ? { x: long * w, z: s * (3 + short * h) }
          : { x: s * (4.5 + short * w), z: long * h },
      );
    }
  }
  // Fill the two shorter rows first on laptop screens. Leave some room to
  // pick up a corner without brushing the neighboring tab.
  if (!isTall && ratio >= 1.37 && ratio <= 2.18 && count >= 24) {
    const [across, down, ends] = {
      24: [2, 5, 2],
      48: [3, 6, 6],
      54: [3, 7, 6],
      96: [4, 10, 8],
    }[count];
    slots = [];
    for (const side of [-1, 1]) {
      for (let j = 0; j < down; j++)
        for (let i = 0; i < across; i++)
          slots.push({
            x: side * (4.5 + w * (0.87 + 1.29 * i)),
            z: (j - (down - 1) / 2) * h * 1.29,
          });
      for (let j = 0; j < ends; j++)
        slots.push({
          x: (j - (ends - 1) / 2) * w * 1.295,
          z: side * (3 + h * 0.87),
        });
    }
  }
  const spanX = Math.max(...slots.map((o) => Math.abs(o.x))) + 0.75 * w;
  const spanZ = Math.max(...slots.map((o) => Math.abs(o.z))) + 0.75 * h;
  return { slots, spanX, spanZ };
}
function adjacent(a, b, cols) {
  return (
    Math.abs((a.i % cols) - (b.i % cols)) +
      Math.abs(Math.floor(a.i / cols) - Math.floor(b.i / cols)) ===
    1
  );
}
export function settle(
  parts,
  p,
  level,
  cols,
  w,
  h,
  automatic = false,
  blocked = null,
) {
  if (level === 2 && !automatic && p.angle > 0.01) {
    return "land";
  }
  const tolerance = [0.49, 0.32, 0.17][level] * Math.min(w, h);
  const near = (x, z) => Math.hypot(x, z) < tolerance;
  let team = p.team,
    dx = p.x - p.tx,
    dz = p.z - p.tz;
  let locked = near(dx, dz),
    linked = false;
  if (!locked) {
    const other = parts.find(
      (q) =>
        !q.fixed &&
        q.team !== team &&
        q.team !== blocked &&
        (level !== 2 || q.angle < 0.01) &&
        near(q.x - q.tx - dx, q.z - q.tz - dz) &&
        parts.some((a) => a.team === team && adjacent(a, q, cols)),
    );
    if (other) {
      dx = other.x - other.tx;
      dz = other.z - other.tz;
      locked = near(dx, dz);
      linked = true;
      for (const a of parts)
        if (a.team === team) {
          a.team = other.team;
          a.x = a.tx + dx;
          a.z = a.tz + dz;
        }
      team = other.team;
    }
  }
  if (linked || locked) {
    for (const q of parts) if (q.team === team) q.angle = 0;
  }
  if (locked) {
    for (const q of parts)
      if (q.team === team) {
        q.fixed = true;
        q.x = q.tx;
        q.z = q.tz;
      }
    return "fit";
  }
  return linked ? "join" : "land";
}
