import { mountSimulation, bindVisibility } from '../js/main.js';
import { createSimulator } from '../js/simulator.js';
import { createFakeClock } from './fake-clock.js';
import * as runner from '../js/testing.js';

// Dùng cùng HTML dự án và composition root thật cho F16, Z07, Z08.
export function withSimulationDOM(c, createRoot, execute) {
  if (!createRoot) { c.notRun('Cần DOM trình duyệt thật; runtime dòng lệnh không chạy assertion DOM.'); return; }
  const root = createRoot();
  const clock = createFakeClock();
  const simulator = createSimulator({ timing: clock });
  let app;
  try { app = mountSimulation(root, { simulator }); execute(c, root, simulator, clock, app); }
  finally { if (app) app.dispose(); else simulator.dispose(); root.remove(); }
}

// Bổ sung assertion vào chính F16, không tạo Test ID hoặc countdown thay thế.
export function verifyF16Countdown(c, { createRoot = null } = {}) {
  if (!createRoot) {
    c.notRun('Cần kiểm countdown hiển thị 28 và không âm trên DOM thật.');
    return;
  }
  for (const scenario of ['expiry-boundary', 'long-delay']) {
    withSimulationDOM(c, createRoot, (_context, root, simulator, clock) => {
      const observations = [];
      function readCountdown(stage) {
        const text = root.querySelector('[data-value="remaining"]').textContent;
        observations.push({ stage, text });
        return text;
      }
      const initial = simulator.getSnapshot();
      c.equal([initial.currentState, initial.timer.durationMs, initial.timer.remainingMs, readCountdown('initial')],
        ['q0', 30000, 30000, '30'], `${scenario}: q0 mặc định trên HTML thật`);
      simulator.start();
      clock.elapse(2500);
      clock.runNextLate();
      c.equal(simulator.getSnapshot().timer.remainingMs, 27500, `${scenario}: remainingMs sau callback trễ 2500ms`);
      c.equal(readCountdown('late-2500ms'), '28', `${scenario}: Remaining Time trên DOM bằng28`);

      if (scenario === 'expiry-boundary') {
        clock.elapse(27499);
        clock.runNextLate();
        c.equal([simulator.getSnapshot().timer.remainingMs, readCountdown('before-expiry'), simulator.getSnapshot().transitionCount],
          [1, '1', 0], 'DOM trước expiry: còn1ms, hiển thị1');
        clock.elapse(1);
        // Pause chốt đúng0ms trước callback để kiểm cả chữ0 qua renderer thật.
        simulator.pause();
        c.equal([simulator.getSnapshot().timer.remainingMs, readCountdown('zero-boundary'), simulator.getSnapshot().transitionCount],
          [0, '0', 0], 'DOM tại ranh giới0ms: không âm, chưa transition');
        simulator.resume();
      } else {
        clock.elapse(100000);
        c.equal([simulator.getSnapshot().timer.remainingMs, simulator.getSnapshot().transitionCount],
          [0, 0], 'Trễ dài trước callback: clamp0, chưa transition');
        readCountdown('overdue-before-callback');
        clock.runNextLate();
      }

      const final = simulator.getSnapshot();
      c.equal([final.currentState, final.runStatus, final.timer.remainingMs, readCountdown('after-expiry'), final.transitionCount, clock.activeCount()],
        ['q1', 'running', 5000, '5', 1, 1], `${scenario}: expiry nạp q1, DOM5, chỉ một chuyển và một handle`);
      c.equal(final.transitionLog.map(event => [event.from, event.input, event.to, event.source]),
        [['q0', 't', 'q1', 'automatic']], `${scenario}: đúng một automatic t, không catch-up`);
      c.equal(observations.map(({ stage, text }) => ({ stage, nonNegative: /^\d+$/.test(text) && Number(text) >= 0 })),
        observations.map(({ stage }) => ({ stage, nonNegative: true })), `${scenario}: các giá trị DOM quan sát đều là số không âm`);
    });
  }
}

