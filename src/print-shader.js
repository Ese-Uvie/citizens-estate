import * as THREE from 'three'

// ── Print pass ────────────────────────────────────────────
// The last step of every frame: the rendered estate printed onto copier
// paper. Four things, all slight, all fixed to the sheet rather than the
// scene so it reads as the print, not as weather:
//   - ink and paper: blacks lift to warm ink, whites settle to paper
//   - misregistration: the red and blue plates sit a hair off the black,
//     the same offset the photo textures carry
//   - toner grain: static, heavier in the mid-tones
//   - a faint unevenness across the sheet, like a scanner's light bar
// It works in display colour, after tone mapping. Deliberately no halftone,
// scanlines or animated noise.

export const PrintShader = {
  name: 'PrintShader',
  uniforms: {
    tDiffuse: { value: null },
    resolution: { value: new THREE.Vector2(1, 1) },
    ink: { value: new THREE.Color(0x1A1917) },
    paper: { value: new THREE.Color(0xF1ECE0) },
    offset: { value: 0.9 },        // misregistration, in device pixels
    grain: { value: 0.05 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 resolution;
    uniform vec3 ink;
    uniform vec3 paper;
    uniform float offset;
    uniform float grain;
    varying vec2 vUv;

    float hash(vec2 p) {
      p = fract(p * vec2(443.897, 441.423));
      p += dot(p, p.yx + 19.19);
      return fract((p.x + p.y) * p.x);
    }

    void main() {
      vec2 px = offset / resolution;
      vec3 c;
      c.r = texture2D(tDiffuse, vUv + vec2(px.x, px.y * 0.5)).r;
      c.g = texture2D(tDiffuse, vUv).g;
      c.b = texture2D(tDiffuse, vUv - vec2(px.x, px.y * 0.5)).b;

      // A copier's contrast: a gentle S-curve, so the paper/ink mapping below
      // doesn't leave everything mid-grey.
      c = clamp((c - 0.5) * 1.18 + 0.5, 0.0, 1.0);
      c = c * c * (3.0 - 2.0 * c) * 0.35 + c * 0.65;

      // Printed onto paper with ink: the tonal range sits between the two.
      c = mix(ink, paper, c);

      // Toner grain, clumped over two device pixels, strongest in the mid-tones.
      vec2 cell = floor(vUv * resolution / 2.0);
      float n = hash(cell) - 0.5;
      float lum = dot(c, vec3(0.299, 0.587, 0.114));
      c += n * grain * (0.35 + 1.3 * lum * (1.0 - lum));

      // The scanner bar: a soft band of light and shade across the sheet.
      c *= 0.975 + 0.035 * smoothstep(0.0, 1.0, sin(vUv.y * 2.4 + 0.6) * 0.5 + 0.5);

      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
}
