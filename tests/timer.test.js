import { createTimer } from '../js/timer.js';
import { createFakeClock } from './fake-clock.js';

export function createTimerTests() {
  function test(id, description, input, expected, execute) {
    return { id, phase: 3, group: 'Phase 3 · Bổ sung', requirementIds: ['FR-014'], description, input, expected, execute };
  }
  return [
    test('Z01', 'Timer: elapsed, Start lặp, Pause/Resume', '30s; Start×100; 12s/Pause/60s/Resume/18s',
      'Một handle; pause18s; expiry đúng một lần', c => {
        const clock = createFakeClock(); let expiries = 0;
        const timer = createTimer({ durationMs: 30000, ...clock, onExpire: () => { expiries += 1; } });
        for (let i = 0; i < 100; i += 1) timer.start();
        c.equal(clock.activeCount(), 1, 'Một handle');
        clock.advance(12000); timer.pause(); clock.advance(60000);
        c.equal(timer.getSnapshot().remainingMs, 18000, 'Pause giữ18s');
        timer.resume(); timer.resume(); clock.advance(17999);
        c.equal(expiries, 0, 'Chưa hết'); clock.advance(1);
        c.equal([expiries, timer.getSnapshot().remainingMs, clock.activeCount(), clock.peakCount()], [1, 0, 0, 1], 'Expiry một lần');
        timer.start(); clock.advance(30000); c.equal(expiries, 1, 'Không phát lại expiry khi chưa reload');
        timer.dispose();
      }),
    test('Z02', 'Timer: callback trễ và không catch-up', 'Callback đầu trễ 2.5s; sau đó 100s',
      '27.5s/ceil28; một expiry; không âm', c => {
        const clock = createFakeClock(); let expiries = 0; const ticks = [];
        const timer = createTimer({ durationMs: 30000, ...clock, onTick: s => ticks.push(s.remainingMs), onExpire: () => { expiries += 1; } });
        timer.start(); clock.elapse(2500); clock.runNextLate();
        c.equal([timer.getSnapshot().remainingMs, timer.getSnapshot().displaySeconds, ticks], [27500, 28, [27500]], 'Đo elapsed');
        clock.elapse(100000); clock.runNextLate();
        c.equal([expiries, timer.getSnapshot().remainingMs, clock.activeCount()], [1, 0, 0], 'Clamp và không catch-up');
        timer.dispose();
      }),
    test('Z03', 'Timer: generation và Dispose', 'Callback cũ sau pause/reload/suspend/dispose',
      'Callback cũ không đổi snapshot; dispose không còn handle', c => {
        for (const action of ['pause', 'reload', 'suspend', 'dispose']) {
          const clock = createFakeClock(); let expiries = 0;
          const timer = createTimer({ durationMs: 1000, ...clock, onExpire: () => { expiries += 1; } });
          timer.start(); const stale = clock.capture(); clock.elapse(1000);
          if (action === 'reload') timer.reload(2000); else timer[action]();
          const before = timer.getSnapshot(); stale();
          c.equal(timer.getSnapshot(), before, `${action}: snapshot không đổi`);
          c.equal([expiries, clock.activeCount()], [0, 0], `${action}: không expiry/handle`);
          timer.dispose();
        }
      }),
    test('Z04', 'Timer: Pause ở 0ms và miền duration', 'Pause trước callback tại1000ms, Resume; duration sai',
      'Resume expiry đúng một; dữ liệu sai không đổi timer', c => {
        const clock = createFakeClock(); let expiries = 0;
        const timer = createTimer({ durationMs: 1000, ...clock, onExpire: () => { expiries += 1; } });
        timer.start(); const stale = clock.capture(); clock.elapse(1000); timer.pause();
        c.equal([timer.getSnapshot().remainingMs, expiries], [0, 0], 'Pause trước expiry');
        timer.resume(); timer.resume(); stale();
        c.equal([expiries, clock.activeCount()], [1, 0], 'Resume expiry duy nhất');
        const before = timer.getSnapshot();
        for (const bad of [0, -1, NaN, Infinity, '1000', null]) c.throws(() => timer.reload(bad), 'RangeError', 'Duration sai');
        c.equal(timer.getSnapshot(), before, 'Không mutation khi reload sai'); timer.dispose();
        c.throws(() => timer.start(), 'Error', 'Không khởi động sau dispose');
        const shortClock = createFakeClock();
        const shortTimer = createTimer({ durationMs: 1050, ...shortClock });
        shortTimer.start(); c.equal(shortClock.delays(), [100], 'Đánh thức tối đa100ms');
        shortClock.advance(1000); c.equal(shortClock.delays(), [50], 'Rút ngắn lịch gần hết pha');
        shortClock.advance(50); c.equal(shortTimer.getSnapshot().remainingMs, 0, 'Hết đúng1050ms'); shortTimer.dispose();
      }),
  ];
}
