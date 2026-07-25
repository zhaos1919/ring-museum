// 训练编排器（MVP：仅 B·手指点数）。纯逻辑，无 DOM。
// 把摄像头 game_gesture 的 gestureId 映射为手指数，判定是否等于目标数。
// 隐形自适应在 MVP 里以螭鳞（连击）体现；更复杂的难度调节留后续 plan。
const FINGER_COUNT = { fist: 0, one_finger: 1, two_fingers: 2, three_fingers: 3, open_palm: 5 };

export function gestureToCount(gestureId) {
  const v = FINGER_COUNT[gestureId];
  return v === undefined ? null : v;
}

export class CountTrainer {
  constructor({ target = 3 } = {}) {
    this.target = target; // 当前要求的手指数
    this.streak = 0;      // 连续答对数
    this.total = 0;
    this.correct = 0;
  }

  setTarget(n) { this.target = n; }

  // 判定一次手势输入；无法识别则忽略（不计分）。
  judge(gestureId) {
    const value = gestureToCount(gestureId);
    if (value === null) return { value: null, correct: false, target: this.target, ignored: true };
    this.total += 1;
    const correct = value === this.target;
    if (correct) { this.correct += 1; this.streak += 1; } else { this.streak = 0; }
    return { value, correct, target: this.target };
  }

  accuracy() { return this.total ? +(this.correct / this.total).toFixed(3) : 0; }

  // 螭鳞：连击>=3 给 3 鳞；1-2 给 2 鳞；刚失误（streak=0）给 1 鳞。
  feathers() { return this.streak >= 3 ? 3 : this.streak >= 1 ? 2 : 1; }
}
