import * as THREE from 'three';
import type { Board } from '../shared/board.ts';

const SPAN = 24;
const SIZE = 512;

/** Signed distance to a pointy-top hexagon with corner radius 1. */
function hexDistance(px: number, pz: number): number {
  const [kx, ky] = [-0.8660254, 0.5];
  let [a, b] = [Math.abs(pz), Math.abs(px)];
  const fold = 2 * Math.min(kx * a + ky * b, 0);
  a -= fold * kx;
  b -= fold * ky;
  a -= Math.min(Math.max(a, -0.5), 0.5);
  b -= 0.8660254;
  return Math.hypot(a, b) * Math.sign(b);
}

/** Distance from every point to the island, so the shader can draw shallows and surf. */
function shoreDistance(board: Pick<Board, 'tiles'>): THREE.DataTexture {
  const data = new Float32Array(SIZE * SIZE);
  for (let j = 0; j < SIZE; j++) {
    for (let i = 0; i < SIZE; i++) {
      const x = ((i + 0.5) / SIZE - 0.5) * SPAN;
      const z = ((j + 0.5) / SIZE - 0.5) * SPAN;
      let d = 99;
      for (const t of board.tiles) {
        const h = hexDistance(x - t.x, z - t.z);
        // A smooth minimum rounds the inner corners of the coast.
        const k = Math.max(0, 0.5 - Math.abs(d - h)) / 0.5;
        d = Math.min(d, h) - k * k * 0.5 * 0.25;
      }
      data[j * SIZE + i] = d;
    }
  }
  const half = new Uint16Array(data.length);
  data.forEach((v, i) => (half[i] = THREE.DataUtils.toHalfFloat(v)));
  const t = new THREE.DataTexture(half, SIZE, SIZE, THREE.RedFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export const SEA_LEVEL = -0.075;

export function sea(board: Pick<Board, 'tiles'>, time: { value: number }): THREE.Mesh {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0 });
  const shore = shoreDistance(board);
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      shore: { value: shore }, time,
      shallow: { value: new THREE.Color('#8ed6cf') }, mid: { value: new THREE.Color('#4db4c2') }, deep: { value: new THREE.Color('#3897b4') },
    });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 sea;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nsea = (modelMatrix * vec4(position, 1.0)).xz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 sea; uniform sampler2D shore; uniform float time;
        uniform vec3 shallow; uniform vec3 mid; uniform vec3 deep;
        float wave(vec2 p) {
          return sin(p.x * 2.1 + time * .5) * .5 + sin(p.y * 2.7 - time * .4 + p.x) * .3 + sin((p.x + p.y) * 5.3 + time * .8) * .2;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float d = texture2D(shore, clamp(sea / ${SPAN.toFixed(1)} + .5, .002, .998)).r;
        float w = wave(sea);
        vec3 water = mix(shallow, mid, smoothstep(.05, .82, d + w * .035));
        water = mix(water, deep, smoothstep(.8, 4.5, d));
        // One calm line of surf that breathes against the beach, and a fainter one behind it.
        float reach = .2 + .028 * sin(time * .7 + sea.x * 1.3 + sea.y * 1.7) + w * .012;
        float line = 1. - smoothstep(.0, .022, abs(d - reach));
        // Halfway between two islands the distance levels out. No surf there.
        vec2 px = vec2(.06, 0.) / ${SPAN.toFixed(1)};
        vec2 at = sea / ${SPAN.toFixed(1)} + .5;
        float steep = length(vec2(texture2D(shore, at + px.xy).r - texture2D(shore, at - px.xy).r, texture2D(shore, at + px.yx).r - texture2D(shore, at - px.yx).r)) / .12;
        float far = reach + .17 + .02 * sin(time * .55 + sea.y * 2.);
        float line2 = (1. - smoothstep(.0, .014, abs(d - far))) * .4 * smoothstep(-.2, .5, wave(sea * 1.7 + 4.));
        water = mix(water, vec3(1.), clamp(line * .75 + line2, 0., 1.) * smoothstep(.6, .9, steep));
        diffuseColor.rgb = water;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec2 slope = vec2(wave(sea * 1.6 + vec2(.05, 0.)) - wave(sea * 1.6), wave(sea * 1.6 + vec2(0., .05)) - wave(sea * 1.6));
        normal = normalize(normal + (viewMatrix * vec4(-slope.x * .16, 0., -slope.y * .16, 0.)).xyz);`);
  };
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(60, 64).rotateX(-Math.PI / 2), material);
  mesh.position.y = SEA_LEVEL;
  mesh.receiveShadow = true;
  return mesh;
}

