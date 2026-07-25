// 逆锈进度 + 蟠螭凝实度状态机（纯逻辑，无 DOM）。
// 每个部位有锈蚀度 rust ∈ [0,1]，1=全锈，0=复原。
// 蟠螭凝实度 solidity = 整体复原进度（0 虚影 → 1 重焕金身）。
export class RustState {
  constructor(partIds = []) {
    this.parts = new Map();
    partIds.forEach((id) => this.parts.set(id, 1));
    this._listeners = new Set();
  }

  onChange(fn) { this._listeners.add(fn); return () => this._listeners.delete(fn); }
  _emit() { const s = this.snapshot(); this._listeners.forEach((f) => f(s)); }

  // 复原某部位：amount 为本次去锈量（默认一次复原到 0）。
  restore(id, amount = 1) {
    if (!this.parts.has(id)) return false;
    const cur = this.parts.get(id);
    const next = Math.max(0, +(cur - amount).toFixed(4));
    if (next === cur) return false;
    this.parts.set(id, next);
    this._emit();
    return true;
  }

  rustOf(id) { return this.parts.get(id) ?? 1; }
  isRestored(id) { return (this.parts.get(id) ?? 1) <= 0; }

  // 整体复原进度 0..1
  progress() {
    if (this.parts.size === 0) return 0;
    let sum = 0;
    this.parts.forEach((v) => { sum += (1 - v); });
    return +(sum / this.parts.size).toFixed(4);
  }

  // 蟠螭凝实度 = 整体复原进度
  solidity() { return this.progress(); }
  allRestored() { return [...this.parts.values()].every((v) => v <= 0); }

  snapshot() {
    return {
      parts: Object.fromEntries(this.parts),
      progress: this.progress(),
      solidity: this.solidity(),
      allRestored: this.allRestored(),
    };
  }

  reset() { this.parts.forEach((_, k) => this.parts.set(k, 1)); this._emit(); }
}
