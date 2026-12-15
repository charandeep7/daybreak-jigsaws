import * as T from "./three.module.js";

// Generate each shared cut once in board coordinates. Reversing its control
// points gives the neighbor precisely the same curve, including the shoulder.
export function die(cols, rows, seed) {
  const w = 9 / cols,
    h = 6 / rows;
  let state = 1337 + cols * 233 + seed * 901;
  const rand = () =>
    (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const vary = (n) => (2 * rand() - 1) * n;
  const matrix = (m, n, f) =>
    Array.from({ length: m }, (_, y) =>
      Array.from({ length: n }, (_, x) => f(x, y)),
    );
  const knots = matrix(rows + 1, cols + 1, (x, y) => [
    x + (x > 0 && x < cols ? vary(0.032) : 0),
    y + (y > 0 && y < rows ? vary(0.035) : 0),
  ]);
  function cut([x, y], [u, v], flat) {
    const dx = u - x,
      dy = v - y;
    if (flat)
      return [
        [x, y],
        [u, v],
      ];
    const sign = rand() < 0.5 ? -1 : 1,
      mid = 0.5 + vary(0.064),
      neck = 0.062 + vary(0.011),
      r = 0.138 + vary(0.012);
    const rise = 0.221 + vary(0.027),
      jaw = 0.049 + vary(0.008),
      lean = vary(0.023),
      bow = vary(0.027);
    const pt = (s, t) => [
      x + dx * s - sign * dy * t,
      y + dy * s + sign * dx * t,
    ];
    // Four tangent-continuous cubic arcs form the rounded head and pinched waist.
    const L = mid - neck,
      R = mid + neck;
    return [
      [x, y],
      pt(0.16, vary(0.115)),
      pt(L + 0.083, bow - 0.072),
      pt(L, jaw + bow),
      pt(L - 0.088, jaw + bow + 0.092),
      pt(mid + lean - r * 1.22, rise + bow),
      pt(mid + lean, rise + bow),
      pt(mid + lean + r * 1.22, rise + bow),
      pt(R + 0.088, jaw + bow + 0.092),
      pt(R, jaw + bow),
      pt(R - 0.083, bow - 0.072),
      pt(0.84, vary(0.115)),
      [u, v],
    ];
  }
  const horiz = matrix(rows + 1, cols, (x, y) =>
    cut(knots[y][x], knots[y][x + 1], !y || y === rows),
  );
  const vert = matrix(rows, cols + 1, (x, y) =>
    cut(knots[y][x], knots[y + 1][x], !x || x === cols),
  );
  return (i) => {
    const x = i % cols,
      y = Math.floor(i / cols),
      shape = new T.Shape();
    const pt = ([a, b]) => [(a - x - 0.5) * w, (y + 0.5 - b) * h];
    shape.moveTo(...pt(knots[y][x]));
    for (const edge of [
      horiz[y][x],
      vert[y][x + 1],
      [...horiz[y + 1][x]].reverse(),
      [...vert[y][x]].reverse(),
    ]) {
      if (edge.length === 2) shape.lineTo(...pt(edge[1]));
      else
        for (let k = 1; k < edge.length; k += 3)
          shape.bezierCurveTo(
            ...pt(edge[k]),
            ...pt(edge[k + 1]),
            ...pt(edge[k + 2]),
          );
    }
    return shape;
  };
}

// A satin print with a thin varnish, plus the dark compressed core and
// alternating kraft layers exposed by the die. UVs stay registered to the photo.
export function materialSet() {
  const top = new T.MeshBasicMaterial();
  top.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      "#include <map_fragment>",
      `
 #include <map_fragment>
 float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 float lum=dot(diffuseColor.rgb,vec3(.22,.71,.07));
 diffuseColor.rgb=max(vec3(0.),mix(vec3(lum),diffuseColor.rgb,1.12)*1.055);
 diffuseColor.rgb+=.002+(grain-.5)*(.004+.023*lum);
 `,
    );
  };
  const edge = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
  edge.onBeforeCompile = (s) => {
    s.vertexShader =
      "varying vec3 vCut;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvCut=position;",
      );
    s.fragmentShader =
      "varying vec3 vCut;\n" +
      s.fragmentShader.replace(
        "#include <color_fragment>",
        `
 #include <color_fragment>
 float depth=vCut.z;
 float fibre=fract(52.982*fract(dot(floor(vCut.xy*620.),vec2(.06711056,.00583715))));
 float layers=.84+.15*sin(depth*460.+fibre*.7)+.08*fibre;
 vec3 kraft=mix(vec3(.095,.040,.018),vec3(.50,.295,.13),smoothstep(-.006,.032,depth));
 kraft=mix(kraft,vec3(.155,.071,.033),smoothstep(.047,.068,depth));
 vec3 paper=mix(vec3(.5,.34,.18),vec3(1.,.95,.79),smoothstep(.077,.089,depth));
 diffuseColor.rgb=mix(kraft*layers,paper,smoothstep(.071,.077,depth));
 `,
      );
  };
  return { top, edge };
}
