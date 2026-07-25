// 节奏判定器（C·祭礼之音）。纯逻辑，无 DOM。
// pattern: 期望拍点相对起始(start)的毫秒偏移数组，如 [0, 600, 1200, 1800]。
// 每次 beat 顺序消费下一个拍点：|Δ|<=perfectMs→perfect；<=goodMs→good；否则 miss。
export const GRADE = { PERFECT: 'perfect', GOOD: 'good', MISS: 'miss' };

export class RhythmTrainer {
  constructor({ pattern = [0, 600, 1200, 1800], perfectMs = 160, goodMs = 320 } = {}) {
    this.pattern = pattern.slice();
    this.perfectMs = perfectMs;
    this.goodMs = goodMs;
    this.startAt = null;
    this.idx = 0;        // 下一个待判定拍点索引
    this.hits = 0;       // 命中数（perfect+good）
    this.perfects = 0;
    this.combo = 0;      // 连续命中
    this.results = [];
  }

  start(now) { this.startAt = now; this.idx = 0; }
  isComplete() { return this.idx >= this.pattern.length; }
  duration() { return this.pattern.length ? this.pattern[this.pattern.length - 1] : 0; }

  onBeat(now) {
    if (this.startAt === null || this.isComplete()) {
      return { grade: GRADE.MISS, ignored: true };
    }
    const expected = this.startAt + this.pattern[this.idx];
    const delta = now - expected;
    const ad = Math.abs(delta);
    let grade;
    if (ad <= this.perfectMs) { grade = GRADE.PERFECT; this.perfects++; this.hits++; this.combo++; }
    else if (ad <= this.goodMs) { grade = GRADE.GOOD; this.hits++; this.combo++; }
    else { grade = GRADE.MISS; this.combo = 0; }
    const r = { index: this.idx, delta: +delta.toFixed(1), grade, done: false };
    this.idx++;
    r.done = this.isComplete();
    this.results.push(r);
    return r;
  }

  accuracy() { return this.pattern.length ? +(this.hits / this.pattern.length).toFixed(3) : 0; }

  // 螭鳞：全对 3 鳞；命中率 >=0.6 给 2 鳞；否则 1 鳞（重在鼓励）。
  feathers() {
    const acc = this.accuracy();
    if (acc >= 0.99) return 3;
    if (acc >= 0.6) return 2;
    return 1;
  }
}
