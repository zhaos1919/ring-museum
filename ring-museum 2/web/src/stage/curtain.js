// 「挥袖过场」春风拂过式章节转场。
// 满版孟菲斯撞色竖条如被春风轻托：错落飘入、随风微微起伏并柔和淡入盖屏
// → 中点切换下一章内容 → 再被风轻轻掀起、上飘淡出，露出新章。
// 挥动幅度 amplitude(0..1) 决定风的强弱：起伏高度、飘移距离与拂动幅度。
// 戒指 IMU / 摄像头挥速可直接喂入 amplitude，键盘用默认值。
import { gsap } from 'gsap';

export class Curtain {
  constructor(el) {
    this.el = el;
    this.strips = Array.from(el.querySelectorAll('.curtain-strip'));
    this.playing = false;
  }

  // dir: 1 向左拂(下一章) / -1 向右拂(上一章)；amplitude: 0..1 风力强弱
  play({ dir = 1, amplitude = 0.6, onReveal } = {}) {
    if (this.playing) return null;
    this.playing = true;
    const amp = Math.max(0.25, Math.min(1, amplitude));
    // 春风：更轻的侧向飘移，柔和淡入淡出，竖向起伏如布幔被风托起
    const fromX = dir > 0 ? 45 + 25 * amp : -(45 + 25 * amp); // 侧向轻盈飘入
    const toX = dir > 0 ? -(45 + 25 * amp) : 45 + 25 * amp;   // 拂去方向
    const lift = 12 + 30 * amp;   // 被风掀起的竖向起伏
    const sway = 3 + 5 * amp;     // 随风轻摆角（skewX，柔和）

    const tl = gsap.timeline({
      onComplete: () => {
        this.playing = false;
        this.el.style.pointerEvents = 'none';
        gsap.set(this.el, { display: 'none' });
        // 仅清除本次动画写入的 transform / opacity；不可用 'all'，
        // 否则会连同定位竖条的内联 --i 变量一起清空，导致竖条塌到 left:0、幕布只覆盖屏幕左侧 1/6。
        gsap.set(this.strips, { clearProps: 'transform,opacity' });
      },
    });

    gsap.set(this.el, { display: 'block' });
    this.el.style.pointerEvents = 'auto';

    // Phase A：春风拂入 —— 竖条错落飘入，交替起伏、轻摆并柔和淡入盖屏
    tl.fromTo(
      this.strips,
      {
        xPercent: fromX,
        yPercent: (i) => (i % 2 ? -lift : lift),
        skewX: dir > 0 ? sway : -sway,
        opacity: 0,
      },
      {
        xPercent: 0, yPercent: 0, skewX: 0, opacity: 1,
        duration: 0.75, ease: 'sine.out',
        stagger: { each: 0.05, from: dir > 0 ? 'start' : 'end' },
      }
    );

    // 中点：幕布已柔和盖屏，切换下一章内容（此刻不可见）
    tl.add(() => { if (onReveal) onReveal(); });

    // 微风轻拂：竖条像被风吹动般轻轻起伏一次（非常柔，无硬过冲）
    tl.to(this.strips, {
      yPercent: (i) => (i % 2 ? 3 : -3) * amp,
      skewX: 2 * amp,
      duration: 0.42, ease: 'sine.inOut',
      stagger: { each: 0.04, from: 'center' },
      yoyo: true, repeat: 1,
    });

    // Phase B：春风拂去 —— 竖条被风轻轻掀起上飘、侧移并柔和淡出，露出新章
    tl.to(
      this.strips,
      {
        xPercent: toX,
        yPercent: -lift * 0.7,
        skewX: dir > 0 ? -sway : sway,
        opacity: 0,
        duration: 0.8, ease: 'sine.in',
        stagger: { each: 0.05, from: dir > 0 ? 'end' : 'start' },
      },
      '+=0.05'
    );

    return tl;
  }
}
