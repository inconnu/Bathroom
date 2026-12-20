const {open}=require('./lib.js');
const R={nw:[0,0,137,148],sw:[0,280,137,439]};
function fp(o){const sw=o.rot%180!==0;const W=sw?o.d:o.w,D=sw?o.w:o.d;return[o.cx-W/2,o.cy-D/2,o.cx+W/2,o.cy+D/2]}
function inRoom(o){const f=fp(o);for(const[k,r]of Object.entries(R)){if(f[0]>=r[0]-0.01&&f[1]>=r[1]-0.01&&f[2]<=r[2]+0.01&&f[3]<=r[3]+0.01)return k}return 'NONE'}
(async()=>{const h=await open();const p=h.page;const L=(...a)=>console.log(...a);
await h.click('phase-before');L('before disabled:',await p.$$eval('[data-testid=palette-furniture] button',bs=>bs.map(b=>b.dataset.testid+':'+b.disabled)));
await h.click('phase-after');
await h.click('add-king-bed');await p.waitForTimeout(100);
let b=await h.obj('king-bed-1');L('FURN001 add',JSON.stringify(b),inRoom(b));await h.shot('furn001-1-added.png');
await h.dragEl('[data-testid=obj-king-bed-1]',20,0);b=await h.obj('king-bed-1');L('move +20E',JSON.stringify(b),inRoom(b));await h.shot('furn001-2-moved.png');
await h.click('btn-rotate');await p.waitForTimeout(100);b=await h.obj('king-bed-1');L('rotate',JSON.stringify(b),inRoom(b));await h.shot('furn001-3-rotated.png');
await p.fill('[data-testid=prop-w]','70');await p.press('[data-testid=prop-w]','Enter');await p.waitForTimeout(100);b=await h.obj('king-bed-1');L('resize w=70',JSON.stringify(b),inRoom(b));
// handle resize
const hs=await p.$$eval('[data-handle]',e=>e.map(x=>x.dataset.handle));L('handles',hs);
await h.dragEl('[data-testid=handle-n]',0,-10);b=await h.obj('king-bed-1');L('handle-n -10',JSON.stringify(b),inRoom(b));await h.shot('furn001-4-resized.png');
// containment: drag far north into bathroom
await h.dragEl('[data-testid=obj-king-bed-1]',0,-150);b=await h.obj('king-bed-1');L('drag N 150 (into bathroom)',JSON.stringify(b),inRoom(b));
await h.dragEl('[data-testid=obj-king-bed-1]',200,0);b=await h.obj('king-bed-1');L('drag E 200 (outside)',JSON.stringify(b),inRoom(b));
await h.dragEl('[data-testid=obj-king-bed-1]',0,-300);b=await h.obj('king-bed-1');L('drag N 300 (to NW bedroom?)',JSON.stringify(b),inRoom(b));
await p.click('[data-testid=obj-king-bed-1]');
await p.fill('[data-testid=prop-cy]','214');await p.press('[data-testid=prop-cy]','Enter');await p.waitForTimeout(100);b=await h.obj('king-bed-1');L('type cy=214 (bathroom)',JSON.stringify(b),inRoom(b));
await p.fill('[data-testid=prop-w]','300');await p.press('[data-testid=prop-w]','Enter');await p.waitForTimeout(100);b=await h.obj('king-bed-1');L('type w=300',JSON.stringify(b),inRoom(b));
await h.shot('furn001-5-contained.png');
await p.click('[data-testid=obj-king-bed-1]');await h.click('btn-delete');await p.waitForTimeout(100);L('after delete',await h.obj('king-bed-1'));
await h.click('add-king-bed');await p.waitForTimeout(100);b=(await h.objs()).find(o=>o.kind==='king-bed');L('re-add',JSON.stringify(b));
await p.keyboard.press('r');await p.waitForTimeout(100);L('key r',JSON.stringify((await h.objs()).find(o=>o.kind==='king-bed')));
await p.keyboard.press('Delete');await p.waitForTimeout(100);L('key Delete',(await h.objs()).filter(o=>o.kind==='king-bed').length);
await h.shot('furn001-6-deleted.png');
// FURN-002
for(const k of ['closet-module','couch','mirror']){await h.click('add-'+k);await p.waitForTimeout(100);const o=(await h.objs()).find(x=>x.kind===k);L('FURN002',k,JSON.stringify(o),inRoom(o),'fp',fp(o));}
await h.shot('furn002-1-added.png');
// closet module snap: drag toward west wall, stop ~3in short
let c=await h.obj('closet-module-1');let f=fp(c);
await h.dragEl('[data-testid=obj-closet-module-1]',-(f[0]-3),-20);c=await h.obj('closet-module-1');L('closet drag near west wall',JSON.stringify(c),'fp',fp(c));
await h.shot('furn002-2-closet-west.png');
c=await h.obj('closet-module-1');f=fp(c);
await h.dragEl('[data-testid=obj-closet-module-1]',30,-(f[1]-2)+0);c=await h.obj('closet-module-1');L('closet drag near north wall',JSON.stringify(c),'fp',fp(c));
await h.click('add-closet-module');await p.waitForTimeout(100);c=await h.obj('closet-module-2');L('second closet module',JSON.stringify(c),inRoom(c),fp(c));
L('issues',await h.issues());L('errors',h.errors);
await h.shot('furn002-3-final.png');
await h.browser.close();})();
