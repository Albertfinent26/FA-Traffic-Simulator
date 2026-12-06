import { filterTransitions, buildTransitionTuples, tupleKey } from './graph.js';
import { checkRenderedStyles } from './visual-consistency.js';

// Chỉ đọc DOM sau render. Không sửa session hoặc biến kết quả kiểm thành lệnh DFA.
export function verifySnapshotDOM(root, snapshot) {
  const failures = [];
  const expect = (condition, description) => { if (!condition) failures.push(description); };
  const one = selector => root.querySelector(selector);
  const all = selector => [...root.querySelectorAll(selector)];
  for (const name of ['traffic', 'graph', 'table', 'info', 'log']) {
    const view = one(`[data-view="${name}"]`);
    expect(Boolean(view), `Thiếu view ${name}`);
    expect(view?.dataset.revision === String(snapshot.revision), `${name}: stale revision`);
    expect(view?.dataset.transitionId === String(snapshot.transitionId), `${name}: sai transitionId`);
  }
  const signals = all('[data-signal-axis]');
  expect(signals.length === 4, 'Đèn: thiếu trụ');
  for (const axis of ['northSouth', 'eastWest']) {
    const group = signals.filter(signal => signal.dataset.signalAxis === axis);
    expect(group.length === 2 && group.every(signal => signal.dataset.output === snapshot.output[axis]), `Đèn ${axis}: sai output`);
  }
  const values = {
    currentState: snapshot.currentState, previousState: snapshot.previousState ?? '—', lastInput: snapshot.lastInput ?? '—',
    runStatus: snapshot.runStatus, remaining: snapshot.timer.displaySeconds === null ? '—' : String(snapshot.timer.displaySeconds),
    mode: snapshot.mode, transitions: String(snapshot.transitionCount), cycles: String(snapshot.completedCycles),
    acceptance: snapshot.acceptance ? 'Accepted · thuộc F' : 'Not accepting · ngoài F',
    safety: snapshot.safety.safe ? 'Đạt bất biến màu đèn' : 'Vi phạm bất biến màu đèn',
  };
  for (const [name, expected] of Object.entries(values)) {
    const fields = all(`[data-value="${name}"]`);
    expect(fields.length > 0 && fields.every(field => field.textContent === expected), `Thông tin ${name}: sai nội dung`);
  }
  const activeNodes = all('[data-node][data-active="true"]');
  expect(activeNodes.length === 1 && activeNodes[0].dataset.node === snapshot.currentState, 'Graph: sai active node');
  expect(activeNodes[0]?.querySelector('.node-name')?.textContent === snapshot.currentState, 'Graph: sai nhãn active');
  const activeRows = all('[data-state-row][data-active="true"]');
  expect(activeRows.length === 1 && activeRows[0].dataset.stateRow === snapshot.currentState, 'Table: sai current row');
  const event = (snapshot.lastTransition ?? snapshot.transitionLog.at(-1));
  const lastCells = all('[data-cell][data-last="true"]');
  const lastLabels = all('[data-tuple][data-last="true"]');
  const lastEdges = all('[data-edge][data-last="true"]');
  const graph = one('[data-view="graph"]');
  const mode = graph?.dataset.graphView;
  expect(['complete', 'simplified'].includes(mode), 'Graph: view không hợp lệ');
  const visible = ['complete', 'simplified'].includes(mode) ? filterTransitions(buildTransitionTuples(), mode) : [];
  const shown = Boolean(event && visible.some(tuple => tupleKey(tuple) === tupleKey(event)));
  expect(one('[data-last-expression]')?.textContent === (event?.expression ?? 'Chưa có phép chuyển'), 'Graph: sai biểu thức δ');
  expect(one('[data-hidden-transition]')?.hidden === !Boolean(event && !shown), 'Graph: thiếu/sai thông báo cạnh ẩn');
  if (event) {
    expect(lastCells.length === 1 && lastCells[0].dataset.cell === `${event.from}/${event.input}` &&
      lastCells[0].dataset.to === event.to && lastCells[0].querySelector('[data-target]')?.textContent === event.to, 'Table: sai ô chuyển');
    expect(shown ? lastLabels.length === 1 && lastLabels[0].dataset.tuple === tupleKey(event) && lastLabels[0].textContent === event.input : lastLabels.length === 0, 'Graph: sai nhãn chuyển');
    expect(shown ? lastEdges.length === 1 && lastEdges[0].dataset.edge === `${event.from}/${event.to}` : lastEdges.length === 0, 'Graph: sai cạnh chuyển');
  } else expect(lastCells.length === 0 && lastLabels.length === 0 && lastEdges.length === 0, 'Có highlight giả lúc khởi tạo');
  const input = one('[data-log-filter-input]')?.value ?? '', target = one('[data-log-filter-target]')?.value ?? '';
  const visibleLog = snapshot.transitionLog.filter(row => (!input || row.input === input) && (!target || row.to === target)).slice().reverse();
  const rows = all('[data-log-body] tr');
  expect(rows.length === visibleLog.length, 'Log: sai số bản ghi trong bộ lọc');
  for (let i = 0; i < visibleLog.length; i++) {
    const event = visibleLog[i], row = rows[i];
    expect(row?.dataset.eventId === String(event.id) && row?.dataset.eventRevision === String(event.revision), 'Log: sai ID/revision sự kiện');
    const expected = [event.id,event.timestampISO,event.source,event.from,event.input,event.to,event.expression,event.revision].map(String);
    expect(expected.every((value,index)=>row?.children[index]?.textContent===value),'Log: sai nội dung sự kiện');
  }
  failures.push(...checkRenderedStyles(root, snapshot));
  return Object.freeze({ status: failures.length ? 'Inconsistent' : 'Consistent', checkedRevision: snapshot.revision,
    transitionId: snapshot.transitionId, failures: Object.freeze(failures) });
}
