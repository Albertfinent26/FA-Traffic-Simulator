import { DFA, getNextState, getTrafficLightOutput, checkAcceptance, checkSafety } from './automata.js';
import { createTimer } from './timer.js';

export const DEFAULT_CONFIGURATION = Object.freeze({ q0: 30, q1: 5, q2: 30, q3: 5 });
const phaseStates = Object.keys(DEFAULT_CONFIGURATION);
const hasOwn = (value, key) => Object.prototype.hasOwnProperty.call(value, key);

export function validateConfiguration(input) {
  const errors = {};
  const configuration = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { valid: false, configuration: null, errors: { configuration: 'Cần đủ bốn thời lượng pha.' } };
  }
  for (const state of phaseStates) {
    const value = hasOwn(input, state) ? input[state] : undefined;
    if (!Number.isInteger(value) || value < 1 || value > 300) errors[state] = 'Nhập số nguyên từ 1 đến 300 giây.';
    else configuration[state] = value;
  }
  if (Reflect.ownKeys(input).some(key => !phaseStates.includes(key))) errors.configuration = 'Cấu hình chỉ gồm q0–q3.';
  const valid = Object.keys(errors).length === 0;
  return { valid, configuration: valid ? Object.freeze(configuration) : null, errors };
}

export function createSimulator({ timing = {}, timestamp = () => new Date().toISOString(), initialConfiguration = DEFAULT_CONFIGURATION } = {}) {
  let currentState = DFA.start;
  let previousState = null;
  let lastInput = null;
  let transitionCount = 0;
  let completedCycles = 0;
  let cycleProgress = 0;
  let transitionId = 0;
  let revision = 0;
  const initial = validateConfiguration(initialConfiguration);
  if (!initial.valid) throw new TypeError('INVALID_CONFIGURATION');
  let configuration = initial.configuration;
  let transitionLog = Object.freeze([]);
  let lastTransition = null;
  let disposed = false;
  const listeners = new Set();
  const timer = createTimer({
    ...timing, durationMs: configuration[currentState] * 1000,
    onTick: () => { revision += 1; publish(); },
    onExpire: () => transition('t', 'automatic'),
  });
  function requireActive() {
    if (disposed) throw new Error('SIMULATOR_DISPOSED');
  }
  function getSnapshot() {
    const timerSnapshot = timer.getSnapshot();
    const output = getTrafficLightOutput(currentState);
    const safety = checkSafety(output);
    Object.freeze(safety.violations);
    return Object.freeze({
      currentState, previousState, lastInput, runStatus: timerSnapshot.status,
      transitionCount, completedCycles, cycleProgress, transitionId, revision,
      configuration, transitionLog, lastTransition, timer: timerSnapshot, output,
      acceptance: checkAcceptance(currentState), safety: Object.freeze(safety),
      mode: currentState === 'q4' ? 'Night' : currentState === 'q5' ? 'Emergency' : 'Normal', disposed,
    });
  }
  function publish() {
    const snapshot = getSnapshot();
    for (const listener of listeners) listener(snapshot);
    return snapshot;
  }
  function transition(symbol, source) {
    requireActive();
    const from = currentState;
    // Tra đúng một lần cũng xác thực miền, trước mọi thay đổi timer/session.
    const to = getNextState(from, symbol);
    const timestampISO = timestamp();
    const wasRunning = timer.getSnapshot().status === 'running';
    timer.suspend();
    previousState = from;
    currentState = to;
    lastInput = symbol;
    transitionCount += 1;
    transitionId += 1;
    revision += 1;
    // Chỉ tích lũy bốn bước automatic liên tiếp bắt đầu từ q0.
    // Danh sách pha phục vụ đếm tiến trình, không quyết định trạng thái đích δ.
    if (source === 'user') cycleProgress = 0;
    else if (from === DFA.start) cycleProgress = 1;
    else if (cycleProgress > 0 && phaseStates.indexOf(from) === cycleProgress) {
      cycleProgress += 1;
      if (cycleProgress === 4) { completedCycles += 1; cycleProgress = 0; }
    } else cycleProgress = 0;
    const event = Object.freeze({
      id: transitionId, timestampISO, source, from, input: symbol, to,
      expression: `δ(${from}, ${symbol}) = ${to}`, revision,
      consistency: Object.freeze({ status: 'Not Checked', checkedRevision: null }),
    });
    lastTransition = event;
    transitionLog = Object.freeze([...transitionLog, event].slice(-500));
    if (hasOwn(configuration, to)) {
      timer.reload(configuration[to] * 1000);
      if (symbol !== 'r' && (source === 'automatic' || wasRunning)) timer.start();
    }
    return publish();
  }
  function command(action) {
    requireActive();
    const beforeRevision = revision;
    const changed = timer[action]();
    // Resume ở 0ms có thể đã dispatch/publish pha mới đồng bộ.
    if (changed && revision === beforeRevision) { revision += 1; return publish(); }
    return getSnapshot();
  }
  function applyConfiguration(input) {
    requireActive();
    const result = validateConfiguration(input);
    if (!result.valid) return result;
    configuration = result.configuration;
    if (hasOwn(configuration, currentState)) timer.reload(configuration[currentState] * 1000);
    else timer.suspend();
    revision += 1;
    publish();
    return result;
  }
  function subscribe(listener) {
    requireActive();
    if (typeof listener !== 'function') throw new TypeError('Listener phải là hàm.');
    listeners.add(listener);
    listener(getSnapshot());
    return () => listeners.delete(listener);
  }
  function handleVisibility(hidden) {
    requireActive();
    if (hidden && timer.getSnapshot().status === 'running') return command('pause');
    return getSnapshot();
  }
  function dispose() {
    if (disposed) return;
    timer.dispose();
    disposed = true;
    listeners.clear();
  }
  return Object.freeze({
    clearLog() { requireActive(); transitionLog = Object.freeze([]); revision += 1; return publish(); },
    getSnapshot, subscribe, dispatch: symbol => transition(symbol, 'user'),
    start: () => command('start'), pause: () => command('pause'), resume: () => command('resume'),
    next: () => transition('t', 'user'), night: () => transition('n', 'user'),
    emergency: () => transition('e', 'user'), reset: () => transition('r', 'user'),
    applyConfiguration, restoreDefaults: () => applyConfiguration(DEFAULT_CONFIGURATION),
    handleVisibility, dispose,
  });
}