// createRoot được runner trình duyệt cung cấp từ HTML thật. Không dựng fake DOM.
export function createIntegrationTests({ createRoot = null } = {}) {
  function domTest(id, requirementIds, description, input, expected, execute) {
    return { id, phase: 3, group: 'Phase 3 · Bổ sung', requirementIds, description, input, expected,
      execute(c) {
        withSimulationDOM(c, createRoot, execute);
      },
    };
  }
  return [
    domTest('Z07', ['FR-005','FR-010','FR-011','FR-014'], 'DOM thật: sáu output, nhãn, countdown',
      'HTML thật; q0,t,t,t,n,e,r; callback trễ2.5s',
      '4 trụ/12 bóng; output từng trục theo oracle literal; hiển thị28; r dừng blink', (c, root, simulator, clock) => {
        c.equal(root.querySelectorAll('[data-signal-axis]').length, 4, 'Bốn trụ');
        c.equal(root.querySelectorAll('[data-bulb]').length, 12, 'Mười hai bóng');
        const outputs = [ ['','green','red'], ['t','yellow','red'], ['t','red','green'], ['t','red','yellow'], ['n','flashingYellow','flashingYellow'], ['e','red','red'], ['r','green','red'] ];
        for (const [symbol, northSouth, eastWest] of outputs) {
          if (symbol) simulator.dispatch(symbol);
          c.equal([...root.querySelectorAll('[data-signal-axis]')].map(s => s.dataset.output), [northSouth,northSouth,eastWest,eastWest], `λ sau ${symbol || 'khởi tạo'}`);
          c.equal(root.dataset.revision, String(simulator.getSnapshot().revision), 'Cùng revision');
          c.equal(root.querySelector('[data-value="safety"]').textContent, 'Đạt bất biến màu đèn', 'Nhãn model safety');
        }
        c.equal(root.querySelectorAll('[data-output="flashingYellow"]').length, 0, 'Không còn marker blink sau r');
        simulator.start(); clock.elapse(2500); clock.runNextLate();
        c.equal(root.querySelector('[data-value="remaining"]').textContent, '28', 'Countdown DOM ceil');
        c.equal(root.querySelector('[data-value="runStatus"]').textContent, 'running', 'Trạng thái DOM');
      }),
    domTest('Z08', ['FR-007','FR-008','FR-009','FR-010','FR-011','FR-012','FR-013','FR-026'], 'DOM thật: nút, form, lỗi và log',
      'Click Start/Pause/Resume/Next/Night/Emergency/Reset; Apply sai/đúng; Defaults',
      'Disabled đúng; lỗi nguyên tử; log thật/Not Checked; config20/4/25/3 rồi defaults', (c, root, simulator, clock) => {
        const button = name => root.querySelector(`[data-command="${name}"]`);
        const status = () => simulator.getSnapshot().runStatus;
        c.equal([button('start').disabled,button('pause').disabled,button('resume').disabled], [false,true,true], 'Idle disabled');
        button('start').click(); clock.advance(12000); button('pause').click();
        c.equal([status(),root.querySelector('[data-value="remaining"]').textContent], ['paused','18'], 'Click Pause');
        button('resume').click(); c.equal(status(),'running','Click Resume');
        button('next').click(); c.equal(simulator.getSnapshot().currentState,'q1','Click Next');
        button('night').click(); c.equal([status(),button('start').disabled,button('resume').disabled],['suspended',true,true],'Night disabled');
        button('emergency').click(); c.equal(simulator.getSnapshot().currentState,'q5','Click Emergency');
        button('night').click(); c.equal(simulator.getSnapshot().currentState,'q4','q5 nhận n từ UI');
        button('reset').click(); c.equal([simulator.getSnapshot().currentState,status()],['q0','paused'],'Click Reset');
        c.equal(root.querySelectorAll('[data-log-body] tr').length,5,'Năm transition thực');
        c.equal([...root.querySelectorAll('[data-log-body] tr')].map(row=>row.lastElementChild.textContent),Array(5).fill('Not Checked'),'Không tự kết luận consistency');
        const form=root.querySelector('form'); const q1=form.querySelector('[name="q1"]');
        const before=simulator.getSnapshot(); q1.value=''; form.requestSubmit();
        c.equal(simulator.getSnapshot(),before,'Rỗng không mutation');
        c.equal(q1.getAttribute('aria-invalid'),'true','Lỗi tại trường');
        c.equal(root.querySelector('[data-error="q1"]').textContent,'Nhập số nguyên từ 1 đến 300 giây.','Nội dung lỗi');
        for(const [name,value] of Object.entries({q0:20,q1:4,q2:25,q3:3})) form.querySelector(`[name="${name}"]`).value=String(value);
        form.requestSubmit(); c.equal([simulator.getSnapshot().configuration,simulator.getSnapshot().timer.remainingMs],[{q0:20,q1:4,q2:25,q3:3},20000],'Apply nguyên tử');
        root.querySelector('[data-defaults]').click();
        c.equal([...form.querySelectorAll('input')].map(field=>field.value),['30','5','30','5'],'Defaults hiển thị');
        c.equal(simulator.getSnapshot().transitionCount,5,'Config không tạo transition');
      }),
    { id:'Z09',phase:3,group:'Phase 3 · Bổ sung',requirementIds:['FR-014'],description:'Visibility adapter và cleanup (event target giả lập)',
      input:'hidden ở12s;visible sau60s;unsubscribe',expected:'Pause18s;visible không resume;gỡ listener',execute(c) {
        const listeners=new Set();
        const target={visibilityState:'visible',addEventListener:(_name,fn)=>listeners.add(fn),removeEventListener:(_name,fn)=>listeners.delete(fn)};
        const clock=createFakeClock(); const simulator=createSimulator({timing:clock});
        const unbind=bindVisibility(simulator,target); simulator.start(); clock.advance(12000);
        target.visibilityState='hidden'; for(const fn of listeners) fn(); clock.advance(60000);
        target.visibilityState='visible'; for(const fn of listeners) fn();
        c.equal([simulator.getSnapshot().runStatus,simulator.getSnapshot().timer.remainingMs],['paused',18000],'Adapter giữ18s');
        unbind(); c.equal(listeners.size,0,'Gỡ listener'); simulator.dispose();
      } },
    { id:'Z10',phase:3,group:'Phase 3 · Bổ sung',requirementIds:['NFR-004'],description:'Runner giữ Not Run cho assertion bắt buộc còn thiếu',
      input:'Pass+pending;Fail+pending;chỉ pending;không assertion',expected:'Not Run,Fail,Not Run,Fail;2 executed,2 Not Run,rate0%',execute(c) {
        const definitions=[
          x=>{x.equal(1,1,'logic');x.notRun('DOM');},
          x=>{x.equal(1,2,'sai');x.notRun('DOM');},x=>x.notRun('DOM'),()=>{},
        ].map((execute,index)=>({id:`internal-${index}`,execute}));
        const results=runner.runAllTests(definitions);
        c.equal(results.map(item=>item.status),['Not Run','Fail','Not Run','Fail'],'Không Pass ca thiếu');
        c.equal(runner.summarizeResults(results),{total:4,executed:2,passed:0,failed:2,notRun:2,passRate:0},'Mẫu số ca đầy đủ');
        c.equal(results[0].actual[0].pass,true,'Giữ assertion logic đã chạy');
      } },
  ];
}
