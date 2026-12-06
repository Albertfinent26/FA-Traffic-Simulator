import { DFA } from '../js/automata.js';
import { verifySnapshotDOM } from '../js/consistency.js';
import { verifyValidationDOM } from '../js/validator-ui.js';
import { withValidatorDOM } from './validator-dom.test.js';
import { transitionFixtures, outputFixtures, reachabilityWitnesses } from './fixtures.js';

// Expected giữ nguyên PLAN §4; NF đo ngoài runner không được tự đổi thành Pass.
export function createSystemTests({createRoot=null}={}) {
  const cases=[];
  const add=(id,description,input,expected,execute)=>cases.push({id,phase:7,group:'Phase 7 · Chính thức',description,input,expected,execute});
  add('P07','Consistency','Snapshot/DOM sau từng chuyển trong miền','Đèn, graph, bảng, info và log cùng q/tuple/revision; stale DOM bị phát hiện khi test cố tình sửa fixture',c=>withValidatorDOM(c,createRoot,(c,root,app)=>{
    const live=root.querySelector('#simulation-app'),val=root.querySelector('#validator-app');
    for(const [,from,input,to] of transitionFixtures){
      app.simulator.reset();for(const a of reachabilityWitnesses[from])app.simulator.dispatch(a);
      app.simulator.dispatch(input);const s=app.simulator.getSnapshot();
      c.equal(s.currentState,to,'Đích oracle');c.equal(s.output,outputFixtures.find(row=>row[1]===to)[2],'Màu oracle');
      c.equal(verifySnapshotDOM(live,s).status,'Consistent',`${from}/${input}/${to}: 5 view + styles + log`);
      const before=app.simulator.getSnapshot();app.validator.setInput(reachabilityWitnesses[from]+input);app.validator.validate();
      c.equal(verifyValidationDOM(val,app.validator.getSnapshot(),app.validator).status,'Consistent','Phiên nhận dạng DOM');
      c.equal(app.simulator.getSnapshot(),before,'Không ghi đè live');
    }
    for(const view of ['traffic','graph','table','info','log']){
      live.querySelector(`[data-view=${view}]`).dataset.revision='-1';
      c.equal(verifySnapshotDOM(live,app.simulator.getSnapshot()).status,'Inconsistent',`Phát hiện stale ${view}`);
      app.refresh();c.equal(verifySnapshotDOM(live,app.simulator.getSnapshot()).status,'Consistent','Khôi phục cùng snapshot');
    }
    live.querySelector('[data-value=currentState]').textContent='q5';
    c.equal(verifySnapshotDOM(live,app.simulator.getSnapshot()).status,'Inconsistent','Nội dung sai dù revision đúng');
  }));
  const external=[
    ['NF01','Hiệu năng','100 thao tác, input10.000, 500 log, tab foreground máy ghi rõ','≥95 thao tác <100ms; Validate<1s; trace page≤100; không freeze; ghi số đo thật và cách đo'],
    ['NF02','Rà maintainability','Import graph, core, API, fixture','Không import vòng; một δ production; core không DOM/timer/storage; hàm tên Anh và thuật toán chú thích Việt'],
    ['NF04','Trình duyệt/đường dẫn','HTTP root và /FA-Traffic-Simulator/ trên Chrome/Firefox/Safari có sẵn','Smoke đúng, asset không404, không backend/CDN bắt buộc; browser thiếu ghi Not Run'],
    ['NF05','Chạy bền','15 phút foreground1x, xen Pause/Resume/mode, 100 click nhanh','Không exception/Console error, không tăng handle, remaining không âm, log bounded; kết quả theo input thật'],
  ];
  for(const row of external)add(...row,c=>c.notRun('Ca hệ thống chạy ngoài HTML runner; xem TEST_REPORT §23 và tests/artifacts/phase7, không nạp kết quả lưu để ép Pass.'));
  add('NF03','Tính mở rộng','Review đổi duration/layout/thêm renderer trên bản thử','Không cần sửa δ/core để thực hiện ba thay đổi này; không commit mô hình thử vào bản chính',c=>withValidatorDOM(c,createRoot,(c,root,app,clock,liveClock)=>{
    const original=JSON.stringify(DFA),svg=root.querySelector('.dfa-graph');
    app.simulator.applyConfiguration({q0:20,q1:4,q2:25,q3:3});
    c.equal(app.simulator.getSnapshot().timer.remainingMs,20000,'Thời lượng tùy chỉnh');
    svg.style.minWidth='0';svg.style.width='480px';c.equal(Math.round(svg.getBoundingClientRect().width),480,'Thay layout trong fixture');
    const output=root.ownerDocument.createElement('output');root.append(output);
    const unsubscribe=app.simulator.subscribe(snapshot=>{output.textContent=snapshot.currentState;});
    app.simulator.start();liveClock.advance(20000);
    c.equal([app.simulator.getSnapshot().currentState,output.textContent],['q1','q1'],'Renderer thêm đọc snapshot sau expiry');
    c.equal(app.simulator.getSnapshot().timer.remainingMs,4000,'Duration pha kế tiếp');
    unsubscribe();app.simulator.emergency();c.equal(output.textContent,'q1','Gỡ listener renderer');
    c.equal(JSON.stringify(DFA),original,'Core/model không đổi');output.remove();
  }));
  return cases;
}
