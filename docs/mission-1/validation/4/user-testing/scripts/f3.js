const {open}=require('./lib.js');
(async()=>{const h=await open();const p=h.page;const L=(...a)=>console.log(...a);
const layer=()=>p.$$eval('[data-testid=plan-keep-clear]',ls=>ls.map(l=>({mode:l.dataset.mode,fill:getComputedStyle(l.querySelector('[data-testid^=keep-clear]')||l).fill,pe:getComputedStyle(l).pointerEvents,zones:[...l.querySelectorAll('[data-testid^="keep-clear"]')].map(z=>z.dataset.testid+' x'+z.dataset.x+' y'+z.dataset.y+' w'+z.dataset.w+' h'+z.dataset.h+' kind='+z.dataset.zoneKind+' part='+z.dataset.part+' intruded='+z.dataset.intruded)})));
await h.click('phase-after');
L('no-drag layer (starter):',JSON.stringify(await layer()),'issues',await h.issues());
await h.click('add-couch');await p.waitForTimeout(100);
// begin drag couch, hold
const bb=await p.locator('[data-testid=obj-couch-1]').boundingBox();const f=await h.xf();
let x=bb.x+bb.width/2,y=bb.y+bb.height/2;await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+5*f.s,y+5*f.s,{steps:5});await p.waitForTimeout(100);
L('mid-drag layer:',JSON.stringify(await layer(),null,1));await h.shot('furn003-1-mid-drag-all-zones.png');
// continue into window zone (couch cy 74 -> 30)
await p.mouse.move(x,y-44*f.s,{steps:8});await p.waitForTimeout(100);
L('mid-drag in window zone:',JSON.stringify((await layer()).map(l=>l.zones.filter(z=>z.includes('intruded=true')))));
await h.shot('furn003-2-mid-drag-window.png');
await p.mouse.up();await p.waitForTimeout(150);
let c=await h.obj('couch-1');L('couch after drop',JSON.stringify(c));L('issues',await h.issues());L('layer after drop',JSON.stringify(await layer()));
await h.shot('furn003-3-window-flagged.png');
// move couch away, check clears
await h.dragEl('[data-testid=obj-couch-1]',0,30);c=await h.obj('couch-1');L('couch moved away',JSON.stringify(c),await h.issues(),JSON.stringify(await layer()));
// boundary: couch front edge at exactly 36 / 35
await p.click('[data-testid=obj-couch-1]');
for(const cy of [53,52]){await p.fill('[data-testid=prop-cy]',String(cy));await p.press('[data-testid=prop-cy]','Enter');await p.waitForTimeout(100);c=await h.obj('couch-1');L('couch cy='+cy+' (top edge '+(c.cy-c.d/2)+')',c.issue,await h.issues());await p.click('[data-testid=obj-couch-1]');}
await p.fill('[data-testid=prop-cy]','100');await p.press('[data-testid=prop-cy]','Enter');await p.waitForTimeout(100);
// barn-n approach: mirror in front of barn-n opening (bedroom side)
await h.click('add-mirror');await p.waitForTimeout(100);
await p.fill('[data-testid=prop-cx]','68');await p.press('[data-testid=prop-cx]','Enter');await p.click('[data-testid=obj-mirror-1]');
await p.fill('[data-testid=prop-cy]','135');await p.press('[data-testid=prop-cy]','Enter');await p.waitForTimeout(100);
L('mirror approach barn-n',JSON.stringify(await h.obj('mirror-1')),await h.issues(),JSON.stringify(await layer()));
await h.shot('furn003-4-barn-n-approach.png');
// barn-n slide path: which zone? use zone coords
await h.browser.close();})();
