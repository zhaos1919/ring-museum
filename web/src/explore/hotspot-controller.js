// 热点探索状态机（纯逻辑，不接触 DOM / Three.js）
// FREE_EXPLORE → HOTSPOT_HOVER → HOTSPOT_PREVIEW → PART_DETAIL → FREE_EXPLORE
//
// 防抖设计：
//   - 停留计时（hoverDwellMs）期间光标短暂丢失不归零（leaveGraceMs 宽限）
//   - 离开区域超过宽限期才退出
//   - 切换到不同热点需经过 switchCooldownMs 冷却
//   - PART_DETAIL 时暂停一切热点检测
import { GC } from '../input/gesture-config.js';

export const ExploreState = {
  FREE_EXPLORE: 'FREE_EXPLORE',
  HOTSPOT_HOVER: 'HOTSPOT_HOVER',
  HOTSPOT_PREVIEW: 'HOTSPOT_PREVIEW',
  PART_DETAIL: 'PART_DETAIL',
};

export class HotspotController {
  /**
   * @param {object} cb 回调集合
   *   onHoverStart(hotspot)  进入热点（轻描边 + 进度环）
   *   onHoverEnd(hotspot)    离开热点（清理描边）
   *   onPreview(hotspot)     停留完成（正式高亮 + 简短浮层）
   *   onPreviewEnd(hotspot)  预览取消（离开区域）
   *   onDetailOpen(hotspot)  打开详情面板
   *   onDetailClose(hotspot) 关闭详情面板
   */
  constructor(cb = {}) {
    this.cb = cb;
    this.state = ExploreState.FREE_EXPLORE;
    this.hotspot = null;        // 当前交互中的热点定义
    this._dwellStart = 0;       // 进入热点时刻
    this._previewStart = 0;     // 进入预览时刻
    this._leaveStart = 0;       // 光标离开时刻（0 = 未离开）
    this._cooldownUntil = 0;    // 冷却截止时间
    this._lastHotspotId = null; // 最近一次交互的热点（冷却豁免自身）
  }

  /**
   * 每帧调用。hit 为当前光标命中的热点定义（或 null）。
   */
  update(hit, now) {
    // 详情打开时暂停检测
    if (this.state === ExploreState.PART_DETAIL) return;

    if (this.state === ExploreState.FREE_EXPLORE) {
      if (!hit) return;
      // 切换到不同热点需冷却；重回同一热点豁免
      if (hit.id !== this._lastHotspotId && now < this._cooldownUntil) return;
      this.hotspot = hit;
      this.state = ExploreState.HOTSPOT_HOVER;
      this._dwellStart = now;
      this._leaveStart = 0;
      this.cb.onHoverStart?.(hit);
      return;
    }

    // HOVER / PREVIEW 共用的离开与切换判定
    if (hit && hit.id === this.hotspot.id) {
      this._leaveStart = 0; // 回到区域内，取消离开计时（抖动不归零）
    } else if (!hit) {
      if (!this._leaveStart) this._leaveStart = now;
      if (now - this._leaveStart > GC.hotspotLeaveGraceMs) {
        this._exit(now);
        return;
      }
    } else {
      // 直接滑到另一热点：立即退出当前，冷却后由 FREE 分支接管新热点
      this._exit(now);
      return;
    }

    if (this.state === ExploreState.HOTSPOT_HOVER) {
      if (now - this._dwellStart >= GC.hoverDwellMs) {
        this.state = ExploreState.HOTSPOT_PREVIEW;
        this._previewStart = now;
        this.cb.onPreview?.(this.hotspot);
      }
    } else if (this.state === ExploreState.HOTSPOT_PREVIEW) {
      // 继续停留 → 自动打开详情
      if (now - this._previewStart >= GC.previewAutoOpenMs) {
        this.openDetail(now);
      }
    }
  }

  // 握拳 / 点击浮层 / 点击热点 → 确认
  confirm(now = performance.now()) {
    if (this.state === ExploreState.HOTSPOT_HOVER || this.state === ExploreState.HOTSPOT_PREVIEW) {
      this.openDetail(now);
      return true;
    }
    return false;
  }

  openDetail(now = performance.now()) {
    if (!this.hotspot || this.state === ExploreState.PART_DETAIL) return;
    const prev = this.state;
    this.state = ExploreState.PART_DETAIL;
    if (prev === ExploreState.HOTSPOT_HOVER) {
      // 未经预览直接确认：也算触发过预览（进度状态用）
      this.cb.onPreview?.(this.hotspot);
    }
    this.cb.onDetailOpen?.(this.hotspot);
  }

  closeDetail(now = performance.now()) {
    if (this.state !== ExploreState.PART_DETAIL) return;
    const h = this.hotspot;
    this.state = ExploreState.FREE_EXPLORE;
    this.hotspot = null;
    this._lastHotspotId = h?.id || null;
    this._cooldownUntil = now + GC.hotspotSwitchCooldownMs;
    this.cb.onDetailClose?.(h);
  }

  // 停留进度 0~1（HOVER 阶段的圆形进度环）
  progress(now) {
    if (this.state === ExploreState.HOTSPOT_HOVER) {
      return Math.min(1, (now - this._dwellStart) / GC.hoverDwellMs);
    }
    if (this.state === ExploreState.HOTSPOT_PREVIEW || this.state === ExploreState.PART_DETAIL) return 1;
    return 0;
  }

  // 强制复位（切换文物 / 停用探索时）
  reset() {
    const h = this.hotspot;
    if (this.state === ExploreState.PART_DETAIL) this.cb.onDetailClose?.(h);
    else if (this.state === ExploreState.HOTSPOT_PREVIEW) this.cb.onPreviewEnd?.(h);
    if (h) this.cb.onHoverEnd?.(h);
    this.state = ExploreState.FREE_EXPLORE;
    this.hotspot = null;
    this._leaveStart = 0;
    this._cooldownUntil = 0;
    this._lastHotspotId = null;
  }

  _exit(now) {
    const h = this.hotspot;
    if (this.state === ExploreState.HOTSPOT_PREVIEW) this.cb.onPreviewEnd?.(h);
    this.cb.onHoverEnd?.(h);
    this.state = ExploreState.FREE_EXPLORE;
    this.hotspot = null;
    this._leaveStart = 0;
    this._lastHotspotId = h?.id || null;
    this._cooldownUntil = now + GC.hotspotSwitchCooldownMs;
  }
}
