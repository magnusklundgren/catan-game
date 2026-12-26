import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { wind } from './material.ts';

/** Renderer, light and camera. Whatever is in `content` is drawn. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  readonly controls: OrbitControls;
  readonly content = new THREE.Group();
  readonly time = { value: 0 };
  /** Returns true while pieces or dice are moving. */
  onTick: ((now: number, dt: number) => boolean) | null = null;
  /** While the game is paused it is drawn twice a second, to leave the graphics card to whatever you left for. */
  resting = false;
  private drawn = 0;
  private inset = { top: 0, right: 0, bottom: 0, left: 0 };
  /** Phones get fewer pixels, and smaller shadows that are redrawn only when needed. */
  private readonly high = !matchMedia('(pointer: coarse)').matches;
  private readonly sun = new THREE.DirectionalLight('#fff3de', 2.55);
  private glide: { from: THREE.Vector3; to: THREE.Vector3; aimFrom: THREE.Vector3; aimTo: THREE.Vector3; t: number } | null = null;
  private readonly haze = new THREE.Fog('#a9dbe2', 18, 48);
  /** Frames since something last moved. Set it to 0 to have the shadows redrawn. */
  still = 0;
  private readonly spot = new THREE.Vector3();
  private last = performance.now();
  private readonly host: HTMLElement;

  constructor(host: HTMLElement) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.high ? 2 : 1.5));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = this.high;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    host.append(this.renderer.domElement);

    const haze = new THREE.Color('#a9dbe2');
    this.scene.background = haze;
    this.scene.fog = this.haze;
    this.scene.add(new THREE.HemisphereLight('#f1f7ff', '#dccfb4', 2.1));
    this.sun.position.set(-5, 10, 3.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(this.high ? 4096 : 1536);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.012;
    this.sun.shadow.radius = 3;
    this.scene.add(this.sun, this.sun.target);
    const fill = new THREE.DirectionalLight('#d5e6ff', 0.7);
    fill.position.set(6, 4, -5);
    this.scene.add(fill, this.content);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.08, maxPolarAngle: 1.08, enablePan: false, zoomSpeed: 0.7, rotateSpeed: 0.6 });
    this.controls.addEventListener('start', () => (this.glide = null));

    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  destroy() {
    this.renderer.setAnimationLoop(null);
    this.controls.dispose();
    this.renderer.dispose();
    // Shared materials keep the renderer alive, so its graphics memory must be given back by hand.
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  /** Fits the light's shadows to what is on show. */
  setReach(radius: number) {
    const c = this.sun.shadow.camera;
    Object.assign(c, { left: -radius, right: radius, top: radius, bottom: -radius, near: 0.5, far: 30 });
    c.updateProjectionMatrix();
  }

  view(angle: number, polar: number, distance: number, aim = new THREE.Vector3(), glide = true) {
    const to = new THREE.Vector3().setFromSphericalCoords(distance, Math.max(polar, 0.001), angle).add(aim);
    if (glide) this.glide = { from: this.camera.position.clone(), to, aimFrom: this.controls.target.clone(), aimTo: aim.clone(), t: 0 };
    else {
      this.glide = null;
      this.camera.position.copy(to);
      this.controls.target.copy(aim);
      this.controls.update();
    }
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.shift();
  }

  /** Keeps the middle of the scene in the middle of the space the interface leaves free. */
  setInset(inset: { top: number; right: number; bottom: number; left: number }) {
    this.inset = inset;
    this.shift();
  }
  private shift() {
    const { clientWidth: w, clientHeight: h } = this.host;
    const { top, right, bottom, left } = this.inset;
    if (w && h) this.camera.setViewOffset(w, h, (right - left) / 2, (bottom - top) / 2, w, h);
  }
  /** How far away the camera must be for something this wide and tall to fit in the free space. */
  distanceFor(width: number, height: number): number {
    const { clientWidth: w, clientHeight: h } = this.host;
    const { top, right, bottom, left } = this.inset;
    const perUnit = h / (2 * Math.tan(((this.camera.fov / 2) * Math.PI) / 180));
    return Math.max((width * perUnit) / Math.max(120, w - left - right), (height * perUnit) / Math.max(120, h - top - bottom));
  }

  private frame() {
    const now = performance.now();
    if (this.resting && !this.glide && now - this.drawn < 500) return;
    this.drawn = now;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.time.value += dt;
    wind.value = this.time.value;
    if (this.glide) {
      this.glide.t = Math.min(1, this.glide.t + dt / 0.9);
      const e = THREE.MathUtils.smootherstep(this.glide.t, 0, 1);
      this.camera.position.lerpVectors(this.glide.from, this.glide.to, e);
      this.controls.target.lerpVectors(this.glide.aimFrom, this.glide.aimTo, e);
      if (this.glide.t === 1) this.glide = null;
    }
    this.controls.update();
    const moving = this.onTick?.(this.time.value, dt) ?? false;
    // Numbers and signs turn to stay readable from wherever you look.
    const facing = Math.atan2(this.camera.position.x - this.controls.target.x, this.camera.position.z - this.controls.target.z);
    // Seen from above they all face the same way instead.
    const lean = THREE.MathUtils.smoothstep(this.controls.getPolarAngle(), 0.2, 0.7);
    this.content.traverse((o) => {
      if (o.userData.upright) {
        o.getWorldPosition(this.spot);
        const own = Math.atan2(this.camera.position.x - this.spot.x, this.camera.position.z - this.spot.z);
        const turn = Math.atan2(Math.sin(own - facing), Math.cos(own - facing));
        o.rotation.y = facing + turn * lean * 0.4 - (o.parent && o.parent !== this.content ? o.parent.rotation.y : 0);
      }
      if (o.userData.tick) o.userData.tick(this.time.value);
      if (o.userData.float) {
        o.rotation.z = Math.sin(this.time.value * 0.9 + o.id) * 0.045;
        o.rotation.x = Math.sin(this.time.value * 0.7 + o.id * 2) * 0.03;
      }
    });
    // The horizon fades at the same place however far out the camera is.
    const away = this.camera.position.distanceTo(this.controls.target);
    this.haze.near = away * 1.15;
    this.haze.far = away * 1.15 + 34;
    // On phones, shadows are redrawn only while something moves, which halves the work.
    this.still = moving ? 0 : this.still + 1;
    if (this.still < 3) this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
  }

  /** Frees everything on show except the materials that are shared. */
  clear() {
    this.content.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });

    this.content.clear();
    this.still = 0;
  }
}
