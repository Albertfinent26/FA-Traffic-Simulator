import { DFA, validateInput, simulateDFA, getNextState, checkAcceptance, getTrafficLightOutput, checkSafety } from './automata.js';

export const INPUT_LIMIT = 10000;
export const PAGE_SIZE = 100;
export const AUTO_DELAY_MS = 500;
const frozenRows = rows => Object.freeze(rows.map(row => Object.freeze({ ...row })));

// Giới hạn là chính sách giao diện; core vẫn nhận chuỗi dài tùy ý.
export function validateUIInput(input) {
  const validation = validateInput(input);
  const overLimit = validation.length !== null && validation.length > INPUT_LIMIT;
  return { ...validation, overLimit, allowed: validation.valid && !overLimit };
}

export function createValidator({ schedule = (callback, delay) => setTimeout(callback, delay), cancel = handle => clearTimeout(handle) } = {}) {
  let input = '', symbols = [], length = 0, cursor = 0, currentState = DFA.start;
  let status = 'draft', errors = [], overLimit = false, path = [], trace = [], safe = null;
  let sessionId = 0, revision = 0, handle = null, generation = 0, disposed = false;
  const listeners = new Set();
  function requireActive() { if (disposed) throw new Error('VALIDATOR_DISPOSED'); }
  function invalidate() { generation += 1; if (handle !== null) cancel(handle); handle = null; }
  function getSnapshot() {
    const last = trace.at(-1);
    const lastTransition = last ? Object.freeze({ ...last, input: last.symbol, id: cursor }) : null;
    return Object.freeze({ input, length, cursor, currentState, status, sessionId, revision, disposed,
      inputValidity: status === 'draft' ? null : errors.length === 0, overLimit, errorCount: errors.length,
      finalState: status === 'complete' ? currentState : null,
      result: status === 'complete' ? (checkAcceptance(currentState) ? 'Accepted' : 'Rejected') : status === 'invalid' ? 'Invalid Input' : null,
      acceptance: status === 'complete' ? checkAcceptance(currentState) : null,
      pathLength: path.length, traceLength: trace.length, modelSafety: safe,
      output: path.length ? getTrafficLightOutput(currentState) : null,
      lastTransition, transitionId: revision, transitionLog: Object.freeze(lastTransition ? [lastTransition] : []),
    });
  }
  function publish() { revision += 1; const snapshot = getSnapshot(); for (const listener of listeners) listener(snapshot); return snapshot; }
  function clearSession() { invalidate(); sessionId += 1; symbols = []; cursor = 0; currentState = DFA.start; path = []; trace = []; errors = []; overLimit = false; safe = null; }
  function setInput(value) {
    requireActive(); clearSession(); input = value; length = typeof input === 'string' ? Array.from(input).length : null; status = 'draft'; return publish();
  }
  function prepare() {
    clearSession();
    const validation = validateUIInput(input); length = validation.length; errors = frozenRows(validation.errors); overLimit = validation.overLimit;
    if (!validation.valid) { status = 'invalid'; return; }
    if (overLimit) { status = 'limit'; return; }
    symbols = Array.from(input); path = [DFA.start]; safe = checkSafety(getTrafficLightOutput(DFA.start)).safe;
    status = length === 0 ? 'complete' : 'ready';
  }
  function initialize() { requireActive(); prepare(); return publish(); }
  function validate() {
    requireActive(); prepare();
    if (status === 'ready' || status === 'complete') {
      const result = simulateDFA(input);
      path = result.path; trace = result.trace; cursor = length; currentState = result.finalState; status = 'complete';
      safe = path.every(state => checkSafety(getTrafficLightOutput(state)).safe);
    }
    return publish();
  }
  // Step và Auto dùng cùng phép chuyển; kết quả chỉ được công bố sau ký hiệu cuối.
  function advance() {
    const from = currentState, symbol = symbols[cursor];
    currentState = getNextState(from, symbol); cursor += 1;
    trace.push({ stepNumber: cursor, symbol, from, to: currentState, expression: `δ(${from}, ${symbol}) = ${currentState}` });
    path.push(currentState); safe = safe && checkSafety(getTrafficLightOutput(currentState)).safe;
    if (cursor === length) { status = 'complete'; invalidate(); }
  }
  function step() {
    requireActive();
    if (status === 'draft') prepare();
    if (!['ready', 'paused', 'running'].includes(status)) return publish();
    invalidate(); status = 'paused'; advance(); return publish();
  }
  function queue() {
    const token = ++generation;
    handle = schedule(() => {
      if (disposed || status !== 'running' || token !== generation) return;
      handle = null; generation += 1;
      advance(); if (status === 'running') queue(); publish();
    }, AUTO_DELAY_MS);
  }
  function auto() {
    requireActive();
    if (status === 'running') return getSnapshot();
    if (status === 'draft') prepare();
    if (['ready', 'paused'].includes(status)) { status = 'running'; queue(); }
    return publish();
  }
  function pause() {
    requireActive(); if (status !== 'running') return getSnapshot();
    invalidate(); status = 'paused'; return publish();
  }
  function page(items, index) {
    if (!Number.isInteger(index) || index < 0) throw new RangeError('Trang phải là số nguyên không âm.');
    const count = Math.max(1, Math.ceil(items.length / PAGE_SIZE)), current = Math.min(index, count - 1);
    return { index: current, count, start: current * PAGE_SIZE, total: items.length, items: items.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE) };
  }
  function getTracePage(index = 0) { const value = page(trace, index); return Object.freeze({ ...value, items: frozenRows(value.items) }); }
  function getPathPage(index = 0) { const value = page(path, index); return Object.freeze({ ...value, items: Object.freeze(value.items) }); }
  function getErrorPage(index = 0) { const value = page(errors, index); return Object.freeze({ ...value, items: frozenRows(value.items) }); }
  function getResult() {
    // Bản sao đầy đủ O(n) chỉ khi caller yêu cầu; render từng bước chỉ đọc trang O(100).
    const snapshot = getSnapshot();
    return Object.freeze({ input, length, finalState: snapshot.finalState, status: snapshot.result,
      path: Object.freeze(path.slice()), trace: frozenRows(trace), errors: frozenRows(errors) });
  }
  function subscribe(listener) {
    requireActive(); if (typeof listener !== 'function') throw new TypeError('Listener phải là hàm.');
    listeners.add(listener); listener(getSnapshot()); return () => listeners.delete(listener);
  }
  function dispose() { if (disposed) return; invalidate(); if (status === 'running') status = 'paused'; disposed = true; listeners.clear(); }
  return Object.freeze({ setInput, initialize, validate, step, auto, pause, reset: initialize,
    handleVisibility: hidden => hidden ? pause() : getSnapshot(), getSnapshot, getResult, getTracePage, getPathPage, getErrorPage, subscribe, dispose });
}
