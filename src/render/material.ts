import * as THREE from 'three';

export const wind = { value: 0 };

/** The one material almost everything shares: matte, coloured per vertex, moved by the wind. */
export function matte(options: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, ...options });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.wind = wind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float sway;\nuniform float wind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 where = modelMatrix * vec4(position, 1.0);
        float gust = sin(wind * 1.3 + where.x * 1.4 + where.z * 0.9) + 0.45 * sin(wind * 2.9 + where.x * 4.0 - where.z * 3.0);
        transformed.x += gust * sway;
        transformed.z += gust * sway * 0.5;`);
  };
  return m;
}

export const MATTE = matte();
export const GLOW = new THREE.MeshStandardMaterial({ color: '#ffe2a0', emissive: '#ffbf47', emissiveIntensity: 1.1, roughness: 0.4 });
