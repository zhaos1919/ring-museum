// 部件独立查看器：右侧详情面板中的小型 Three.js 场景。
// - 部件 GLB 按需加载 + 内存缓存（同一部件二次打开不重新下载）
// - 缓慢自动旋转，支持鼠标/触摸拖动查看
// - 只在面板可见时运行 rAF，隐藏即停
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const sceneCache = new Map(); // url → gltf.scene（已居中缩放）

export class PartViewer {
  constructor(container) {
    this.container = container;
    this._running = false;
    this._dragging = false;
    this._lastX = 0;
    this._lastY = 0;
    this._requestId = 0;

    const w = container.clientWidth || 320;
    const h = container.clientHeight || 260;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 50);
    this.camera.position.set(0, 0.3, 2.6);
    this.camera.lookAt(0, 0, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 2.0;
    container.appendChild(this.renderer.domElement);

    // 灯光（与主舞台一致的暖色基调，简化数量）
    this.scene.add(new THREE.HemisphereLight(0xfff8ee, 0x17a29b, 1.5));
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.1));
    const key = new THREE.DirectionalLight(0xfff4e0, 2.6);
    key.position.set(2, 3, 4);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xb0d4f1, 1.2);
    fill.position.set(-3, 1, 2);
    this.scene.add(fill);

    this.pivot = new THREE.Group();
    this.scene.add(this.pivot);

    this._animate = this._animate.bind(this);

    // 拖动查看
    const canvas = this.renderer.domElement;
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', (e) => {
      this._dragging = true;
      this._lastX = e.clientX; this._lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this._dragging) return;
      this.pivot.rotation.y += (e.clientX - this._lastX) * 0.01;
      this.pivot.rotation.x += (e.clientY - this._lastY) * 0.006;
      this.pivot.rotation.x = Math.max(-0.9, Math.min(0.9, this.pivot.rotation.x));
      this._lastX = e.clientX; this._lastY = e.clientY;
    });
    const endDrag = () => { this._dragging = false; };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
  }

  // 加载并展示部件（带缓存）
  async show(url) {
    const requestId = ++this._requestId;
    this._clearModel();
    this._resize();

    let template = sceneCache.get(url);
    if (!template) {
      const gltf = await new Promise((resolve, reject) => {
        loader.load(url, resolve, undefined, reject);
      });
      template = gltf.scene;
      // 居中 + 归一化缩放
      const box = new THREE.Box3().setFromObject(template);
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z) || 1;
      const scale = 1.6 / maxDim;
      template.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
      template.scale.setScalar(scale);
      sceneCache.set(url, template);
    }
    if (requestId !== this._requestId) return;
    const model = template.clone(true);

    this.pivot.rotation.set(0, 0, 0);
    this.pivot.add(model);
    this._model = model;
    this.start();
  }

  start() {
    if (this._running) return;
    this._running = true;
    this._rafId = requestAnimationFrame(this._animate);
  }

  stop() {
    this._running = false;
    if (this._rafId) cancelAnimationFrame(this._rafId);
  }

  hide() {
    this._requestId++;
    this.stop();
    this._clearModel();
  }

  _clearModel() {
    if (this._model) {
      this.pivot.remove(this._model); // 模型保留在缓存中，不 dispose
      this._model = null;
    }
  }

  _resize() {
    const w = this.container.clientWidth || 320;
    const h = this.container.clientHeight || 260;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  _animate() {
    if (!this._running) return;
    this._rafId = requestAnimationFrame(this._animate);
    if (!this._dragging) {
      this.pivot.rotation.y += 0.006; // 缓慢自动旋转
    }
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.stop();
    this._clearModel();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
