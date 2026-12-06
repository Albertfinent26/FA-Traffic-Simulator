// Timer chỉ biết thời lượng và clock, không biết DFA hoặc màu đèn.
export function createTimer({
  durationMs,
  now = () => performance.now(),
  schedule = (callback, delay) => setTimeout(callback, delay),
  cancel = handle => clearTimeout(handle),
  onTick = null,
  onExpire = null,
} = {}) {
  function requireDuration(value) {
    if (!Number.isFinite(value) || value <= 0) throw new RangeError('durationMs phải là số dương hữu hạn.');
  }
  requireDuration(durationMs);
  let duration = durationMs;
  let remaining = durationMs;
  let status = 'idle';
  let lastTime = null;
  let handle = null;
  let generation = 0;
  let expired = false;
  let disposed = false;

  function requireActive() {
    if (disposed) throw new Error('TIMER_DISPOSED');
  }
  function invalidate() {
    generation += 1;
    if (handle !== null) cancel(handle);
    handle = null;
  }
  function currentRemaining() {
    return status === 'running' ? Math.max(0, remaining - Math.max(0, now() - lastTime)) : remaining;
  }
  function settle() {
    const sampledTime = now();
    if (status === 'running') remaining = Math.max(0, remaining - Math.max(0, sampledTime - lastTime));
    lastTime = sampledTime;
  }
  function getSnapshot() {
    const remainingMs = currentRemaining();
    return Object.freeze({
      status, durationMs: duration, remainingMs,
      displaySeconds: remainingMs === null ? null : Math.ceil(remainingMs / 1000), disposed,
    });
  }
  function expire() {
    invalidate();
    remaining = 0;
    status = 'paused';
    expired = true;
    // Vô hiệu callback trước khi giao quyền cho controller nạp pha mới.
    if (onExpire) onExpire();
  }
  function queueTick() {
    const token = ++generation;
    handle = schedule(() => {
      if (disposed || status !== 'running' || token !== generation) return;
      handle = null;
      generation += 1;
      settle();
      if (remaining === 0) expire();
      else {
        queueTick();
        if (onTick) onTick(getSnapshot());
      }
    }, Math.min(100, remaining));
  }
  function start() {
    requireActive();
    if (status === 'running' || status === 'suspended' || expired) return false;
    lastTime = now();
    status = 'running';
    // Pause có thể chốt đúng 0ms trước callback. Resume chỉ expiry một lần.
    if (remaining === 0) expire();
    else queueTick();
    return true;
  }
  function pause() {
    requireActive();
    if (status !== 'running') return false;
    settle();
    invalidate();
    status = 'paused';
    return true;
  }
  function resume() {
    requireActive();
    return status === 'paused' ? start() : false;
  }
  function reload(nextDuration, nextStatus = 'paused') {
    requireActive();
    requireDuration(nextDuration);
    if (!['idle', 'paused'].includes(nextStatus)) throw new RangeError('Trạng thái reload không hợp lệ.');
    invalidate();
    duration = nextDuration;
    remaining = nextDuration;
    status = nextStatus;
    expired = false;
    lastTime = null;
  }
  function suspend() {
    requireActive();
    invalidate();
    duration = null;
    remaining = null;
    status = 'suspended';
    expired = false;
  }
  function dispose() {
    if (disposed) return;
    if (status === 'running') { settle(); status = 'paused'; }
    invalidate();
    disposed = true;
  }
  return Object.freeze({ start, pause, resume, reload, suspend, dispose, getSnapshot });
}
