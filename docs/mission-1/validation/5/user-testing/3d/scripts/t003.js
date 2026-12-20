const {open,OUT}=require('./lib');const fs=require('fs');
(async()=>{const h=await open();const p=h.page;const R={};
await p.waitForTimeout(1500);
R.initialRequests=[...h.reqs];R.viewChunkBefore3d=h.reqs.filter(u=>/assets\/view-/.test(u));
// selection preservation: select toilet, 3D, 2D
await p.click('[data-testid=obj-starter-counter]');await p.waitForTimeout(200);
const before=await h.objs();await h.shot('003-01-2d-counter-selected.png');
const n0=h.reqs.length;await h.to3d();R.requestsOnFirst3d=h.reqs.slice(n0);
R.threeStatus=await p.$eval('[data-testid=three-status]',e=>({visible:!!e.offsetParent,text:e.textContent}));
// view-only: control states
R.controls3d=await p.$$eval('#app button, #app input',els=>els.filter(e=>e.offsetParent).map(e=>(e.dataset.testid||e.type)+':'+(e.disabled||e.readOnly?'off':'ON')));
// try editing keys in 3D orbit
await p.locator('[data-testid=three-canvas]').click({position:{x:300,y:300}});await p.waitForTimeout(200);
for(const k of ['Delete','Backspace','r','R','ArrowLeft','ArrowUp','Control+z','Meta+z','Control+y'])await p.keyboard.press(k);
await p.waitForTimeout(200);
// in walk mode arrows move walker - make sure they don't nudge objects
const walkWasOff=await p.getAttribute('[data-testid=walk-toggle]','aria-pressed');
await h.click('walk-toggle');await p.waitForTimeout(300);
await h.hold('ArrowUp',600);await h.hold('ArrowLeft',400);for(const k of ['Delete','r'])await p.keyboard.press(k);
R.walkAfterArrows=await h.cam();
await h.shot('003-02-3d-view-only.png');
// try clicking an object in 3D does not select/edit: click on canvas centre then drag
await p.keyboard.press('Escape');await p.waitForTimeout(200);
await h.click('mode-2d');await p.waitForTimeout(400);
const after=await h.objs();R.objsBefore=before;R.layoutUnchanged=JSON.stringify(before.map(({sel,...o})=>o))===JSON.stringify(after.map(({sel,...o})=>o));
R.selectionAfter=after.filter(o=>o.sel==='true').map(o=>o.id);R.undoEnabledAfter=!(await p.isDisabled('[data-testid=btn-undo]'));
await h.shot('003-03-2d-returned-selection.png');
// control: does phase switch in 2D clear selection?
await h.click('phase-before');await p.waitForTimeout(200);await h.click('phase-after');await p.waitForTimeout(200);
R.selectionAfter2dPhaseRoundTrip=(await h.objs()).filter(o=>o.sel==='true').map(o=>o.id);
// toggle 10 times
h.errors.length=0;const nReq=h.reqs.length;
for(let i=0;i<10;i++){await h.click('mode-3d');await p.waitForSelector('[data-testid=three-canvas]',{state:'visible'});await p.waitForTimeout(300);
  if(i===4){await h.click('walk-toggle');await p.waitForTimeout(200);}
  await h.click('mode-2d');await p.waitForSelector('[data-testid=plan-svg]',{state:'visible'});await p.waitForTimeout(200);}
R.toggleErrors=[...h.errors];R.canvasCount=await p.$$eval('canvas',c=>c.length);R.viewChunkRequestsDuringToggles=h.reqs.slice(nReq).filter(u=>/view-/.test(u)).length;
await h.to3d();R.finalCv=await h.cv();R.walkPressedAfterToggles=await p.getAttribute('[data-testid=walk-toggle]','aria-pressed');
await h.shot('003-04-after-10-toggles-3d.png');
R.allConsole=h.log;R.allErrors=h.errors;
fs.writeFileSync(OUT+'003-results.json',JSON.stringify(R,null,1));console.log(JSON.stringify(R,null,1));await h.browser.close();})();
