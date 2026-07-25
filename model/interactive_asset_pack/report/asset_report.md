# 西周垂冠凤鸟纹爵互动网页资产报告

## 1. 资产基线与保护策略

- 基线文件：`museum_jue_refined.blend`、`museum_jue_refined.glb`、`museum_jue_web.glb`。
- 没有覆盖上述文件。
- `source/jue_refined_master.blend` 是精修版的只读式交付副本。
- `source/jue_interactive_working.blend` 是互动制作工作副本。
- 没有对确认后的器形做布尔切割。流、尾、双柱、鋬、三足原本就是独立对象，只调整了稳定命名和父子层级，因此组合外观与精修版一致。
- 腹部凤鸟纹、蕉叶纹、云雷纹和铭文区域没有从主体强制切割；它们使用热点、命中代理和近似遮罩入口。

## 2. 根层级与语义节点

所有互动节点均位于 `JUE_ROOT` 下。

### 部件节点

- `part_body`
- `part_spout`
- `part_tail`
- `part_post_left`
- `part_post_right`
- `part_handle`
- `part_leg_front`
- `part_leg_left`
- `part_leg_right`

### 高亮节点

- `highlight_body`
- `highlight_spout`
- `highlight_tail`
- `highlight_posts`
- `highlight_handle`
- `highlight_legs`

高亮对象使用 `highlight_material`，默认 Alpha 为 0，带 `interaction_type = "highlight"` 与 `visible_default = false`。高亮副本相对原件放大约 0.6%，用于避免 Z-fighting。网页端建议直接替换材质，并在需要时显示。

### 命中代理

- `hit_spout`
- `hit_tail`
- `hit_post_left`
- `hit_post_right`
- `hit_handle`
- `hit_leg_front`
- `hit_leg_left`
- `hit_leg_right`
- `hit_bird_pattern`
- `hit_inscription`

所有代理均为低面数包围体，带 `interaction_type = "hit_proxy"`、`target_id` 与 `visible_default = false`。代理比真实部件略大，面向儿童手势光标选择，不参与正常渲染。

### 热点

- `hotspot_spout`
- `hotspot_tail`
- `hotspot_posts`
- `hotspot_handle`
- `hotspot_legs`
- `hotspot_bird_pattern`
- `hotspot_inscription`
- `hotspot_cloud_pattern`
- `hotspot_banana_leaf_pattern`

热点是 Empty/空节点，带 `hotspot_id`、`label_zh`、`target_part`、`recommended_distance`。

### 观察节点

- `view_default`
- `view_front`
- `view_side`
- `view_handle`
- `view_spout`
- `view_tail`
- `view_top`
- `view_bottom`
- `view_posts`
- `view_bird_pattern`
- `view_inscription`

每个节点在 extras 中记录观察目标、焦距和推荐动画时长；完整数值见 `metadata/camera_presets.json`。

## 3. 模型统计

| 文件 | 对象数 | 顶点数 | 三角面数 | 文件大小 |
| --- | ---: | ---: | ---: | ---: |
| `export/jue_complete.glb` | 147 | 18,214 | 28,822 | 13.03 MiB |
| `export/jue_interactive.glb` | 183 | 22,916 | 35,364 | 13.21 MiB |
| `export/jue_interactive_web.glb` | 118 | 17,597 | 26,948 | 2.13 MiB |

Web 版保留全部部件节点、高亮、命中代理、热点和观察节点，删除细小重复纹饰几何，并把 4K/2K 材质切换为 1K 色彩、粗糙度和法线纹理。

## 4. 独立部件

| 文件 | 包围盒尺寸（模型单位） | 包围盒中心/推荐旋转中心 |
| --- | --- | --- |
| `parts/spout.glb` | 2.53000 × 1.79922 × 1.34545 | -2.31500, 0.00000, 5.36696 |
| `parts/tail.glb` | 1.63000 × 1.59786 × 1.69903 | 1.86500, 0.00000, 5.57118 |
| `parts/posts.glb` | 2.25729 × 0.81729 × 1.79000 | 0.00000, 0.00000, 5.90500 |
| `parts/handle.glb` | 1.30613 × 0.89496 × 2.39067 | 0.97134, 1.06748, 3.81151 |
| `parts/legs.glb` | 2.67611 × 1.80917 × 2.88000 | 0.01481, 0.03536, 0.28000 |

