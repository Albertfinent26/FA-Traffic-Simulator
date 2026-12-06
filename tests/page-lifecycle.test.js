import { bindPageLifecycle } from '../js/page-lifecycle.js';
import { verifySnapshotDOM } from '../js/consistency.js';
import { withSimulationDOM } from './integration.test.js';

// Test adapter bằng event giả lập; không coi đây là bằng chứng Back/Forward thực.
export function createPageLifecycleTests({ createRoot = null } = {}) {
  function test(id, description, input, expected, execute) {
    return { id, phase: 4, group: 'Phase 4 · Bổ sung', requirementIds: ['FR-014','FR-016','FR-020'],
      description, input, expected, execute: c => withSimulationDOM(c, createRoot, execute) };
  }
  return [
    test('Y10', 'Lifecycle adapter giữ phiên/DOM qua persisted hide/show',
      'HTML/CSS thật; fake clock; paused/running/q4/q5; năm hide/show mỗi trạng thái',
      'Giữ identity SVG/table/marker, selection/view/log/counters; running→paused, không auto Resume; một Next chỉ một event', (c, root, simulator, clock, app) => {
        const view = root.ownerDocument.defaultView;
        const target = new view.EventTarget();
        const release = bindPageLifecycle(app, target);
        const fire = name => target.dispatchEvent(new view.PageTransitionEvent(name, {persisted:true}));
        const svg = root.querySelector('.dfa-graph'), table = root.querySelector('.transition-table');
        const marker = svg.querySelector('marker').id;
        try {
          for (const state of ['paused','running','q4','q5']) {
            simulator.reset(); simulator.next();
            if (state==='running') {simulator.start();clock.advance(1200);}
            if (state==='q4') simulator.night();
            if (state==='q5') simulator.emergency();
            root.querySelector('[data-node="q2"]').dispatchEvent(new view.MouseEvent('click',{bubbles:true}));
            root.querySelector('[data-graph-mode="simplified"]').click();
            const before=simulator.getSnapshot();
            fire('pagehide');
            const hidden=simulator.getSnapshot();
            c.equal(hidden.runStatus, state==='running'?'paused':before.runStatus, `${state}: chính sách Pause`);
            c.equal([hidden.currentState,hidden.transitionLog,hidden.transitionCount,hidden.completedCycles,hidden.transitionId],
              [before.currentState,before.transitionLog,before.transitionCount,before.completedCycles,before.transitionId], `${state}: không tự phát DFA`);
            for (let i=0;i<5;i++) {clock.advance(60000);fire('pageshow');fire('pagehide');}
            fire('pageshow');
            c.equal(simulator.getSnapshot(),hidden,`${state}: giữ nguyên snapshot sau hide/show`);
            c.equal([root.querySelector('.dfa-graph')===svg,root.querySelector('.transition-table')===table,svg.querySelector('marker').id], [true,true,marker], `${state}: giữ instance DOM`);
            c.equal([root.querySelector('[data-selected-info]').dataset.selectedState,root.querySelector('[data-view="graph"]').dataset.graphView], ['q2','simplified'], `${state}: Selected/view giữ nguyên`);
            c.equal([root.querySelectorAll('.dfa-graph').length,root.querySelectorAll('.transition-table').length,clock.activeCount()], [1,1,0], `${state}: không nhân renderer/timer`);
            c.equal(verifySnapshotDOM(root,hidden).status,'Consistent',`${state}: DOM và computed styles sau trở lại`);
            root.querySelector('[data-command="next"]').click();
            c.equal(simulator.getSnapshot().transitionCount,before.transitionCount+1,`${state}: một nút chỉ một event`);
          }
        } finally {release();}
      }),
    test('Y11', 'Lifecycle cleanup chỉ khi document thực sự rời đi',
      'running; pagehide persisted=false; pageshow và dispose lặp; callback cũ',
      'Gỡ listener; dispose một lần; không timer/SVG/table còn sót; event muộn không remount', (c, root, simulator, clock, app) => {
        const view=root.ownerDocument.defaultView, target=new view.EventTarget();
        const listeners=new Map();
        const tracked={
          addEventListener(name,fn){listeners.set(name,fn);target.addEventListener(name,fn);},
          removeEventListener(name,fn){listeners.delete(name);target.removeEventListener(name,fn);},
        };
        let disposals=0;
        const release=bindPageLifecycle({...app,dispose(){disposals++;app.dispose();}},tracked);
        simulator.start();
        target.dispatchEvent(new view.PageTransitionEvent('pagehide',{persisted:false}));
        target.dispatchEvent(new view.PageTransitionEvent('pageshow',{persisted:true}));
        release();release();clock.advance(60000);
        c.equal([disposals,listeners.size,clock.activeCount()],[1,0,0],'Cleanup idempotent');
        c.equal([root.querySelectorAll('.dfa-graph').length,root.querySelectorAll('.transition-table').length],[0,0],'Dọn renderer khi không giữ document');
      }),
  ];
}
