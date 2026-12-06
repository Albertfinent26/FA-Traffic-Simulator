import { createSimulator, validateConfiguration } from '../js/simulator.js';
import { createFakeClock } from './fake-clock.js';

export function makeSimulation() {
  const clock = createFakeClock();
  const simulator = createSimulator({ timing: clock, timestamp: () => new Date(1796428800000 + clock.now()).toISOString() });
  return { clock, simulator, snapshot: () => simulator.getSnapshot() };
}
export function createSimulatorTests({ verifyF16DOM = null } = {}) {
  const cases = [];
  function add(id, requirementIds, description, input, expected, execute) {
    cases.push({ id, phase: 3, group: id.startsWith('Z') ? 'Phase 3 · Bổ sung' : 'Phase 3 · Chính thức',
      requirementIds, description, input, expected, execute });
  }
  add('F03', ['FR-005'], 'Khởi tạo phiên và đèn', 'Mở mô phỏng mặc định',
    'q0/idle/30000ms, 0 counters/log; bốn trụ đúng λ, nhãn/vạch đầy đủ', c => {
      const { simulator, snapshot } = makeSimulation(); const s = snapshot();
      c.equal([s.currentState, s.previousState, s.lastInput, s.runStatus, s.timer.remainingMs], ['q0', null, null, 'idle', 30000], 'Khởi tạo logic');
      c.equal([s.transitionCount, s.completedCycles, s.cycleProgress, s.transitionId, s.revision, s.transitionLog], [0, 0, 0, 0, 0, []], 'Không có sự kiện giả');
      c.equal(s.output, { northSouth: 'green', eastWest: 'red' }, 'Output ban đầu');
      c.notRun('Cần kiểm bốn trụ, nhãn/vạch và hiển thị ban đầu trên trình duyệt thật.'); simulator.dispose();
    });
  add('F04', ['FR-006'], 'Đếm mọi tín hiệu', 'user t,t,n,t,e,n,r', 'q0;7 transitions;0 cycles;previous=q4;last=r', c => {
    const { simulator, snapshot } = makeSimulation();
    for (const symbol of 'ttntenr') simulator.dispatch(symbol);
    const s = snapshot(); c.equal([s.currentState, s.transitionCount, s.completedCycles, s.previousState, s.lastInput], ['q0', 7, 0, 'q4', 'r'], 'Kết quả 7 tín hiệu');
    c.equal(s.transitionLog.map(e => e.input), ['t','t','n','t','e','n','r'], 'Đủ cả self-loop'); simulator.dispose();
  });
  add('F05', ['FR-006'], 'Chu kỳ automatic đủ bốn bước', '8 expiry; manual chen; bắt đầu q2/q3; nhiều r',
    '2 cycles; manual phá progress; đoạn đầu thiếu không tính; r không tăng cycles', c => {
      let { simulator, clock, snapshot } = makeSimulation();
      simulator.start(); clock.advance(140000);
      c.equal([snapshot().transitionCount, snapshot().completedCycles, snapshot().currentState], [8,2,'q0'], 'Hai vòng 70s');
      simulator.reset(); simulator.reset(); c.equal(snapshot().completedCycles, 2, 'r không tính vòng'); simulator.dispose();
      ({ simulator, clock, snapshot } = makeSimulation()); simulator.start(); clock.advance(30000); simulator.next();
      c.equal(snapshot().cycleProgress, 0, 'Manual phá progress'); clock.advance(35000);
      c.equal(snapshot().completedCycles, 0, 'Vòng bị chen không tính'); clock.advance(70000);
      c.equal(snapshot().completedCycles, 1, 'Vòng mới đủ'); simulator.dispose();
      for (const prefix of ['tt','ttt']) {
        ({ simulator, clock, snapshot } = makeSimulation());
        for (const symbol of prefix) simulator.dispatch(symbol);
        simulator.start(); clock.advance(prefix === 'tt' ? 35000 : 5000);
        c.equal([snapshot().currentState, snapshot().completedCycles, snapshot().cycleProgress], ['q0',0,0], `Bắt đầu ${prefix}`);
        clock.advance(70000); c.equal(snapshot().completedCycles, 1, 'Đủ vòng tiếp theo'); simulator.dispose();
      }
    });
  add('F06', ['FR-007'], 'Ranh giới Start/expiry', 'Start;29.999s;30s', 'q0/0 chuyển trước hạn; q1/5000ms/1 automatic tại hạn', c => {
    const { simulator, clock, snapshot } = makeSimulation(); simulator.start(); clock.advance(29999);
    c.equal([snapshot().currentState,snapshot().transitionCount,snapshot().timer.remainingMs], ['q0',0,1], '29.999s'); clock.advance(1);
    c.equal([snapshot().currentState,snapshot().timer.remainingMs,snapshot().transitionCount,snapshot().transitionLog[0].source], ['q1',5000,1,'automatic'], '30s'); simulator.dispose();
  });
  add('F07', ['FR-007','NFR-007'], 'Start lặp 100 lần', 'start×100;30s', 'Một handle;đúng một automatic transition', c => {
    const { simulator, clock, snapshot } = makeSimulation(); for(let i=0;i<100;i+=1) simulator.start();
    c.equal(clock.activeCount(),1,'Một handle'); clock.advance(30000);
    c.equal([snapshot().transitionCount,snapshot().currentState,clock.peakCount()], [1,'q1',1], 'Không nhân timer'); simulator.dispose();
  });
  add('F08', ['FR-008'], 'Pause giữ remaining', 'Start;12s;Pause;60s', 'q0 paused,18000ms,0 transition', c => {
    const { simulator, clock, snapshot } = makeSimulation(); simulator.start(); clock.advance(12000); simulator.pause(); clock.advance(60000);
    c.equal([snapshot().currentState,snapshot().runStatus,snapshot().timer.remainingMs,snapshot().transitionCount,clock.activeCount()], ['q0','paused',18000,0,0], 'Giữ 18s'); simulator.dispose();
  });
  add('F09', ['FR-008'], 'Resume từ remaining', '12s/Pause/60s/Resume×2/18s', 'q1,5000ms; một handle;1 transition', c => {
    const { simulator, clock, snapshot } = makeSimulation(); simulator.start(); clock.advance(12000); simulator.pause(); clock.advance(60000);
    simulator.resume(); simulator.resume(); clock.advance(17999); c.equal(snapshot().currentState,'q0','Chưa expiry'); clock.advance(1);
    c.equal([snapshot().currentState,snapshot().timer.remainingMs,snapshot().transitionCount,clock.activeCount()], ['q1',5000,1,1], 'Resume đúng hạn'); simulator.dispose();
  });
  add('F10', ['FR-009'], 'Next trong mọi runStatus', 'q0 running còn10s; q1 paused; q4/q5; idle',
    'Nạp pha đích, giữ running hoặc paused; special self-loop suspended', c => {
      const { simulator, clock, snapshot } = makeSimulation(); simulator.start(); clock.advance(20000); simulator.next();
      c.equal([snapshot().currentState,snapshot().runStatus,snapshot().timer.remainingMs], ['q1','running',5000], 'Next khi running');
      simulator.pause(); simulator.next(); c.equal([snapshot().currentState,snapshot().runStatus,snapshot().timer.remainingMs], ['q2','paused',30000], 'Next paused');
      for(const [symbol,state] of [['n','q4'],['e','q5']]) {
        simulator.dispatch(symbol); const count=snapshot().transitionCount; simulator.next(); simulator.start(); simulator.resume();
        c.equal([snapshot().currentState,snapshot().runStatus,snapshot().timer.remainingMs,snapshot().transitionCount,clock.activeCount()], [state,'suspended',null,count+1,0], 'Self-loop đặc biệt');
      }
      simulator.dispose(); const other=makeSimulation(); other.simulator.next(); c.equal(other.snapshot().runStatus,'paused','Next từ idle'); other.simulator.dispose();
    });
  add('F11', ['FR-010'], 'Night và vòng đời blink', 'running→n;chờ;n;e;n;r',
    'q4 suspended;không auto t;n self-loop;q5/n→q4;r tắt blink', c => {
      const { simulator, clock, snapshot } = makeSimulation(); simulator.start(); simulator.night(); clock.advance(60000);
      c.equal([snapshot().currentState,snapshot().runStatus,snapshot().transitionCount,clock.activeCount()], ['q4','suspended',1,0], 'Night không chạy timer pha');
      c.equal(snapshot().output,{northSouth:'flashingYellow',eastWest:'flashingYellow'},'Hai cảnh báo vàng');
      simulator.night(); simulator.emergency(); simulator.night(); c.equal(snapshot().currentState,'q4','q5 nhận n');
      simulator.reset(); c.equal([snapshot().currentState,snapshot().transitionCount,snapshot().runStatus], ['q0',5,'paused'], 'Reset thoát Night');
      c.notRun('Cần quan sát blink đồng bộ 0,5s sáng/0,5s tắt, reduced motion và dừng ngay khi rời q4.'); simulator.dispose();
    });
  add('F12', ['FR-011'], 'Emergency từ sáu trạng thái', 'ε,t,tt,ttt,n,e rồi e;chờ;e',
    'q5 suspended;hai đỏ;không blink;self-loop ghi log', c => {
      for(const prefix of ['', 't','tt','ttt','n','e']) {
        const { simulator, clock, snapshot } = makeSimulation(); for(const symbol of prefix) simulator.dispatch(symbol);
        simulator.start(); simulator.emergency(); const count=snapshot().transitionCount; clock.advance(60000); simulator.emergency();
        c.equal([snapshot().currentState,snapshot().runStatus,snapshot().transitionCount,clock.activeCount()], ['q5','suspended',count+1,0], `Emergency từ ${prefix}`);
        c.equal(snapshot().output,{northSouth:'red',eastWest:'red'},'Output hai đỏ'); simulator.dispose();
      }
      c.notRun('Cần kiểm bốn trụ hiển thị đỏ và blink thực sự dừng trong trình duyệt.');
    });
  add('F13', ['FR-012'], 'Reset policy', 'Mọi q→r;chờ;Start với config20/4/25/3',
    'q0 paused20s;giữ cấu hình/log/counters;thêm đúng1 r;Start mới chạy', c => {
      for(const prefix of ['', 't','tt','ttt','n','e']) {
        const { simulator, clock, snapshot } = makeSimulation(); simulator.applyConfiguration({q0:20,q1:4,q2:25,q3:3});
        for(const symbol of prefix) simulator.dispatch(symbol); simulator.start(); const before=snapshot(); simulator.reset(); clock.advance(10000);
        const s=snapshot(); c.equal([s.currentState,s.runStatus,s.timer.remainingMs,s.transitionCount,s.completedCycles,s.cycleProgress], ['q0','paused',20000,before.transitionCount+1,before.completedCycles,0], `Reset từ ${prefix}`);
        c.equal(s.configuration,{q0:20,q1:4,q2:25,q3:3},'Giữ config'); c.equal(s.transitionLog.slice(0,-1),before.transitionLog,'Giữ log');
        c.equal(s.transitionLog.at(-1).input,'r','Một r thật'); simulator.start(); c.equal(snapshot().runStatus,'running','Start mới chạy'); simulator.dispose();
      }
    });
  add('F14', ['FR-013'], 'Miền cấu hình và áp dụng nguyên tử', '1,300;0,-1,301,1.5,rỗng,abc,NaN,Infinity;thiếu/thừa field',
    'Biên1/300 hợp lệ; mọi bộ sai bị từ chối toàn bộ, không mutation', c => {
      const { simulator, clock, snapshot } = makeSimulation(); simulator.start(); clock.elapse(345);
      for(const value of [0,-1,301,1.5,'','abc',NaN,Infinity,null,true]) {
        const before=snapshot(); const result=simulator.applyConfiguration({q0:20,q1:value,q2:25,q3:3});
        c.equal([result.valid,Boolean(result.errors.q1)], [false,true], `Giá trị ${value}`); c.equal(snapshot(),before,'Không mutation');
      }
      for(const input of [null,[],{}, {q0:1,q1:1,q2:1,q3:1,q4:1}]) c.equal(validateConfiguration(input).valid,false,'Schema sai');
      for(const value of [1,300]) c.equal(simulator.applyConfiguration({q0:value,q1:value,q2:value,q3:value}).valid,true,'Biên hợp lệ'); simulator.dispose();
    });
  add('F15', ['FR-013'], 'Apply/Defaults', 'q2 running→20/4/25/3→Defaults; q4',
    'q2 paused25s rồi30s;không transition;q4/q5 suspended', c => {
      const { simulator, snapshot } = makeSimulation(); simulator.next(); simulator.next(); simulator.start(); const count=snapshot().transitionCount;
      simulator.applyConfiguration({q0:20,q1:4,q2:25,q3:3});
      c.equal([snapshot().currentState,snapshot().runStatus,snapshot().timer.remainingMs,snapshot().transitionCount], ['q2','paused',25000,count], 'Apply');
      simulator.restoreDefaults(); c.equal([snapshot().timer.remainingMs,snapshot().configuration,snapshot().transitionCount], [30000,{q0:30,q1:5,q2:30,q3:5},count], 'Defaults');
      simulator.night(); simulator.applyConfiguration({q0:20,q1:4,q2:25,q3:3}); simulator.restoreDefaults();
      c.equal([snapshot().currentState,snapshot().runStatus,snapshot().timer.remainingMs,snapshot().transitionCount], ['q4','suspended',null,count+1], 'q4 giữ suspended');
      simulator.emergency(); simulator.applyConfiguration({q0:20,q1:4,q2:25,q3:3}); simulator.restoreDefaults();
      c.equal([snapshot().currentState,snapshot().runStatus,snapshot().timer.remainingMs,snapshot().transitionCount], ['q5','suspended',null,count+2], 'q5 giữ suspended'); simulator.dispose();
    });
  add('F16', ['FR-014'], 'Clock trễ và countdown', 'Callback trễ2.5s;100s', '27.5s/ceil28;đúng1 t;nạp pha mới;không catch-up', c => {
    const { simulator, clock, snapshot } = makeSimulation(); simulator.start(); clock.elapse(2500); clock.runNextLate();
    c.equal([snapshot().timer.remainingMs,snapshot().timer.displaySeconds], [27500,28], 'Elapsed và ceil');
    clock.elapse(100000); clock.runNextLate(); c.equal([snapshot().currentState,snapshot().transitionCount,snapshot().timer.remainingMs], ['q1',1,5000], 'Không bù nhiều pha');
    simulator.dispose();
    if (verifyF16DOM) verifyF16DOM(c);
    else c.notRun('Cần kiểm countdown hiển thị 28 và không âm trên DOM thật.');
  });
  add('F17', ['FR-014','NFR-007'], 'Callback cũ và cả hai thứ tự ranh giới', 'n/e/r/Next/Apply/Pause trước callback;expiry trước Pause',
    'Callback cũ vô hiệu;Resume0ms đúng1 expiry;Pause sau expiry áp dụng pha mới', c => {
      for(const action of ['night','emergency','reset','next','applyConfiguration','pause']) {
        const { simulator, clock, snapshot } = makeSimulation(); simulator.start(); const stale=clock.capture(); clock.elapse(30000);
        if(action==='applyConfiguration') simulator.applyConfiguration({q0:20,q1:4,q2:25,q3:3}); else simulator[action]();
        const before=snapshot(); stale(); c.equal(snapshot(),before,`${action}: callback cũ bị loại`);
        if(action==='pause') { simulator.resume(); stale(); c.equal([snapshot().currentState,snapshot().transitionCount,clock.activeCount()], ['q1',1,1], 'Resume ở0ms'); }
        simulator.dispose();
      }
      const { simulator, clock, snapshot } = makeSimulation(); simulator.start(); clock.advance(30000); simulator.pause();
      c.equal([snapshot().currentState,snapshot().runStatus,snapshot().timer.remainingMs,snapshot().transitionCount], ['q1','paused',5000,1], 'Expiry trước Pause'); simulator.dispose();
    });
  add('F18', ['FR-014'], 'Chính sách tab hidden/visible', '12s→hidden→60s→visible→Resume', 'q0 paused18s;visible không tự chạy', c => {
    const { simulator, clock, snapshot } = makeSimulation(); simulator.start(); clock.advance(12000); simulator.handleVisibility(true); clock.advance(60000); simulator.handleVisibility(false);
    c.equal([snapshot().currentState,snapshot().runStatus,snapshot().timer.remainingMs,snapshot().transitionCount], ['q0','paused',18000,0], 'Chính sách visibility');
    simulator.resume(); clock.advance(18000); c.equal(snapshot().currentState,'q1','Resume thủ công');
    c.notRun('Cần đổi tab thật để kiểm document.visibilityState/event của trình duyệt.'); simulator.dispose();
  });
  add('F26', ['FR-026'], 'Nhật ký thật', 'n,n,t,e,e,r;Start/Pause/Resume;input sai', '6 events đúng tuple/ID/source/time/revision;Not Checked;không log lệnh timer/lỗi', c => {
    const { simulator, snapshot } = makeSimulation(); for(const symbol of 'nnteer') simulator.dispatch(symbol);
    simulator.start(); simulator.pause(); simulator.resume(); const before=snapshot();
    c.throws(()=>simulator.dispatch('x'),'INVALID_SYMBOL','Input sai'); c.equal(snapshot(),before,'Lỗi không mutation');
    const log=snapshot().transitionLog;
    c.equal(log.map(e=>[e.id,e.from,e.input,e.to,e.source]), [[1,'q0','n','q4','user'],[2,'q4','n','q4','user'],[3,'q4','t','q4','user'],[4,'q4','e','q5','user'],[5,'q5','e','q5','user'],[6,'q5','r','q0','user']], 'Đủ sáu tuple độc lập');
    c.equal(log.every(e=>e.consistency.status==='Not Checked' && e.consistency.checkedRevision===null),true,'Chưa tự đánh Consistent');
    c.equal(log.map(e=>e.revision),[1,2,3,4,5,6],'Revision sự kiện');
    c.equal(log.every(e=>e.expression===`δ(${e.from}, ${e.input}) = ${e.to}` && !Number.isNaN(Date.parse(e.timestampISO))),true,'Expression và ISO timestamp'); simulator.dispose();
  });
  add('Z05',['FR-006','FR-013'],'Giữ progress qua Pause/Apply/Defaults', 'automatic q0→q1;Pause/Resume/Apply/Defaults;hết vòng',
    'progress giữ1;completedCycles=1', c=>{
      const {simulator,clock,snapshot}=makeSimulation(); simulator.start(); clock.advance(30000); simulator.pause(); simulator.resume(); simulator.applyConfiguration({q0:20,q1:4,q2:25,q3:3}); simulator.restoreDefaults();
      c.equal(snapshot().cycleProgress,1,'Giữ progress'); simulator.resume(); clock.advance(40000); c.equal(snapshot().completedCycles,1,'Vòng đủ'); simulator.dispose();
    });
  add('Z06',['FR-026','NFR-007'],'Log500, snapshot bất biến và dispose', '510 r;thử mutation;sau dispose gọi callback cũ',
    '500 log ID11..510;counters510;snapshot frozen;callback vô hiệu', c=>{
      const {simulator,clock,snapshot}=makeSimulation(); for(let i=0;i<510;i+=1) simulator.reset();
      const s=snapshot(); c.equal([s.transitionCount,s.transitionLog.length,s.transitionLog[0].id,s.transitionLog.at(-1).id],[510,500,11,510],'Log bounded, ID không lặp');
      for(const value of [s,s.configuration,s.timer,s.output,s.safety,s.safety.violations,s.transitionLog,s.transitionLog[0],s.transitionLog[0].consistency]) c.equal(Object.isFrozen(value),true,'Snapshot frozen');
      c.equal(Reflect.set(s.configuration,'q0',99),false,'Không ghi config'); simulator.start(); const stale=clock.capture(); simulator.dispose(); const before=snapshot(); clock.elapse(100000); stale();
      c.equal(snapshot(),before,'Callback sau dispose'); c.equal(clock.activeCount(),0,'Dispose hủy handle');
    });
  return cases;
}
