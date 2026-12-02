// 3D 模型查看器：Three.js 渲染 GLB 文物模型，
// 统一控制器：手势、鼠标、键盘共用同一个旋转/缩放管线。
// 数据流：输入 → targetYaw/Pitch → LERP 插值 → pivot.rotation
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { gsap } from 'gsap';
import { GC, DEG } from '../input/gesture-config.js';

// 高亮材质：半透明发光覆盖层
const HIGHLIGHT_MAT = new THREE.MeshStandardMaterial({
  color: 0xd4a84b,
  emissive: 0x9a7a43,
  emissiveIntensity: 0.6,
  transparent: true,
  opacity: 0.35,
  depthWrite: false,
  side: THREE.DoubleSide,
});

// 命中代理材质：完全透明但可被 Raycaster 命中
const HIT_PROXY_MAT = new THREE.MeshBasicMaterial({
  transparent: true,
  opacity: 0,
  depthWrite: false,
  colorWrite: false,
});

// 纹饰热点辉光材质（无独立 highlight 几何时，临时给 hit 代理上色）
const PATTERN_GLOW_MAT = new THREE.MeshBasicMaterial({
  color: 0xd4a84b,
  transparent: true,
  opacity: 0.22,
  depthWrite: false,
  side: THREE.DoubleSide,
});

export class ModelViewer {
  constructor(container) {
    this.container = container;
    this.model = null;
    this.autoRotate = true;
    this.autoRotateSpeed = GC.autoRotateSpeed;
    // 统一旋转状态（所有输入源写入 target，动画循环 LERP 到 current）
    this.targetYaw = 0;
    this.targetPitch = 0;
    this.currentYaw = 0;
    this.currentPitch = 0;
    this.targetZoom = 1;
    this.currentZoom = 1;
    this.targetRoll = 0;
    this.currentRoll = 0;
    this._initialCameraY = 0.3;
    this._resetting = false;  // 回正动画进行中

    // 互动 GLB 状态
    this._jueRoot = null;
    this._hitTargets = [];       // Raycaster 可命中的节点列表
    this._generatedHotspotRoot = null;
    this._manifest = null;       // jue_manifest.json
    this._cameraPresets = null;  // camera_presets.json
    this._modelScale = 1;        // 模型缩放因子
    this._modelCenter = new THREE.Vector3(); // 模型原始中心
    this._raycaster = new THREE.Raycaster();
    this._activeHighlight = null; // 当前显示的高亮节点名
    this._focusedView = null;     // 当前聚焦的 view 名
    this._onPartFocus = null;     // 外部回调：聚焦部件时通知

    // ─── 局部探索状态（与旧 focusPart 独立，不移动相机）───
    this._exploreNodes = null;    // 当前探索高亮节点
    this._exploreHotspotId = null;
    this._exploreLocked = false;  // PART_DETAIL 时锁定旋转
    this._idleAutoRotate = true;  // 空闲自动旋转总开关

    this._initScene();
    this._initLights();
    this._initPourEffect();
    this._initLoader();
    this._animate = this._animate.bind(this);
    this._rafId = requestAnimationFrame(this._animate);
    this._onResize = this._onResize.bind(this);
    window.addEventListener('resize', this._onResize);
  }

