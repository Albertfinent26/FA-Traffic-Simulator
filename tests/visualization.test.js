import { DFA } from '../js/automata.js';
import { buildTransitionTuples, groupTransitions, filterTransitions, getModelStatistics, tupleKey, createGraphRenderer } from '../js/graph.js';
import { verifySnapshotDOM } from '../js/consistency.js';
import { withSimulationDOM } from './integration.test.js';
import { createVisualStyleTests } from './visual-styles.test.js';
import { makeSimulation } from './simulator.test.js';
import { transitionFixtures, outputFixtures, expectedStates, reachabilityWitnesses } from './fixtures.js';

const expectedTuples = transitionFixtures.map(([, from, input, to]) => `${from}/${input}/${to}`).sort();
const readTuples = root => [...root.querySelectorAll('[data-tuple]')].map(element =>
  `${element.dataset.from}/${element.textContent}/${element.dataset.to}`).sort();
const readCells = root => [...root.querySelectorAll('[data-cell]')].map(element =>
  `${element.dataset.from}/${element.dataset.input}/${element.querySelector('[data-target]').textContent}`).sort();
const reach = (simulator, state) => { for (const symbol of reachabilityWitnesses[state]) simulator.dispatch(symbol); };

export function createVisualizationTests({ createRoot = null, verifyNavigation = null } = {}) {
  const cases = [];
  function add(id, description, input, expected, execute, dom = true) {
    cases.push({ id, phase: 4, group: `Phase 4 · ${id.startsWith('Y') ? 'Bổ sung' : 'Chính thức'}`,
      requirementIds: id.startsWith('I') ? [`FR-0${Math.min(20, 15 + Number(id.slice(1)))}`]
        : id === 'F01' ? ['FR-003'] : id === 'F02' ? ['FR-004']
        : id.startsWith('UX') ? ['NFR-003','NFR-008','NFR-009'] : ['FR-016','FR-019','FR-020'],
      description, input, expected, execute: dom ? c => withSimulationDOM(c, createRoot, execute) : execute });
  }
  add('F01', 'Overview', 'Mở trang, nhấn Bắt đầu mô phỏng',
    '6/4/24/1 tính từ model; đến mô phỏng; chưa có t tự phát do điều hướng', (c, root, simulator) => {
      c.equal([...root.querySelectorAll('[data-model-stat]')].map(item => item.textContent), ['6','4','24','1'], 'Bốn thống kê từ model');
      const before = simulator.getSnapshot(); root.querySelector('[data-start-link]').click();
      c.equal(root.ownerDocument.activeElement === root.querySelector('#simulation'), true, 'Đến mô phỏng một click');
      c.equal(simulator.getSnapshot(), before, 'Điều hướng không phát tín hiệu hoặc chạy timer');
      c.equal(root.querySelector('#overview').textContent.includes('Tìm hiểu ứng dụng của FA trong thực tiễn'), true, 'Tên đề tài');
      c.equal(root.querySelectorAll('.model-flow li').length, 3, 'Sơ đồ nguyên lý có ba bước');
    });
  add('F02', 'Bảy mục điều hướng (chỉ kiểm phần đã triển khai)', 'Lần lượt mở từng mục khi hoàn thiện',
    'Nội dung thật, active đúng, mục giới thiệu không lộ dữ liệu cá nhân', (c, root, simulator) => {
      const before = simulator.getSnapshot();
      for (const link of root.querySelectorAll('[data-nav]')) {
        link.click();
        c.equal(root.ownerDocument.activeElement === root.querySelector(link.getAttribute('href')), true, 'Điều hướng focus tới vùng thật');
        c.equal(root.querySelectorAll('[data-nav][aria-current="location"]').length, 1, 'Một mục active');
        c.equal(link.getAttribute('aria-current'), 'location', 'Active đúng mục');
      }
      c.equal(simulator.getSnapshot(), before, 'Không sửa phiên qua điều hướng');
      c.notRun('F02 yêu cầu đủ bảy mục tổng thể; lý thuyết/ứng dụng/giới thiệu còn thuộc giai đoạn sau; validator đã có ở Phase5.');
    });
  add('I01', 'Complete graph', 'Sinh graph từ model; đọc các nhãn gộp',
    'Chính xác tập 24 tuple T01–T24, đủ loop; 6 node; Start→q0 và vòng kép q0', (c, root) => {
      c.equal(readTuples(root), expectedTuples, '24 tuple lấy từ SVG, oracle độc lập');
      c.equal([...root.querySelectorAll('[data-node]')].map(node => node.dataset.node), expectedStates, 'Sáu node');
      c.equal(root.querySelector('[data-start-target]').dataset.startTarget, 'q0', 'Start→q0');
      c.equal([...root.querySelectorAll('[data-accept-ring]')].map(node => node.dataset.acceptRing), ['q0'], 'Vòng kép chỉ q0');
      c.equal([...root.querySelectorAll('[data-edge][data-loop="true"] [data-tuple]')].map(node => node.dataset.tuple).sort(),
        ['q0/r/q0','q4/n/q4','q4/t/q4','q5/e/q5','q5/t/q5'].sort(), 'Đủ năm tuple self-loop');
      c.equal(root.querySelectorAll('[data-tuple][data-last="true"], [data-cell][data-last="true"]').length, 0, 'Không highlight giả ban đầu');
      c.equal([...root.querySelectorAll('[data-edge] path')].every(path => path.getAttribute('d').length > 0 && path.hasAttribute('marker-end')), true, 'Mỗi cạnh có đường và mũi tên');
    });
  add('I02', 'Simplified graph', 'Đổi view; thực hiện một chuyển bị ẩn',
    'Ghi rõ rút gọn, không giả đủ 24; vẫn hiện δ và cách mở Complete View; không đổi state', (c, root, simulator) => {
      simulator.start(); const before = simulator.getSnapshot(); root.querySelector('[data-graph-mode="simplified"]').click();
      c.equal(simulator.getSnapshot(), before, 'Đổi view không đổi phiên');
      const visible = readTuples(root);
      c.equal(visible.length > 0 && visible.length < 24 && visible.every(tuple => expectedTuples.includes(tuple)), true, 'Chỉ lọc cạnh thật');
      c.equal(root.querySelector('[data-graph-description]').textContent.includes('đồ thị rút gọn'), true, 'Nhãn rút gọn');
      simulator.next(); simulator.night();
      c.equal(root.querySelector('[data-last-expression]').textContent, 'δ(q1, n) = q4', 'δ bị ẩn vẫn đúng');
      c.equal(root.querySelector('[data-hidden-transition]').hidden, false, 'Thông báo cạnh bị ẩn');
      c.equal(root.querySelectorAll('[data-tuple][data-last="true"]').length, 0, 'Không vẽ cạnh giả');
      c.equal(verifySnapshotDOM(root, simulator.getSnapshot()).status, 'Consistent', 'Kiểm DOM trong view rút gọn');
      const after = simulator.getSnapshot(); root.querySelector('[data-hidden-transition] button').click();
      c.equal(simulator.getSnapshot(), after, 'Mở Complete không đổi phiên');
      c.equal(readTuples(root), expectedTuples, 'Khôi phục đầy đủ 24');
      c.equal(root.querySelector('[data-tuple][data-last="true"]').dataset.tuple, 'q1/n/q4', 'Highlight đúng sau mở Complete');
    });
  add('I03', 'Chọn node', 'q0 live, click/focus q5',
    'Thông tin q5 đúng nhưng q0/live timer không đổi; selected khác active', (c, root, simulator, clock) => {
      simulator.start(); clock.advance(2500); const before = simulator.getSnapshot();
      const node = root.querySelector('[data-node="q5"]'); node.dispatchEvent(new root.ownerDocument.defaultView.MouseEvent('click', { bubbles: true })); node.focus();
      c.equal(simulator.getSnapshot(), before, 'Click/focus không đổi state/timer/log/counters');
      c.equal(root.querySelector('[data-node][data-active="true"]').dataset.node, 'q0', 'Active giữ q0');
      c.equal(root.querySelector('[data-node][data-selected="true"]').dataset.node, 'q5', 'Selected q5');
      c.equal(['state','meaning','northSouth','eastWest','accepting'].map(name => root.querySelector(`[data-selected="${name}"]`).textContent),
        ['q5','Emergency · dừng khẩn cấp','Đỏ','Đỏ','Không · ngoài F'], 'Thông tin đầy đủ q5');
      c.equal([...root.querySelectorAll('[data-outgoing] li')].map(node => node.textContent), ['δ(q5, t) = q5','δ(q5, n) = q4','δ(q5, e) = q5','δ(q5, r) = q0'], 'Bốn chuyển đi ra');
      c.equal(clock.activeCount(), 1, 'Giữ một timer');
    });
  add('I04', 'Table generation/highlight', 'Đối chiếu 24 ô; q0 nhận t; q4 nhận t',
    'Nội dung đúng fixture; q1 current row và ô(q0,t); q4 self-loop đúng cả hàng/ô; tooltip dùng được qua focus', (c, root, simulator) => {
      c.equal(readCells(root), expectedTuples, '24 ô từ DOM so oracle');
      c.equal(root.querySelectorAll('[data-state-row]').length, 6, 'Sáu hàng');
      simulator.next();
      c.equal([root.querySelector('[data-state-row][data-active="true"]').dataset.stateRow,root.querySelector('[data-cell][data-last="true"]').dataset.cell], ['q1','q0/t'], 'Hàng đích, ô nguồn');
      simulator.night(); simulator.next();
      c.equal([root.querySelector('[data-state-row][data-active="true"]').dataset.stateRow,root.querySelector('[data-cell][data-last="true"]').dataset.cell], ['q4','q4/t'], 'Self-loop đúng');
      const cell = root.querySelector('[data-cell="q5/n"]'); cell.focus();
      c.equal([cell.getAttribute('aria-label'), root.querySelector('[data-cell-description]').textContent], ['δ(q5, n) = q4','δ(q5, n) = q4'], 'Focus có giải thích tương đương tooltip');
    });
  add('I05', 'Đồng bộ toàn luồng', 'Từng cặp T01–T24 trong instance biệt lập, qua controller',
    'State/output/graph/table/info/log cùng tuple và revision; không màu do view tự quyết; lỗi stale DOM được nhận diện', c => {
      for (const [id, from, input, to] of transitionFixtures) withSimulationDOM(c, createRoot, (_c, root, simulator) => {
        reach(simulator, from); simulator.dispatch(input); const snapshot = simulator.getSnapshot();
        const expectedOutput = outputFixtures.find(([, state]) => state === to)[2];
        c.equal(snapshot.currentState, to, `${id}: controller theo oracle`);
        c.equal([...root.querySelectorAll('[data-signal-axis]')].map(node => node.dataset.output),
          [expectedOutput.northSouth,expectedOutput.northSouth,expectedOutput.eastWest,expectedOutput.eastWest], `${id}: bốn output độc lập`);
        c.equal(root.querySelector('[data-node][data-active="true"]').dataset.node, to, `${id}: node`);
        c.equal(root.querySelector('[data-tuple][data-last="true"]').dataset.tuple, `${from}/${input}/${to}`, `${id}: cạnh và nhãn`);
        c.equal(root.querySelector('[data-state-row][data-active="true"]').dataset.stateRow, to, `${id}: hàng`);
        c.equal(root.querySelector('[data-cell][data-last="true"]').dataset.cell, `${from}/${input}`, `${id}: ô`);
        c.equal(root.querySelector('[data-value="currentState"]').textContent, to, `${id}: thông tin`);
        c.equal([...root.querySelector('[data-log-body] tr').children].slice(3,7).map(cell => cell.textContent), [from,input,to,`δ(${from}, ${input}) = ${to}`], `${id}: log`);
        c.equal(verifySnapshotDOM(root, snapshot).status, 'Consistent', `${id}: kiểm thực DOM`);
        c.equal(verifySnapshotDOM(root, snapshot).failures, [], `${id}: chi tiết kiểm DOM`);
        c.equal(root.querySelector('[data-view-check]').textContent, `Consistent @ ${snapshot.revision}`, `${id}: kết quả gắn đúng revision`);
        for (const name of ['traffic','graph','table','info','log']) {
          const view = root.querySelector(`[data-view="${name}"]`); const revision = view.dataset.revision;
          view.dataset.revision = '-1';
          c.equal(verifySnapshotDOM(root, snapshot).status, 'Inconsistent', `${id}: phát hiện stale ${name}`);
          view.dataset.revision = revision;
        }
      });
    }, false);
  add('I06', 'Chuỗi thao tác nhanh', 'Từ q0 lặp t,n,e,r 25 lần khi timer được kiểm soát không hết hạn',
    '100 tín hiệu, state cuối q0, không lost/duplicate events; graph/table/log theo event cuối; một hoặc zero timer theo runStatus', (c, root, simulator, clock) => {
      simulator.start();
      for (const symbol of 'tner'.repeat(25)) simulator.dispatch(symbol);
      const snapshot = simulator.getSnapshot();
      c.equal([snapshot.currentState,snapshot.transitionCount,snapshot.transitionId,snapshot.completedCycles,clock.activeCount()], ['q0',100,100,0,0], '100 tín hiệu, không nhân timer');
      c.equal(snapshot.transitionLog.map(event => event.id), Array.from({length:100}, (_,i)=>i+1), '100 ID liên tục');
      c.equal(snapshot.transitionLog.map(event => `${event.from}/${event.input}/${event.to}`), Array.from({length:25},()=>['q0/t/q1','q1/n/q4','q4/e/q5','q5/r/q0']).flat(), 'Toàn bộ thứ tự oracle');
      c.equal([...root.querySelectorAll('[data-log-body] tr')].map(row => Number(row.children[0].textContent)), Array.from({length:100},(_,i)=>100-i), '100 dòng DOM không thiếu/trùng');
      c.equal(verifySnapshotDOM(root, snapshot).status, 'Consistent', 'Tất cả view ở event cuối');
      c.equal(root.querySelectorAll('[data-view-check]').length, 100, 'Kết quả DOM cho mỗi event');
      c.equal([...root.querySelectorAll('[data-view-check]')].every(cell => cell.textContent.startsWith('Consistent @ ')), true, 'Mỗi event được kiểm DOM');
      c.equal(clock.peakCount(), 1, 'Tối đa một handle');
    });
  const manual = [
    ['UX01','Điều hướng/nút','Thao tác tất cả nút trong scope bằng chuột/bàn phím','Có tác dụng thật, đúng disabled state, không placeholder/Console error'],
    ['UX02','Quan sát thuyết trình','1366×768, mở mô phỏng và chuyển t/n/e/r','Đọc đồng thời đèn và graph; nhãn Việt/Anh; feedback/lỗi rõ; overview đến mô phỏng một click'],
    ['UX03','Keyboard và ngữ nghĩa','Tab/Shift-Tab/Enter/Space, focus node, đọc form','Không trap; focus rõ, label đầy đủ; thông tin không chỉ màu; tooltip không chỉ hover'],
    ['UX04','Contrast và motion','Đo chữ/đối tượng UI; reduced motion; screen reader','Mục tiêu 4.5:1/3:1 theo NFR; giảm motion vẫn hiểu q4; không đọc countdown mỗi tick; ghi ca chưa đo'],
    ['UX05','Responsive/zoom','360×800,768×1024,1366×768,1920×1080; zoom200%','Không tràn ngang toàn trang, nút che/đè, chữ cắt; bảng/graph cuộn nội bộ có thể dùng'],
  ];
  for (const [id, description, input, expected] of manual) add(id, description, input, expected,
    c => c.notRun('Chạy tests/ux_check.py để đo UX bằng Chrome CDP; xem TEST_REPORT §17 và phần screen reader thật còn thiếu. Runner HTML không tự nhập kết quả ngoài hoặc gán Pass từ cấu trúc DOM.'), false);

  add('Y01', 'Sinh dữ liệu trực quan từ model', 'Model mặc định và model nhỏ biệt lập', '24 tuple oracle; stats6/4/24/1; model thử được đọc động; không mutation', c => {
    c.equal(buildTransitionTuples().map(tupleKey).sort(), expectedTuples, 'Tuple độc lập');
    c.equal(getModelStatistics(), {states:6,symbols:4,transitions:24,accepting:1}, 'Thống kê model thật');
    const sample = {states:['a','b'],alphabet:['x'],start:'a',accept:['b'],transitions:{a:{x:'b'},b:{x:'a'}}};
    c.equal(buildTransitionTuples(sample).map(tupleKey), ['a/x/b','b/x/a'], 'Không hardcode mô hình thứ hai');
    c.equal(getModelStatistics(sample), {states:2,symbols:1,transitions:2,accepting:1}, 'Thống kê không hardcode');
    const before = JSON.stringify(DFA); const data = buildTransitionTuples(); data.pop();
    c.equal(JSON.stringify(DFA), before, 'Không mutation model');
  }, false);
  add('Y02', 'Gộp cạnh và lọc bảo toàn tuple', 'Complete/Simplified; mode sai', 'Gộp không mất/lặp tuple; subset14; lỗi mode RangeError', c => {
    const tuples = buildTransitionTuples();
    c.equal(groupTransitions(tuples).flatMap(group => group.tuples.map(tupleKey)).sort(), expectedTuples, 'Mở rộng nhóm đủ24');
    const simplified = filterTransitions(tuples,'simplified');
    const expected = ['q0/t/q1','q0/n/q4','q0/e/q5','q0/r/q0','q1/t/q2','q1/r/q0','q2/t/q3','q2/r/q0','q3/t/q0','q3/r/q0','q4/t/q4','q4/r/q0','q5/t/q5','q5/r/q0'];
    c.equal(simplified.map(tupleKey).sort(), expected.sort(), '14 tuple rút gọn độc lập');
    c.equal(filterTransitions(tuples,'complete').map(tupleKey).sort(),expectedTuples,'Complete đủ24');
    c.throws(()=>filterTransitions(tuples,'unknown'),'RangeError','Từ chối view sai');
  }, false);
  add('Y03', 'Marker riêng cho hai graph instance', 'Hai renderer cùng document', 'ID không trùng; mọi marker reference thuộc instance; đủ tuple từng graph', (c, root) => {
    const other = root.querySelector('[data-view="graph"]').cloneNode(true); root.append(other);
    const renderer = createGraphRenderer(other);
    try {
      const ids = [...root.querySelectorAll('.dfa-graph marker')].map(marker => marker.id);
      c.equal(new Set(ids).size, ids.length, 'Marker không trùng');
      for (const svg of root.querySelectorAll('.dfa-graph')) {
        const ownIds = [...svg.querySelectorAll('marker')].map(marker=>marker.id);
        c.equal([...svg.querySelectorAll('[marker-end]')].every(path => ownIds.includes(path.getAttribute('marker-end').slice(5,-1))), true, 'Reference nội bộ');
        c.equal(readTuples(svg), expectedTuples, 'Mỗi graph đủ tuple');
      }
    } finally { renderer.dispose(); other.remove(); }
  });
  add('Y04', 'Timer tick giữ DOM và bắt sai nội dung', 'Start;callback2.5s;expiry; sửa DOM cố ý; dispose', 'Node/cell/path giữ identity;28; một t; phát hiện sai DOM dù revision đúng; cleanup', (c, root, simulator, clock, app) => {
    const node=root.querySelector('[data-node]'), path=root.querySelector('[data-edge] path'), cell=root.querySelector('[data-cell]');
    simulator.start(); clock.elapse(2500); clock.runNextLate();
    c.equal([node===root.querySelector('[data-node]'),path===root.querySelector('[data-edge] path'),cell===root.querySelector('[data-cell]')],[true,true,true],'Không dựng lại graph/table mỗi tick');
    c.equal(root.querySelector('[data-value="remaining"]').textContent,'28','Countdown không hồi quy');
    clock.elapse(100000); clock.runNextLate();
    c.equal([simulator.getSnapshot().currentState,simulator.getSnapshot().transitionCount,clock.activeCount()],['q1',1,1],'Trễ dài không catch-up');
    const snapshot=simulator.getSnapshot();
    const corruptions = [
      ['[data-value="currentState"]','textContent','q5'], ['[data-signal-axis]','data-output','green'],
      ['[data-node="q1"]','data-active','false'], ['[data-cell="q0/t"] [data-target]','textContent','q5'],
      ['[data-log-body] tr td:nth-child(6)','textContent','q5'], ['[data-view="graph"]','data-transition-id','0'],
    ];
    for(const [selector, field, value] of corruptions) {
      const target=root.querySelector(selector), text=field==='textContent'; const before=text?target.textContent:target.getAttribute(field);
      if(text) target.textContent=value; else target.setAttribute(field,value);
      c.equal(verifySnapshotDOM(root,snapshot).status,'Inconsistent',`Phát hiện ${selector}/${field}`);
      if(text) target.textContent=before; else target.setAttribute(field,before);
    }
    c.equal(verifySnapshotDOM(root,snapshot).status,'Consistent','Khôi phục DOM đúng');
    const eventCell=root.querySelector('[data-view-check]'); const recorded=eventCell.textContent;
    clock.advance(100); c.equal(eventCell.textContent,recorded,'Tick không viết lại kiểm tra revision sự kiện');
    const stale=clock.capture(); app.dispose(); const after=simulator.getSnapshot(); stale();
    c.equal(simulator.getSnapshot(),after,'Callback sau dispose không đổi phiên'); c.equal(clock.activeCount(),0,'Dispose hủy timer');
  });
  add('Y05', 'Bàn phím chọn sáu node và thông tin', 'Focus/Enter/Space trên mọi node; live q0', 'Chỉ chọn; metadata/λ/F/outgoing đúng oracle; không thêm transition', (c, root, simulator) => {
    const names={green:'Xanh',yellow:'Vàng',red:'Đỏ',flashingYellow:'Vàng nhấp nháy · cảnh báo'};
    const before=simulator.getSnapshot();
    for(const [,state,output] of outputFixtures) {
      const node=root.querySelector(`[data-node="${state}"]`); node.focus();
      for(const key of ['Enter',' ']) node.dispatchEvent(new root.ownerDocument.defaultView.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
      c.equal(root.querySelector('[data-selected="state"]').textContent,state,`${state}: selected`);
      c.equal(['northSouth','eastWest'].map(axis=>root.querySelector(`[data-selected="${axis}"]`).textContent), [names[output.northSouth],names[output.eastWest]],`${state}: λ`);
      c.equal(root.querySelector('[data-selected="accepting"]').textContent,state==='q0'?'Có · thuộc F':'Không · ngoài F',`${state}: F`);
      c.equal([...root.querySelectorAll('[data-outgoing] li')].map(item=>item.textContent),transitionFixtures.filter(([,from])=>from===state).map(([,from,input,to])=>`δ(${from}, ${input}) = ${to}`),`${state}: outgoing độc lập`);
    }
    c.equal(simulator.getSnapshot(),before,'Không điều khiển DFA bằng graph');
  });
  add('Y06', 'Controller: 24 tuple và 100 tín hiệu (không DOM)', '24 phiên theo witness; tner×25', 'Mọi tuple/output oracle; 100 events đúng thứ tự và không nhân timer', c => {
    for(const [id,from,input,to] of transitionFixtures) {
      const {simulator,snapshot}=makeSimulation();
      try { reach(simulator,from); simulator.dispatch(input);
        c.equal(snapshot().currentState,to,`${id}: đích`);
        c.equal(snapshot().output,outputFixtures.find(([,state])=>state===to)[2],`${id}: λ`);
      } finally {simulator.dispose();}
    }
    const {simulator,clock,snapshot}=makeSimulation();
    try {simulator.start(); for(const signal of 'tner'.repeat(25)) simulator.dispatch(signal);
      c.equal(snapshot().transitionLog.map(event=>[event.from,event.input,event.to]),Array.from({length:25},()=>[['q0','t','q1'],['q1','n','q4'],['q4','e','q5'],['q5','r','q0']]).flat(),'100 tuples đúng thứ tự');
      c.equal([snapshot().transitionCount,snapshot().currentState,clock.activeCount(),clock.peakCount()],[100,'q0',0,1],'Không mất/nhân sự kiện');
    } finally {simulator.dispose();}
  }, false);
  if (verifyNavigation) cases.find(test => test.id === 'F02').execute = verifyNavigation;
  return [...cases, ...createVisualStyleTests({ createRoot })];
}
