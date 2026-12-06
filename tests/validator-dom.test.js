import { mountDashboard } from '../js/main.js';
import { createSimulator } from '../js/simulator.js';
import { createValidator } from '../js/validator.js';
import { verifyValidationDOM } from '../js/validator-ui.js';
import { bindPageLifecycle } from '../js/page-lifecycle.js';
import { createFakeClock } from './fake-clock.js';
import { recognitionFixtures, tnerTrace, tnerPath } from './validator-fixtures.js';
import { transitionFixtures, reachabilityWitnesses } from './fixtures.js';

export function withValidatorDOM(c, createRoot, execute) {
  if (!createRoot) { c.notRun('Cần HTML/CSS/SVG thật của dashboard trên trình duyệt.'); return; }
  const root = createRoot(), liveClock = createFakeClock(), clock = createFakeClock();
  const simulator = createSimulator({ timing: liveClock }), validator = createValidator(clock);
  let app;
  try { app = mountDashboard(root,{simulation:{simulator},validation:{validator}}); execute(c,root,app,clock,liveClock); }
  finally { if(app)app.dispose();else {simulator.dispose();validator.dispose();}root.remove(); }
}
export function createValidatorDOMTests({createRoot=null}={}) {
  const cases=[];
  const add=(id,description,input,expected,execute)=>cases.push({id,phase:5,group:`Phase 5 · ${id.startsWith('V')?'Bổ sung':'Chính thức'}`,requirementIds:['FR-021','FR-023','FR-024','FR-025'],description,input,expected,execute:c=>withValidatorDOM(c,createRoot,execute)});
  const region=root=>root.querySelector('#validator-app');
  const field=(root,name)=>region(root).querySelector(`[data-validation-value=${name}]`).textContent;
  const type=(root,value)=>{const input=region(root).querySelector('textarea');input.value=value;input.dispatchEvent(new root.ownerDocument.defaultView.Event('input',{bubbles:true}));};
  const click=(root,selector)=>region(root).querySelector(selector).click();
  add('F20','Mẫu và giới hạn UI','Các mẫu tttt/tner/ttn/nr/er/tttttttt; input 10.000 và 10.001 ký hiệu','Mẫu nạp đúng; 10.000 cho kiểm tra; 10.001 báo giới hạn, không gọi đó là Rejected hoặc bỏ bớt input',(c,root,{validator:v})=>{
    for(const sample of ['tttt','tner','ttn','nr','er','tttttttt','']){click(root,`[data-validation-example="${sample}"]`);c.equal(v.getSnapshot().input,sample,'Nạp đúng mẫu');c.equal(v.getSnapshot().result,null,'Mẫu không tự nhận dạng');}
    type(root,'t'.repeat(10000));click(root,'[type=submit]');c.equal([field(root,'length'),field(root,'final'),field(root,'result')],['10000','q0','Accepted'],'Cho phép10000');
    type(root,'t'.repeat(10001));click(root,'[type=submit]');c.equal(field(root,'result'),'Vượt giới hạn giao diện','Thông báo giới hạn');c.equal(region(root).querySelector('textarea').value.length,10001,'Không cắt input');c.equal(v.getResult().trace,[],'Không chạy vượt giới hạn');
  });
  add('F25','Trace và trạng thái giữa chuỗi','tner; ε; 10.000 t; đổi trang trace','tner 4 dòng/5 state; ε 0/1; 10.000 dòng dữ liệu/10.001 state, mỗi trang ≤100 dòng; không Accepted giữa chuỗi chỉ vì đi ngang q0',(c,root,{validator:v})=>{
    type(root,'tner');click(root,'[type=submit]');c.equal(v.getResult().trace,tnerTrace,'Trace oracle');c.equal(v.getResult().path,tnerPath,'Path oracle');c.equal(region(root).querySelectorAll('[data-validation-trace] tr').length,4,'Bốn dòng DOM');
    type(root,'');click(root,'[type=submit]');c.equal([field(root,'final'),field(root,'result'),region(root).querySelectorAll('[data-validation-trace] tr').length],['q0','Accepted',0],'ε không transition');c.equal(v.getResult().path,['q0'],'ε path');
    type(root,'t'.repeat(10000));click(root,'[type=submit]');c.equal([v.getSnapshot().traceLength,v.getSnapshot().pathLength],[10000,10001],'Đủ dữ liệu');
    const before=v.getSnapshot();click(root,'[data-page="trace:next"]');c.equal(v.getSnapshot(),before,'Phân trang không di chuyển DFA');c.equal([...region(root).querySelectorAll('[data-validation-trace] tr')].map(r=>Number(r.dataset.step)),Array.from({length:100},(_,i)=>101+i),'Trang2 đúng100 bước');
    c.equal(region(root).querySelector('[data-validation-path]').textContent.includes('[100]'),false,'Path cũng giới hạn100 state/trang');
    type(root,'ttttt');for(let i=0;i<4;i++)click(root,'[data-validation-command=step]');c.equal([field(root,'current'),field(root,'final'),v.getSnapshot().result],['q0','—',null],'Chưa Accepted giữa chuỗi');
  });
  add('I07','Cách ly validator/live','Live q2 running; validator tner/Reset/Auto; rồi e ở live','Validation không đổi live ngoài t tự động hợp lệ; live e không đổi validation trace/cursor; graph instance/ID không xung đột',(c,root,app,clock,liveClock)=>{
    const {simulator:s,validator:v}=app,live=root.querySelector('#simulation-app');s.next();s.next();s.start();live.querySelector('[data-node=q5]').dispatchEvent(new root.ownerDocument.defaultView.MouseEvent('click',{bubbles:true}));live.querySelector('[data-graph-mode=simplified]').click();
    const before=s.getSnapshot(),log=live.querySelector('[data-log-body]').innerHTML;
    type(root,'tner');click(root,'[type=submit]');click(root,'[data-validation-command=reset]');click(root,'[data-validation-command=auto]');clock.advance(1000);
    c.equal(s.getSnapshot(),before,'Validator không đổi live snapshot/timer/counters');c.equal(live.querySelector('[data-log-body]').innerHTML,log,'Log không đổi');c.equal([live.querySelector('[data-selected-info]').dataset.selectedState,live.querySelector('[data-view=graph]').dataset.graphView],['q5','simplified'],'Giữ selection/view live');
    const val=v.getResult(),cursor=v.getSnapshot().cursor;s.emergency();c.equal(v.getResult(),val,'Live e không đổi trace');c.equal(v.getSnapshot().cursor,cursor,'Live e không đổi cursor');clock.advance(1000);c.equal(v.getResult().trace,tnerTrace,'Auto validator độc lập');
    const markers=[...root.querySelectorAll('.dfa-graph marker')].map(n=>n.id);c.equal(markers.length,4,'Hai graph');c.equal(new Set(markers).size,4,'Marker không trùng');
    s.reset();s.start();v.reset();const stable=v.getSnapshot();liveClock.advance(30000);c.equal(s.getSnapshot().currentState,'q1','Timer live vẫn tự chạy');c.equal(v.getSnapshot(),stable,'Timer live không chạy validator');
  });
  add('V07','DOM kết quả và lỗi input','20 oracle; whitespace/newline/emoji; injection','Kết quả DOM đúng; invalid không partial; textContent không HTML; ký hiệu/vị trí Unicode đúng',(c,root,{validator:v})=>{
    for(const [input,state,status] of recognitionFixtures){type(root,input);click(root,'[type=submit]');c.equal([field(root,'final'),field(root,'result')],[state??'—',status],'DOM '+JSON.stringify(input));}
    type(root,'t😀 T\nε');click(root,'[type=submit]');c.equal([...region(root).querySelectorAll('[data-validation-errors] li')].map(n=>n.textContent),['Vị trí 2: "😀" · INVALID_SYMBOL','Vị trí 3: " " · INVALID_SYMBOL','Vị trí 4: "T" · INVALID_SYMBOL','Vị trí 5: "\\n" · INVALID_SYMBOL','Vị trí 6: "ε" · INVALID_SYMBOL'],'Lỗi DOM code point');
    type(root,'<img src=x onerror=alert(1)>');click(root,'[type=submit]');c.equal(region(root).querySelectorAll('img').length,0,'Không chèn HTML');c.equal(v.getResult().path,[],'Không partial invalid');
    type(root,'x'.repeat(10000));click(root,'[type=submit]');c.equal(region(root).querySelectorAll('[data-validation-errors] li').length,100,'Lỗi dài cũng phân trang');click(root,'[data-page="errors:next"]');c.equal(region(root).querySelector('[data-validation-errors] li').textContent.startsWith('Vị trí 101:'),true,'Trang lỗi2');
  });
  add('V08','24 tuple trên graph/bảng nhận dạng','Witness độc lập + từng ký hiệu; Complete/Simplified; styles','Đích/tuple từ oracle; một Active/Selected; styles thật; mode không đổi phiên',(c,root,{validator:v})=>{
    const val=region(root);c.equal([...val.querySelectorAll('[data-tuple]')].map(e=>e.dataset.tuple).sort(),transitionFixtures.map(([,f,a,t])=>`${f}/${a}/${t}`).sort(),'24 tuple SVG độc lập');
    for(const [,from,input,to] of transitionFixtures){v.setInput(reachabilityWitnesses[from]+input);v.validate();c.equal(val.querySelector('[data-node][data-active=true]').dataset.node,to,'Active oracle');c.equal(val.querySelector('[data-cell][data-last=true]').dataset.cell,`${from}/${input}`,'Ô oracle');c.equal(verifyValidationDOM(val,v.getSnapshot(),v).status,'Consistent','DOM/styles thật');}
    const before=v.getSnapshot();val.querySelector('[data-node=q5]').dispatchEvent(new root.ownerDocument.defaultView.FocusEvent('focus'));click(root,'[data-graph-mode=simplified]');c.equal(v.getSnapshot(),before,'Select/view không di chuyển cursor');c.equal(val.querySelectorAll('[data-tuple]').length,14,'Subset thật');
    const svg=val.querySelector('.dfa-graph'),css=root.ownerDocument.defaultView.getComputedStyle(svg);c.equal([css.display,svg.getBoundingClientRect().width>0],['block',true],'SVG hiển thị thực');
  });
  add('V09','Lifecycle adapter cả hai phiên','Persisted hide/show; nonpersisted dispose; stale callback','Pause/giữ cursor/session/view/DOM, không Resume; dispose hủy scheduler',(c,root,app,clock)=>{
    app.validator.setInput('tner');app.validator.auto();clock.advance(500);const stale=clock.capture();const target=new root.ownerDocument.defaultView.EventTarget();const unbind=bindPageLifecycle(app,target);
    const graph=region(root).querySelector('.dfa-graph');const fire=(name,persisted)=>{const e=new root.ownerDocument.defaultView.Event(name);Object.defineProperty(e,'persisted',{value:persisted});target.dispatchEvent(e);};
    fire('pagehide',true);const before=app.validator.getSnapshot();stale();clock.advance(60000);fire('pageshow',true);c.equal(app.validator.getSnapshot(),before,'Khôi phục không Auto');c.equal([before.status,before.cursor],['paused',1],'Pause cursor1');c.equal(region(root).querySelector('.dfa-graph')===graph,true,'Giữ instance graph');
    app.validator.auto();fire('pagehide',false);c.equal(clock.activeCount(),0,'Dispose không còn callback');unbind();
  });
  add('V10','Dữ liệu dài/render phân trang','Validate10000t, live500log; đo render, đổi trang','≤100 dòng DOM;10001 path dữ liệu; thời gian Validate<1giây trên máy đo',(c,root,app)=>{
    for(let i=0;i<500;i++)app.simulator.reset();type(root,'t'.repeat(10000));const start=performance.now();click(root,'[type=submit]');const duration=performance.now()-start;
    c.equal(duration<1000,true,`Validate+render ${duration.toFixed(2)}ms <1000ms (máy hiện tại)`);c.equal(region(root).querySelectorAll('[data-validation-trace] tr').length,100,'DOM100');c.equal(app.validator.getResult().path.length,10001,'Dữ liệu10001');c.equal(root.querySelectorAll('#simulation-app [data-log-body] tr').length,500,'Live500log giữ nguyên');
  });
  add('V11','Kiểm stale DOM của validator','Sửa revision/current/cell/styles rồi refresh','Phát hiện sai thực tế; refresh cùng snapshot khôi phục',(c,root,app)=>{
    const val=region(root);app.validator.setInput('tner');app.validator.validate();val.querySelector('[data-view=graph]').dataset.revision='-1';c.equal(verifyValidationDOM(val,app.validator.getSnapshot(),app.validator).status,'Inconsistent','Bắt stale revision');app.refresh();c.equal(verifyValidationDOM(val,app.validator.getSnapshot(),app.validator).status,'Consistent','Refresh không reset');
    const label=val.querySelector('.node-name');label.style.fill='#fff';c.equal(verifyValidationDOM(val,app.validator.getSnapshot(),app.validator).status,'Inconsistent','Bắt tên không đọc được');label.style.removeProperty('fill');
    val.querySelector('[data-validation-value=cursor]').textContent='999';c.equal(verifyValidationDOM(val,app.validator.getSnapshot(),app.validator).status,'Inconsistent','Bắt sai cursor');app.refresh();c.equal(verifyValidationDOM(val,app.validator.getSnapshot(),app.validator).status,'Consistent','Khôi phục DOM');
    val.querySelector('[data-validation-trace] tr td:nth-child(4)').textContent='q5';c.equal(verifyValidationDOM(val,app.validator.getSnapshot(),app.validator).status,'Inconsistent','Bắt sai nội dung trace dù revision đúng');app.refresh();
    val.querySelector('[data-validation-path]').textContent='q5';c.equal(verifyValidationDOM(val,app.validator.getSnapshot(),app.validator).status,'Inconsistent','Bắt sai path');app.refresh();
    val.querySelector('[data-tuple][data-last=true]').dataset.last='false';c.equal(verifyValidationDOM(val,app.validator.getSnapshot(),app.validator).status,'Inconsistent','Bắt mất highlight cạnh');
  });
  cases.push({id:'V12',phase:5,group:'Phase 5 · Bổ sung',requirementIds:['NFR-008'],description:'Screen reader vùng nhận dạng mới',input:'VoiceOver thật: nhãn input, lỗi Unicode, kết quả và Auto',expected:'Đọc được nội dung mới; Auto không thông báo mỗi bước; không mất focus bất ngờ',execute:c=>c.notRun('Cần xác nhận VoiceOver thật cho vùng validator mới; không dùng nghiệm thu vùng live Phase4 thay thế.')});
  return cases;
}