  _initScene() {
    const w = this.container.clientWidth || 400;
    const h = this.container.clientHeight || 500;

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 100);
    this.camera.position.set(0, 0.5, 3.5);
    this.camera.lookAt(0, 0, 0);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      premultipliedAlpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, GC.maxDpr));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setClearAlpha(0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 2.2;
    this.renderer.shadowMap.enabled = false;
    this.container.appendChild(this.renderer.domElement);

    this.pivot = new THREE.Group();
    this.scene.add(this.pivot);
  }

  _initLights() {
    const hemi = new THREE.HemisphereLight(0xfff8ee, 0x17a29b, 1.6);
    this.scene.add(hemi);

    const ambient = new THREE.AmbientLight(0xffffff, 1.2);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 3.0);
    keyLight.position.set(2, 4, 5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    this.scene.add(keyLight);

    const frontFill = new THREE.DirectionalLight(0xffffff, 2.0);
    frontFill.position.set(0, 1, 6);
    this.scene.add(frontFill);

    const leftFill = new THREE.DirectionalLight(0xb0d4f1, 1.5);
    leftFill.position.set(-4, 2, 2);
    this.scene.add(leftFill);

    const rightFill = new THREE.DirectionalLight(0xfff0d0, 1.2);
    rightFill.position.set(4, 2, 2);
    this.scene.add(rightFill);

    const rimLight = new THREE.DirectionalLight(0xf5a623, 1.0);
    rimLight.position.set(0, 2, -5);
    this.scene.add(rimLight);

    const bottomLight = new THREE.PointLight(0x17a29b, 0.8, 10);
    bottomLight.position.set(0, -2, 2);
    this.scene.add(bottomLight);
  }

  _initLoader() {
    this.loader = new GLTFLoader();
  }

  _initPourEffect() {
    this._pourProgress = 0;
    this._pourLastTime = performance.now();
    this._pourLastGeometryAt = 0;
    this._pourLastShapeState = { progress: -1, yaw: 0, roll: 0 };
    this._dropSpawnCarry = 0;
    this._splashCooldown = 0;
    this._pourFloorY = -1.16;
    this._pourPhase = 'idle';
    this._pourPhaseAt = 0;
    this._introDropsPending = 0;
    this._endingDropsPending = 0;
    this._lastVisibleFlow = 0;
    this._pourGroup = new THREE.Group();
    this._pourGroup.visible = false;

    const streamMaterial = new THREE.MeshBasicMaterial({
      color: 0x95631f,
      transparent: false,
      opacity: 1,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const highlightMaterial = new THREE.MeshBasicMaterial({
      color: 0xc7963e,
      transparent: true,
      opacity: 0.82,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this._pourRibbonSegments = 20;
    this._pourStream = new THREE.Mesh(this._createRibbonGeometry(this._pourRibbonSegments), streamMaterial);
    this._pourStream.renderOrder = 8;
    this._pourStream.frustumCulled = false;
    this._pourGroup.add(this._pourStream);

    this._pourHighlight = new THREE.Mesh(this._createRibbonGeometry(this._pourRibbonSegments), highlightMaterial);
    this._pourHighlight.renderOrder = 9;
    this._pourHighlight.frustumCulled = false;
    this._pourGroup.add(this._pourHighlight);

    const dropGeometry = new THREE.SphereGeometry(0.034, 8, 6);
    const dropMaterial = new THREE.MeshBasicMaterial({
      color: 0x95631f,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });
    const dropHighlightMaterial = new THREE.MeshBasicMaterial({
      color: 0xd2a852,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    // 10 个卡通液滴对象池：椭圆主体 + 偏侧高光点。
    this._pourDrops = Array.from({ length: 10 }, () => {
      const drop = new THREE.Group();
      const body = new THREE.Mesh(dropGeometry, dropMaterial);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 5), dropHighlightMaterial);
      glint.position.set(-0.012, 0.016, 0.018);
      drop.add(body, glint);
      drop.visible = false;
      drop.userData.velocity = new THREE.Vector3();
      drop.userData.life = 0;
      this._pourGroup.add(drop);
      return drop;
    });

    // 两组卡通落点反馈：扩散圆环 + 5 条放射飞溅。
    const splashRayGeometry = new THREE.PlaneGeometry(0.09, 0.018);
    this._pourSplashes = Array.from({ length: 2 }, () => {
      const group = new THREE.Group();
      const material = new THREE.MeshBasicMaterial({
        color: 0xc18c36,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.045, 0.065, 24), material);
      ring.rotation.x = -Math.PI / 2;
      group.add(ring);
      for (let i = 0; i < 5; i++) {
        const ray = new THREE.Mesh(splashRayGeometry, material);
        const angle = (i / 5) * Math.PI * 2;
        ray.rotation.x = -Math.PI / 2;
        ray.rotation.z = angle;
        ray.position.set(Math.cos(angle) * 0.105, 0.008, Math.sin(angle) * 0.105);
        group.add(ray);
      }
      group.visible = false;
      group.userData.life = 0;
      group.userData.material = material;
      this._pourGroup.add(group);
      return group;
    });

    this.scene.add(this._pourGroup);
  }

  _createRibbonGeometry(segments) {
    const positions = new Float32Array((segments + 1) * 2 * 3);
    const indices = [];
    for (let i = 0; i < segments; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, c, d, b);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    return geometry;
  }

  // ─── 加载模型 ───
  async loadModel(url) {
    // 卸载旧模型
    if (this.model) {
      this.pivot.remove(this.model);
      this.model.traverse((child) => {
        if (child.isMesh) {
          child.geometry?.dispose();
          if (child.material) {
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            mats.forEach((m) => {
              Object.values(m).forEach((v) => { if (v && v.isTexture) v.dispose(); });
              m.dispose();
            });
          }
        }
      });
      this.model = null;
      this._jueRoot = null;
      this._hitTargets = [];
      this._generatedHotspotRoot = null;
      this._activeHighlight = null;
      this._focusedView = null;
    }

    // 并行加载模型 + 元数据
    const [gltf, manifest, presets] = await Promise.all([
      this._loadGLTF(url),
      fetch('/jue_manifest.json').then(r => r.ok ? r.json() : null).catch(() => null),
      fetch('/camera_presets.json').then(r => r.ok ? r.json() : null).catch(() => null),
    ]);

    this._manifest = manifest;
    this._cameraPresets = presets;

    this.model = gltf.scene;

    // 查找 JUE_ROOT
    this._jueRoot = this.model.getObjectByName('JUE_ROOT') || this.model;

    // 计算包围盒 → 居中 & 适配视口（排除辅助节点）
    const renderBox = new THREE.Box3();
    this._jueRoot.traverse((node) => {
      if (
        node.isMesh &&
        !node.name.startsWith('hit_') &&
        !node.name.startsWith('highlight_') &&
        !node.name.startsWith('hotspot_') &&
        !node.name.startsWith('view_')
      ) {
        renderBox.expandByObject(node);
      }
    });

    const center = renderBox.getCenter(new THREE.Vector3());
    const size = renderBox.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);
    const scale = 2.0 / maxDim;

    this._modelScale = scale;
    this._modelCenter.copy(center);

    // 将模型几何中心移到原点
    this.model.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
    this.model.scale.setScalar(scale);

    // 启用阴影 + 处理互动节点
    this._hitTargets = [];
    this._jueRoot.traverse((node) => {
      if (node.isMesh) {
        node.castShadow = true;
        node.receiveShadow = true;
      }

      const name = node.name || '';

      // 隐藏高亮节点
      if (name.startsWith('highlight_')) {
        node.visible = false;
        // 替换材质为项目高亮材质
        if (node.isMesh) {
          node.material = HIGHLIGHT_MAT;
        }
      }

      // 命中代理：可见但透明（供 Raycaster 命中）
      if (name.startsWith('hit_')) {
        node.visible = true;
        if (node.isMesh) {
          node.material = HIT_PROXY_MAT;
          this._hitTargets.push(node);
        }
      }

      // 隐藏热点和观察节点
      if (name.startsWith('hotspot_') || name.startsWith('view_')) {
        node.visible = false;
      }
    });

    // 也把渲染部件 mesh 加入 raycast 列表（用于 part_body 等无 hit proxy 的部件）
    this._partMeshes = [];
    this._jueRoot.traverse((node) => {
      if (node.isMesh && node.name.startsWith('part_')) {
        this._partMeshes.push(node);
      }
    });

    this.pivot.add(this.model);
    this.pivot.updateMatrixWorld(true);

    // 从当前交互模型本身计算真实流口，避免依赖拆件导出时不同的坐标轴/原点。
    const spoutMesh = this._jueRoot.getObjectByName('part_spout');
    if (spoutMesh) {
      // 辅助热点/拆件包围盒与最终合并模型存在坐标偏移，因此将经过默认镜头
      // 校准的出口锚点转换为 part_spout 的局部坐标。锚点此后会随流部件一起旋转。
      const worldTip = new THREE.Vector3(-0.74, 0.77, 0.12);
      const worldAhead = new THREE.Vector3(-1.10, 1.12, 0.12);
      this._spoutAnchorObject = spoutMesh;
      this._spoutTipLocal = spoutMesh.worldToLocal(worldTip.clone());
      this._spoutAheadLocal = spoutMesh.worldToLocal(worldAhead.clone());
    }

    // 根据模型宽高比调整相机位置
    const scaledHeight = size.y * scale;
    const cameraY = scaledHeight * 0.15;
    this.camera.position.set(0, cameraY, 3.5);
    this.camera.lookAt(0, 0, 0);

    console.log(`[观·藏] 互动模型加载: 尺寸=${size.x.toFixed(2)}×${size.y.toFixed(2)}×${size.z.toFixed(2)}, 缩放=${scale.toFixed(3)}, 命中代理=${this._hitTargets.length}, 部件=${this._partMeshes.length}`);

    // 重置旋转状态
    this.targetYaw = 0; this.currentYaw = 0;
    this.targetPitch = 0; this.currentPitch = 0;
    this.targetZoom = 1; this.currentZoom = 1;
    this._initialCameraY = cameraY;
    this._resetting = false;

    // 入场动画
    this.pivot.scale.setScalar(0.01);
    gsap.to(this.pivot.scale, {
      x: 1, y: 1, z: 1,
      duration: 0.8,
      ease: 'back.out(1.4)',
    });

    return gltf;
  }

  _loadGLTF(url) {
    return new Promise((resolve, reject) => {
      this.loader.load(url, resolve, undefined, reject);
    });
  }

  // ─── 统一旋转入口（手势/鼠标/键盘共用）───
  // deltaYaw: 左右旋转增量，deltaPitch: 上下俯仰增量
  rotateBy(deltaYaw, deltaPitch = 0) {
    if (this._resetting || this._exploreLocked) return; // 回正中/详情锁定时忽略输入
    // 单帧速度限制
    const maxD = GC.maxDeltaPerFrame;
    deltaYaw = Math.max(-maxD, Math.min(maxD, deltaYaw));
    deltaPitch = Math.max(-maxD, Math.min(maxD, deltaPitch));
    this.targetYaw += deltaYaw;
    this.targetPitch += deltaPitch;
    // Pitch 软限制
    const softMin = GC.pitchMinDeg * DEG;
    const softMax = GC.pitchMaxDeg * DEG;
    this.targetPitch = Math.max(softMin, Math.min(softMax, this.targetPitch));
  }

  // ─── 缩放（鼠标滚轮 / 触摸 / 双手开合）───
  zoomStep(delta) {
    if (this._exploreLocked) return;
    this.targetZoom = Math.max(GC.zoomMin, Math.min(GC.zoomMax, this.targetZoom + delta * GC.zoomStep));
  }

  zoomTo(factor) {
    this.targetZoom = Math.max(GC.zoomMin, Math.min(GC.zoomMax, factor));
  }

  // InteractiMuse 倒酒章节：仅控制模型滚转，不接管普通旋转输入。
  setPourTilt(progress = 0) {
    const p = Math.max(0, Math.min(1, progress));
    const previous = this._pourProgress;
    const threshold = 0.34;
    // 儿童模式限制最大倾斜约 42°，避免器物看起来翻倒。
    // 流位于模型负 X 方向，正向滚转才会让流口向下。
    this.targetRoll = p * 0.74;
    this._pourProgress = p;
    const now = performance.now();
    if (previous <= threshold && p > threshold) {
      this._pourPhase = 'intro';
      this._pourPhaseAt = now;
      this._introDropsPending = 3;
    } else if (previous > threshold && p <= threshold) {
      this._pourPhase = 'ending';
      this._pourPhaseAt = now;
      this._endingDropsPending = 3;
    }
    this.autoRotate = p <= 0 ? this._idleAutoRotate : false;
  }

  preparePourView() {
    this.autoRotate = false;
    this.targetYaw = 0;
    this.targetPitch = 0;
    this.targetRoll = 0;
    this._pourPhase = 'idle';
    this._introDropsPending = 0;
    this._endingDropsPending = 0;
    this._dropSpawnCarry = 0;
    this._pourDrops.forEach((drop) => { drop.visible = false; });
    this._pourSplashes.forEach((splash) => { splash.visible = false; });
    this._pourGroup.visible = false;
  }

  // 三足归位：依次高亮前足、左后足、右后足。每个部件使用独立材质副本，
  // 避免共享材质导致三只足同时发光。
  setTripodHighlightCount(count = 0) {
    if (!this._jueRoot) return;
    const names = ['part_leg_front', 'part_leg_left', 'part_leg_right'];
    names.forEach((name, index) => {
      const part = this._jueRoot.getObjectByName(name);
      part?.traverse((node) => {
        if (!node.isMesh || !node.material) return;
        if (!node.userData.tripodMaterials) {
          const source = Array.isArray(node.material) ? node.material : [node.material];
          node.userData.tripodMaterials = source.map((material) => ({
            material: material.clone(),
            emissive: material.emissive?.clone() || new THREE.Color(0x000000),
            emissiveIntensity: material.emissiveIntensity || 0,
          }));
          node.material = Array.isArray(node.material)
            ? node.userData.tripodMaterials.map((entry) => entry.material)
            : node.userData.tripodMaterials[0].material;
        }
        const active = index < count;
        node.userData.tripodMaterials.forEach((entry) => {
          if (!entry.material.emissive) return;
          entry.material.emissive.copy(active ? new THREE.Color(0xf5a623) : entry.emissive);
          entry.material.emissiveIntensity = active ? 0.72 : entry.emissiveIntensity;
          entry.material.needsUpdate = true;
        });
      });
    });
  }

  // 将爵“流”最前端的模型坐标投影到视口，用于让酒液特效跟随真实部位。
  getSpoutScreenPosition() {
    if (!this._jueRoot || !this.renderer) return null;
    // 来源：模型资源清单中 part_spout 的包围盒；minX 为槽形流最外端。
    const tip = (this._spoutTipLocal || new THREE.Vector3(-0.8, 0.15, 0)).clone();
    (this._spoutAnchorObject || this.model).localToWorld(tip);
    tip.project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      x: rect.left + ((tip.x + 1) * 0.5) * rect.width,
      y: rect.top + ((1 - tip.y) * 0.5) * rect.height,
    };
  }

  // ─── 视差运镜 ───
  applyTilt({ x, y }) {
    gsap.to(this.camera.position, {
      x: x * 0.5,
      y: (this._initialCameraY || 0.3) + y * 0.3,
      duration: 0.6,
      ease: 'power2.out',
    });
  }

  // ─── 平滑回正（~500ms，暂停手势输入）───
  resetView() {
    this._resetting = true;
    this.autoRotate = this._idleAutoRotate;
    this._clearHighlight();
    this._focusedView = null;

    const v = this;
    const startYaw = this.currentYaw;
    const startPitch = this.currentPitch;
    const startZoom = this.currentZoom;
    const startCamPos = this.camera.position.clone();
    const defaultCamY = this._initialCameraY || 0.3;
    const defaultCamPos = new THREE.Vector3(0, defaultCamY, 3.5);

    gsap.to({ t: 0 }, {
      t: 1,
      duration: GC.resetDuration,
      ease: 'power2.inOut',
      onUpdate() {
        const t = this.targets()[0].t;
        const inv = 1 - t;
        v.currentYaw = startYaw * inv;
        v.currentPitch = startPitch * inv;
        v.currentZoom = startZoom + (1 - startZoom) * t;
        v.targetYaw = v.currentYaw;
        v.targetPitch = v.currentPitch;
        v.targetZoom = v.currentZoom;
        v.camera.position.lerpVectors(startCamPos, defaultCamPos, t);
      },
      onComplete: () => {
        v.currentYaw = 0; v.targetYaw = 0;
        v.currentPitch = 0; v.targetPitch = 0;
        v.currentZoom = 1; v.targetZoom = 1;
        v.camera.position.set(0, defaultCamY, 3.5);
        v._resetting = false;
      },
    });
  }

  // ─────────────────────────────────────────────────────
  // 局部探索 API（新交互：不移动相机、不替换主模型）
  // ───────────────────────────────────────────────────

  // 对没有内嵌 hit_* 节点的模型，根据策展配置生成透明球形命中代理。
  configureHotspots(config) {
    if (!this.model || !config?.hotspots) return;
    if (this._generatedHotspotRoot) {
      this.model.remove(this._generatedHotspotRoot);
      this._generatedHotspotRoot.traverse((node) => node.geometry?.dispose());
    }
    this._generatedHotspotRoot = new THREE.Group();
    this._generatedHotspotRoot.name = 'generated_hotspots';
    for (const hotspot of config.hotspots) {
      if (!hotspot.targets?.length) continue;
      hotspot.targets.forEach((target, index) => {
        const proxy = new THREE.Mesh(
          new THREE.SphereGeometry(hotspot.radius || 0.8, 16, 12),
          HIT_PROXY_MAT,
        );
        proxy.name = hotspot.hitNodes?.[index] || `hit_${hotspot.id}_${index}`;
        proxy.position.fromArray(target.position);
        proxy.userData.hotspotNormal = new THREE.Vector3().fromArray(target.normal).normalize();
        proxy.userData.minViewDot = Math.cos(THREE.MathUtils.degToRad(hotspot.maxViewAngleDegrees || 65));
        this._generatedHotspotRoot.add(proxy);
        this._hitTargets.push(proxy);
      });
    }
    this.model.add(this._generatedHotspotRoot);
    this.pivot.updateMatrixWorld(true);
  }

  // 仅对低面数 hit proxy 射线检测，返回命中的 hit 节点名（或 null）
  raycastHotspot(ndcPointer) {
    if (!this._jueRoot || !this._hitTargets.length) return null;
    this._raycaster.setFromCamera(ndcPointer, this.camera);
    const hits = this._raycaster.intersectObjects(this._hitTargets, false);
    for (const hit of hits) {
      const normal = hit.object.userData.hotspotNormal;
      if (normal) {
        const worldNormal = normal.clone().transformDirection(hit.object.matrixWorld);
        const towardCamera = this.camera.position.clone().sub(hit.point).normalize();
        if (worldNormal.dot(towardCamera) < hit.object.userData.minViewDot) continue;
      }
      return hit.object.name;
    }
    return null;
  }

  // 探索高亮：hover 轻描边 / active 正式高亮（淡入过渡）
  // hotspot: jueHotspots 配置项；无 highlight 几何时用 hit 代理透明遮罩兑底
  showHotspotHighlight(hotspot, mode = 'hover') {
    if (!this._jueRoot || !hotspot) return;
    // 同一热点只需调整强度
    const targetOpacity = mode === 'active' ? GC.activeOpacity : GC.hoverOpacity;
    if (this._exploreHotspotId === hotspot.id && this._exploreNodes) {
      const mats = new Set(this._exploreNodes.map((e) => e.node.material));
      mats.forEach((m) => gsap.to(m, { opacity: targetOpacity, duration: GC.highlightFadeDuration }));
      return;
    }
    this.clearHotspotHighlight();

    const entries = [];
    if (hotspot.highlightNodes && hotspot.highlightNodes.length) {
      // 优先用已有 highlight 几何
      for (const name of hotspot.highlightNodes) {
        const objs = [];
        const root = this._jueRoot.getObjectByName(name);
        if (root) root.traverse((n) => { if (n.isMesh) objs.push(n); });
        for (const o of objs) {
          o.visible = true;
          entries.push({ node: o, type: 'highlight' });
        }
        if (root) root.visible = true;
      }
      HIGHLIGHT_MAT.opacity = 0;
      gsap.to(HIGHLIGHT_MAT, { opacity: targetOpacity, duration: GC.highlightFadeDuration });
    } else {
      // 兑底：纹饰类热点用 hit 代理临时透明遮罩
      for (const name of hotspot.hitNodes) {
        const o = this._jueRoot.getObjectByName(name);
        if (o && o.isMesh) {
          o.material = PATTERN_GLOW_MAT;
          entries.push({ node: o, type: 'proxy' });
        }
      }
      PATTERN_GLOW_MAT.opacity = 0;
      gsap.to(PATTERN_GLOW_MAT, { opacity: targetOpacity + 0.05, duration: GC.highlightFadeDuration });
    }

    this._exploreNodes = entries;
    this._exploreHotspotId = hotspot.id;
  }

  clearHotspotHighlight() {
    if (!this._exploreNodes) return;
    for (const e of this._exploreNodes) {
      if (e.type === 'highlight') e.node.visible = false;
      else e.node.material = HIT_PROXY_MAT; // 恢复透明代理
    }
    // 隔离旧 highlight 父节点可见性（有些 highlight_* 是 Group）
    this._exploreNodes = null;
    this._exploreHotspotId = null;
  }

  // 详情打开时锁定旋转输入（保持当前角度）
  lockExplore() {
    this._exploreLocked = true;
    this.autoRotate = false;
  }

  // 关闭详情：恢复自由观察（不回正、不重置角度）
  unlockExplore() {
    this._exploreLocked = false;
    this.autoRotate = this._idleAutoRotate;
  }

  // 探索模式总开关：关闭空闲自旋（避免热点随模型转走）
  setIdleAutoRotate(v) {
    this._idleAutoRotate = !!v;
    if (!this._exploreLocked) this.autoRotate = this._idleAutoRotate;
  }

  get exploreLocked() { return this._exploreLocked; }

  // ─── 互动：Raycaster 拾取 ───
  pick(ndcPointer) {
    if (!this._jueRoot) return null;

    this._raycaster.setFromCamera(ndcPointer, this.camera);

    // 先测试命中代理
    const hitProxyHits = this._raycaster.intersectObjects(this._hitTargets, false);
    if (hitProxyHits.length > 0) {
      const hitObj = hitProxyHits[0].object;
      const targetId = hitObj.userData?.target_id || this._hitProxyToTarget(hitObj.name);
      return this._resolveHit(targetId);
    }

    // 回退：测试渲染部件 mesh
    const partHits = this._raycaster.intersectObjects(this._partMeshes, false);
    if (partHits.length > 0) {
      const partName = partHits[0].object.name;
      return this._resolveHit(partName);
    }

    return null;
  }

  // 命中代理名 → target_id 映射
  _hitProxyToTarget(hitName) {
    // hit_spout → part_spout, hit_bird_pattern → bird_pattern
    const partName = hitName.replace('hit_', 'part_');
    return partName;
  }

  // 根据 targetId 解析互动结果
  _resolveHit(targetId) {
    if (!this._manifest) return { targetId, part: null, highlight: null, viewPreset: null };

    // 在 manifest.parts 中查找
    const partDef = this._manifest.parts?.find(p =>
      p.id === targetId || p.renderNode === targetId || p.hitNode === targetId
    );

    // 在 manifest.patterns 中查找
    const patternDef = this._manifest.patterns?.find(p =>
      p.id === targetId || p.hitNode === targetId
    );

    const def = partDef || patternDef;
    if (!def) return { targetId, part: null, highlight: null, viewPreset: null };

    const highlightName = def.highlightNode || null;
    const viewNodeName = def.viewNode || null;

    // 获取高亮节点
    const highlight = highlightName ? this._jueRoot.getObjectByName(highlightName) : null;

    // 获取相机预设
    const viewPreset = viewNodeName && this._cameraPresets?.presets?.[viewNodeName]
      ? this._cameraPresets.presets[viewNodeName]
      : null;

    return {
      targetId: def.id,
      label: def.label_zh || def.child_label || def.id,
      child_label: def.child_label || null,
      description: def.description || null,
      part: partDef ? this._jueRoot.getObjectByName(partDef.renderNode) : null,
      highlight,
      highlightName,
      viewNodeName,
      viewPreset,
    };
  }

  // ─── 聚焦部件：显示高亮 + 移动相机 ───
  focusPart(hitResult) {
    if (!hitResult) return;

    // 清除之前的高亮
    this._clearHighlight();

    // 显示新高亮
    if (hitResult.highlight) {
      hitResult.highlight.visible = true;
      this._activeHighlight = hitResult.highlightName;
    }

    // 移动到关联镜头
    if (hitResult.viewPreset) {
      this._moveCameraToPreset(hitResult.viewPreset);
      this._focusedView = hitResult.viewNodeName;
    }

    // 暂停自动旋转（聚焦模式）
    this.autoRotate = false;

    // 通知外部
    if (this._onPartFocus) {
      this._onPartFocus(hitResult);
    }
  }

  // 注册聚焦回调
  onPartFocus(callback) {
    this._onPartFocus = callback;
  }

  // ─── 移动相机到预设位置 ───
  _moveCameraToPreset(preset) {
    if (!preset) return;

    const s = this._modelScale;
    const c = this._modelCenter;
    const mp = this.model.position; // 模型在 pivot 中的偏移

    // 将预设坐标（JUE_ROOT 局部空间）变换到世界空间
    const worldPos = new THREE.Vector3(
      preset.position[0] * s + mp.x,
      preset.position[1] * s + mp.y,
      preset.position[2] * s + mp.z,
    );

    const worldTarget = new THREE.Vector3(
      preset.target[0] * s + mp.x,
      preset.target[1] * s + mp.y,
      preset.target[2] * s + mp.z,
    );

    const duration = preset.duration || 0.8;

    // 暂停 pivot 旋转动画（保持当前角度），移动相机到预设位置
    gsap.to(this.camera.position, {
      x: worldPos.x,
      y: worldPos.y,
      z: worldPos.z,
      duration,
      ease: 'power2.inOut',
      onUpdate: () => {
        this.camera.lookAt(worldTarget.x, worldTarget.y, worldTarget.z);
      },
    });
  }

  // ─── 清除高亮 ───
  _clearHighlight() {
    if (this._activeHighlight && this._jueRoot) {
      const hl = this._jueRoot.getObjectByName(this._activeHighlight);
      if (hl) hl.visible = false;
    }
    this._activeHighlight = null;
  }

  // ─── 退出聚焦模式 ───
  exitFocus() {
    this._clearHighlight();
    this._focusedView = null;
    this.autoRotate = true;
    this.resetView();
  }

  // ─── 获取当前聚焦信息 ───
  get focusedView() { return this._focusedView; }
  get manifest() { return this._manifest; }

  _spawnPourDrop(position, velocity, flow) {
    const drop = this._pourDrops.find((item) => !item.visible);
    if (!drop) return;
    drop.visible = true;
    drop.position.copy(position);
    drop.userData.velocity.copy(velocity).add(new THREE.Vector3(
      (Math.random() - 0.5) * 0.13,
      (Math.random() - 0.5) * 0.08,
      (Math.random() - 0.5) * 0.09,
    ));
    drop.userData.life = 1.15;
    const size = 0.65 + flow * 0.42 + Math.random() * 0.28;
    drop.scale.set(size, size * (1.25 + Math.random() * 0.45), size);
  }

  _spawnSplash(position, strength) {
    const splash = this._pourSplashes.find((item) => !item.visible);
    if (!splash) return;
    splash.visible = true;
    splash.position.set(position.x, this._pourFloorY + 0.008, position.z);
    splash.scale.setScalar(0.42 + strength * 0.2);
    splash.userData.material.opacity = 0.92;
    splash.userData.life = 0.58;
  }

  _updateRibbonGeometry(geometry, curve, width, reveal, highlight = false) {
    const positions = geometry.attributes.position;
    const segments = this._pourRibbonSegments;
    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      const t = Math.min(1, u * Math.max(0.001, reveal));
      const point = curve.getPoint(t);
      const tangent = curve.getTangent(Math.min(0.999, t));
      const toCamera = this.camera.position.clone().sub(point).normalize();
      const side = tangent.clone().cross(toCamera);
      if (side.lengthSq() < 0.00001) side.set(1, 0, 0);
      side.normalize();

      // 起点必须贴住流口，随后略微前移，避免酒带被爵身遮挡。
      const frontBias = u * u * 0.045;
      point.addScaledVector(toCamera, frontBias);
      if (highlight) point.addScaledVector(side, width * 0.12);

      const startEase = 0.68 + Math.min(1, u / 0.16) * 0.32;
      const endTaper = u < 0.72 ? 1 : 1 - ((u - 0.72) / 0.28) * 0.76;
      const halfWidth = width * startEase * endTaper * (highlight ? 0.09 : 0.5);
      const left = point.clone().addScaledVector(side, halfWidth);
      const right = point.clone().addScaledVector(side, -halfWidth);
      positions.setXYZ(i * 2, left.x, left.y, left.z);
      positions.setXYZ(i * 2 + 1, right.x, right.y, right.z);
    }
    positions.needsUpdate = true;
    geometry.computeBoundingSphere();
  }

  _easeOutBack(t) {
    const x = Math.max(0, Math.min(1, t));
    const c1 = 1.18;
    const c3 = c1 + 1;
    return 1 + c3 * ((x - 1) ** 3) + c1 * ((x - 1) ** 2);
  }

  _updatePourEffect(now) {
    if (!this._pourGroup || !this._jueRoot) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - this._pourLastTime) / 1000));
    this._pourLastTime = now;

    const threshold = 0.34;
    const rawFlow = Math.max(0, Math.min(1, (this._pourProgress - threshold) / (1 - threshold)));
    // smoothstep：小倾角只滴落，中/大倾角形成稳定酒带。
    const flow = rawFlow * rawFlow * (3 - 2 * rawFlow);
    if (flow > 0) this._lastVisibleFlow = flow;
    const phaseElapsed = (now - this._pourPhaseAt) / 1000;
    let visibleFlow = flow;
    let ribbonReveal = flow >= 0.12 ? 1 : 0;
    if (this._pourPhase === 'intro') {
      ribbonReveal = phaseElapsed < 0.24 ? 0 : this._easeOutBack((phaseElapsed - 0.24) / 0.24);
      if (phaseElapsed >= 0.48) this._pourPhase = 'stable';
    } else if (this._pourPhase === 'ending') {
      visibleFlow = Math.max(0.35, this._lastVisibleFlow);
      ribbonReveal = 1 - (1 - Math.max(0, 1 - phaseElapsed / 0.48)) ** 3;
      if (phaseElapsed >= 0.58) {
        this._pourPhase = 'idle';
        ribbonReveal = 0;
      }
    }
    const activeParticles = this._pourDrops.some((drop) => drop.visible)
      || this._pourSplashes.some((splash) => splash.visible);
    const active = ribbonReveal > 0.01 || flow > 0 || this._pourPhase !== 'idle' || activeParticles;
    this._pourGroup.visible = active;
    if (!active) return;

    // 起点严格绑定真实流口；后续轨迹为视觉优先的卡通二次贝塞尔。
    const origin = (this._spoutTipLocal || new THREE.Vector3(-0.8, 0.15, 0)).clone();
    const outletAhead = (this._spoutAheadLocal || new THREE.Vector3(-1.1, 0.15, 0)).clone();
    const spoutAnchor = this._spoutAnchorObject || this.model;
    spoutAnchor.localToWorld(origin);
    spoutAnchor.localToWorld(outletAhead);
    const outward = outletAhead.sub(origin).normalize();
    outward.y = Math.max(outward.y, -0.1);
    outward.normalize();
    const toCamera = this.camera.position.clone().sub(origin).normalize();
    // 将流出方向投影到镜头平面，保留“从流口向外”的语义，同时避免轨迹
    // 朝景深方向缩成一小段不明几何体。
    const visualOutward = outward.clone().projectOnPlane(toCamera);
    if (visualOutward.lengthSq() < 0.01) {
      visualOutward.copy(origin).sub(this.pivot.position).projectOnPlane(toCamera);
    }
    visualOutward.normalize();
    const projectedOrigin = origin.clone().project(this.camera);
    const cameraRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    // 流口靠近画布左侧时，让酒带朝画面内部展开，防止整条弧线落到视口外。
    if (projectedOrigin.x < -0.65 && visualOutward.dot(cameraRight) < 0) {
      visualOutward.multiplyScalar(-1);
    }
    if (projectedOrigin.x > 0.45 && visualOutward.dot(cameraRight) > 0) {
      visualOutward.multiplyScalar(-1);
    }
    const shapeFlow = Math.max(0.18, visibleFlow);
    const control = origin.clone()
      .addScaledVector(visualOutward, 0.18 + shapeFlow * 0.06)
      .add(new THREE.Vector3(0, 0.08, 0))
      .addScaledVector(toCamera, 0.045);
    const end = origin.clone()
      .addScaledVector(visualOutward, 0.28 + shapeFlow * 0.07)
      .add(new THREE.Vector3(0, -(0.96 + shapeFlow * 0.18), 0))
      .addScaledVector(toCamera, 0.065);
    end.y = Math.max(this._pourFloorY + 0.2, end.y);
    const curve = new THREE.QuadraticBezierCurve3(origin, control, end);

    // 按摄像机距离换算宽度，目标约占画布宽度 0.7%～1.2%。
    const mid = curve.getPoint(0.5);
    const distance = this.camera.position.distanceTo(mid);
    const worldWidth = 2 * distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5)) * this.camera.aspect;
    const breathe = 1 + Math.sin(now * 0.0045) * 0.035;
    const ribbonWidth = Math.max(0.06, Math.min(0.12, worldWidth * (0.009 + shapeFlow * 0.006))) * breathe;
    const shapeChanged = Math.abs(this._pourProgress - this._pourLastShapeState.progress) > 0.018
      || Math.abs(this.currentYaw - this._pourLastShapeState.yaw) > 0.025
      || Math.abs(this.currentRoll - this._pourLastShapeState.roll) > 0.018;
    if (shapeChanged || now - this._pourLastGeometryAt > 80) {
      this._updateRibbonGeometry(this._pourStream.geometry, curve, ribbonWidth, ribbonReveal, false);
      this._updateRibbonGeometry(this._pourHighlight.geometry, curve, ribbonWidth, ribbonReveal, true);
      this._pourHighlight.material.opacity = 0.72 + shapeFlow * 0.1;
      this._pourLastGeometryAt = now;
      this._pourLastShapeState = {
        progress: this._pourProgress,
        yaw: this.currentYaw,
        roll: this.currentRoll,
      };
    }

    // 开始先滴 3 滴，结束再补 3 滴。稳定阶段保持连续酒带，
    // 避免多个椭圆液滴在某些视角下看起来像一串豆子。
    while (this._introDropsPending > 0) {
      this._spawnPourDrop(origin, outward.clone().multiplyScalar(0.38).add(new THREE.Vector3(0, -0.35, 0)), 0.25);
      this._introDropsPending--;
    }
    while (this._endingDropsPending > 0) {
      this._spawnPourDrop(origin, outward.clone().multiplyScalar(0.34).add(new THREE.Vector3(0, -0.42, 0)), 0.25);
      this._endingDropsPending--;
    }
    this._dropSpawnCarry = 0;

    const gravity = new THREE.Vector3(0, -2.15, 0);
    this._splashCooldown -= dt;
    this._pourDrops.forEach((drop) => {
      if (!drop.visible) return;
      drop.userData.velocity.addScaledVector(gravity, dt);
      drop.position.addScaledVector(drop.userData.velocity, dt);
      drop.userData.life -= dt;
      if (drop.position.y <= this._pourFloorY) {
        if (this._splashCooldown <= 0) {
          this._spawnSplash(drop.position, flow);
          this._splashCooldown = 0.09 + (1 - flow) * 0.12;
        }
        drop.visible = false;
      } else if (drop.userData.life <= 0) {
        drop.visible = false;
      }
    });

    this._pourSplashes.forEach((splash) => {
      if (!splash.visible) return;
      splash.userData.life -= dt;
      splash.scale.multiplyScalar(1 + dt * (2.9 + flow));
      splash.userData.material.opacity = Math.max(0, splash.userData.material.opacity - dt * 1.55);
      if (splash.userData.life <= 0) splash.visible = false;
    });
  }

  // ─── 动画循环（LERP 插值驱动模型实际角度）───
  _animate() {
    this._rafId = requestAnimationFrame(this._animate);

    // 自动旋转（仅 yaw，探索锁定时暂停）
    if (this.autoRotate && !this._resetting && !this._exploreLocked) {
      this.targetYaw += this.autoRotateSpeed;
    }

    // LERP 插值：current 平滑趋近 target
    const lf = GC.lerpFactor;
    this.currentYaw += (this.targetYaw - this.currentYaw) * lf;
    this.currentPitch += (this.targetPitch - this.currentPitch) * lf;
    this.currentZoom += (this.targetZoom - this.currentZoom) * 0.12;
    this.currentRoll += (this.targetRoll - this.currentRoll) * 0.1;

    // Hard clamp pitch（防止超出极限）
    const hardMin = GC.pitchHardMinDeg * DEG;
    const hardMax = GC.pitchHardMaxDeg * DEG;
    this.currentPitch = Math.max(hardMin, Math.min(hardMax, this.currentPitch));

    // 应用到 pivot
    this.pivot.rotation.y = this.currentYaw;
    this.pivot.rotation.x = this.currentPitch;
    this.pivot.rotation.z = this.currentRoll;
    this.pivot.scale.setScalar(this.currentZoom);

    this._updatePourEffect(performance.now());

    // 非聚焦模式时，相机始终看向原点
    if (!this._focusedView) {
      this.camera.lookAt(0, 0, 0);
    }

    this.renderer.render(this.scene, this.camera);
  }

  _onResize() {
    const w = this.container.clientWidth || 400;
    const h = this.container.clientHeight || 500;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  // 调试数据（供调试面板读取）
  get debugInfo() {
    return {
      targetYaw: this.targetYaw,
      targetPitch: this.targetPitch,
      currentYaw: this.currentYaw,
      currentPitch: this.currentPitch,
      zoom: this.currentZoom,
      autoRotate: this.autoRotate,
      resetting: this._resetting,
    };
  }

  dispose() {
    cancelAnimationFrame(this._rafId);
    window.removeEventListener('resize', this._onResize);
    if (this.model) {
      this.model.traverse((child) => {
        if (child.isMesh) {
          child.geometry?.dispose();
          if (child.material) {
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            mats.forEach((m) => m.dispose());
          }
        }
      });
    }
    if (this._pourGroup) {
      this._pourGroup.traverse((child) => {
        if (!child.isMesh) return;
        child.geometry?.dispose();
        child.material?.dispose();
      });
    }
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