独立文件保留真实比例和原始世界位置。前端单独展示时，可用清单中的包围盒中心作为 OrbitControls target，而不需要修改模型顶点或比例。

## 5. 拓扑、材质与变换自检

- 全部主渲染部件没有检测到非流形边。
- `part_body` 保持完整闭合结构，没有因语义分组产生破洞。
- 高亮鋬由多个独立表面合并，仅作视觉覆盖，不用于实体拓扑或碰撞。
- GLB 回读后没有发现异常对象缩放；渲染网格 Scale 均为 1。
- 精修版 UV、4K 色彩、2K 粗糙度和 1K 法线纹理保留在完整/互动版。
- Web 版回读确认只包含 1024×1024 色彩、粗糙度和法线纹理。
- `jue_interactive.glb` 与 `jue_interactive_web.glb` 回读后均能找到全部 45 个必需语义/互动节点。
- 命中代理和热点 extras 已从 GLB 回读验证。

## 6. 遮罩说明

- `masks/bird_pattern_mask.png`
- `masks/inscription_mask.png`
- `masks/ornament_mask.png`

这三张图是 1024×1024 的互动高亮创作入口，表达纹饰区域和主要形状关系。由于当前模型的纹饰由独立浅浮雕曲线和多岛 Smart UV 共同构成，无法自动生成考古级、逐线且与现有 UV 完全对齐的遮罩。它们不应直接作为最终 UV 贴图使用；若网页需要精准逐纹闪烁，应在 Substance Painter、Blender Texture Paint 或图像编辑软件中基于当前 UV 人工校准。

## 7. Three.js 接入示例

```js
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();

loader.load('/assets/jue/export/jue_interactive_web.glb', (gltf) => {
  const root = gltf.scene.getObjectByName('JUE_ROOT');
  scene.add(root);

  // 默认隐藏互动辅助对象。
  root.traverse((node) => {
    if (
      node.name.startsWith('hit_') ||
      node.name.startsWith('highlight_') ||
      node.userData.visible_default === false
    ) {
      node.visible = false;
    }
  });

  const hitTargets = [];
  root.traverse((node) => {
    if (node.userData.interaction_type === 'hit_proxy') {
      node.visible = true;       // Raycaster 需要 visible；使用无色深度关闭材质。
      node.material = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        colorWrite: false,
      });
      hitTargets.push(node);
    }
  });

  const raycaster = new THREE.Raycaster();
  function pick(pointerNDC) {
    raycaster.setFromCamera(pointerNDC, camera);
    const hit = raycaster.intersectObjects(hitTargets, false)[0];
    if (!hit) return;

    const targetId = hit.object.userData.target_id;
    const part = root.getObjectByName(targetId);
    const highlightMap = {
      part_spout: 'highlight_spout',
      part_tail: 'highlight_tail',
      part_post_left: 'highlight_posts',
      part_post_right: 'highlight_posts',
      part_handle: 'highlight_handle',
      part_leg_front: 'highlight_legs',
      part_leg_left: 'highlight_legs',
      part_leg_right: 'highlight_legs',
    };
    const highlight = root.getObjectByName(highlightMap[targetId]);
    if (highlight) highlight.visible = true;
    return { targetId, part, highlight };
  }
});
```

镜头切换时从 `metadata/camera_presets.json` 读取 `position`、`target`、`focalLength` 和 `duration`，对相机位置与 OrbitControls target 同时插值。

## 8. 未能全自动完成的部分

- 凤鸟纹、铭文、蕉叶纹和云雷纹遮罩为近似创作入口，不是现有多岛 UV 的精准蒙版。
- 没有重新判断或切割不确定的纹饰考古边界。
- 高亮材质在 GLB 中默认透明；网页端应替换为项目自己的发光、描边或半透明材质。
- 独立部件 GLB 使用完整 4K 材质以支持局部讲解，单文件约 12–13 MiB；如需要移动网络独立加载，可在前端构建阶段统一转码为 KTX2/Basis。
