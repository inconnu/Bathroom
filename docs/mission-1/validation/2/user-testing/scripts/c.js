const {open}=require('./lib.js');
const fp=o=>{const sw=o.rot%180===0;const W=sw?o.w:o.d,D=sw?o.d:o.w;return{x0:o.cx-W/2,x1:o.cx+W/2,y0:o.cy-D/2,y1:o.cy+D/2}};
const s=o=>o?`${o.id} cx${o.cx} cy${o.cy} w${o.w} d${o.d} rot${o.rot} sel${o.sel} fp${JSON.stringify(fp(o))}`:'ABSENT';
const stackHit=o=>{const f=fp(o);return f.x0<48&&f.x1>0&&f.y0<184&&f.y1>180};
const L=[];const log=(...a)=>{const t=a.join(' ');L.push(t);console.log(t)};
(async()=>{const h=await open();const p=h.page;
const bbox=async id=>{const b=await p.locator(`[data-testid=obj-${id}]`).boundingBox();return `${b.width.toFixed(1)}x${b.height.toFixed(1)}`};
const sel=async id=>{const o=await h.obj(id);await h.drag(o.cx,o.cy,o.cx,o.cy,1)};
// FIX-004 rotate
await h.click('add-toilet');let id='toilet-1';let o=await h.obj(id);log('FIX004 added',s(o),'bbox',await bbox(id));
await p.evaluate(()=>{});await h.click('prop-cx');await p.fill('[data-testid=prop-cx]','60');await p.press('[data-testid=prop-cx]','Enter');
for(let i=0;i<4;i++){await h.click('btn-rotate');await p.waitForTimeout(60);o=await h.obj(id);log('btn-rotate',s(o),'bbox',await bbox(id));if(i==0)await h.shot('fix004-rot90.png');}
await sel(id);for(let i=0;i<4;i++){await p.keyboard.press('r');await p.waitForTimeout(60);o=await h.obj(id);log('key R',s(o),'bbox',await bbox(id));}
// delete
log('count before deletes',(await h.objs()).length);
await sel(id);await h.click('btn-delete');log('btn-delete -> toilet-1',s(await h.obj(id)),'count',(await h.objs()).length);
await sel('starter-toilet');await p.keyboard.press('Delete');log('Delete key -> starter-toilet',s(await h.obj('starter-toilet')),'count',(await h.objs()).length);
await h.click('add-bathtub');await p.keyboard.press('Backspace');log('Backspace -> bathtub-*',JSON.stringify((await h.objs()).map(o=>o.id)),'count',(await h.objs()).length);
await h.shot('fix004-after-deletes.png');
// reset page
await p.evaluate(()=>localStorage.clear());await p.reload();await p.waitForSelector('[data-testid=plan-svg]');
// FIX-005: counter drag north / east
await sel('starter-counter');o=await h.obj('starter-counter');log('FIX005 counter start',s(o));
await h.drag(o.cx,o.cy,o.cx,o.cy-80);o=await h.obj('starter-counter');log('drag north 80 (toward NW bedroom)',s(o));
await h.drag(o.cx,o.cy,o.cx+60,o.cy);o=await h.obj('starter-counter');log('drag east 60 (toward hallway)',s(o));
await h.drag(o.cx,o.cy,o.cx,o.cy+120);o=await h.obj('starter-counter');log('drag south 120 (toward SW bedroom)',s(o));
await h.shot('fix005-counter-south-boundary.png');
await h.click('add-bathtub');o=await h.obj('bathtub-1');log('bathtub start',s(o));
await h.drag(o.cx,o.cy,o.cx-100,o.cy);o=await h.obj('bathtub-1');log('drag west 100 (past exterior wall)',s(o));
await h.drag(o.cx,o.cy,o.cx,o.cy+100);o=await h.obj('bathtub-1');log('drag south 100',s(o));
// resize past boundary: handle-e far east
const hpos=async n=>{const b=await p.locator(`[data-testid=handle-${n}]`).boundingBox();const xf=await h.xf();return[(b.x+b.width/2-xf.l-xf.tx)/xf.s,(b.y+b.height/2-xf.t-xf.ty)/xf.s]};
await h.click('prop-w');await p.fill('[data-testid=prop-w]','48');await p.press('[data-testid=prop-w]','Enter');
await h.click('prop-cx');await p.fill('[data-testid=prop-cx]','60');await p.press('[data-testid=prop-cx]','Enter');o=await h.obj('bathtub-1');log('bathtub w48 cx60',s(o));
let [hx,hy]=await hpos('e');await h.drag(hx,hy,hx+60,hy);o=await h.obj('bathtub-1');log('handle-e +60 (past hallway wall)',s(o));
[hx,hy]=await hpos('s');await h.drag(hx,hy,hx,hy+40);o=await h.obj('bathtub-1');log('handle-s +40 (past south wall)',s(o));
await sel('starter-counter');o=await h.obj('starter-counter');[hx,hy]=await hpos('n');await h.drag(hx,hy,hx,hy-60);o=await h.obj('starter-counter');log('counter handle-n -60 (past north wall)',s(o));
await h.click('prop-w');await p.fill('[data-testid=prop-w]','200');await p.press('[data-testid=prop-w]','Enter');o=await h.obj('starter-counter');log('counter prop-w 200',s(o));
await h.shot('fix005-resize-clamped.png');
// FIX-006 stack wall
await p.evaluate(()=>localStorage.clear());await p.reload();await p.waitForSelector('[data-testid=plan-svg]');
log('wall-stack immutable',await p.getAttribute('[data-testid=wall-stack]','data-immutable'));
await h.drag(24,182,24,182,1);
log('after clicking stack: selection-name=',await p.textContent('[data-testid=selection-name]'),'handles',await p.locator('[data-testid^="handle-"]').count(),'selected objs',(await h.objs()).filter(o=>o.sel==='true').length);
await p.keyboard.press('Delete');await p.keyboard.press('Backspace');await p.keyboard.press('r');
log('after Delete/Backspace/R: wall-stack count',await p.locator('[data-testid=wall-stack]').count(),'objs',(await h.objs()).length);
await h.drag(24,182,60,220);log('drag on stack: wall-stack bbox',JSON.stringify(await p.locator('[data-testid=wall-stack]').boundingBox()),'data-x/y',await p.getAttribute('[data-testid=wall-stack]','data-x'),await p.getAttribute('[data-testid=wall-stack]','data-y'));
await h.click('zoom-fit');
await h.shot('fix006-stack-click.png');
// move toilet into stack
await sel('starter-toilet');o=await h.obj('starter-toilet');log('toilet start',s(o));
for(const [dx,dy,lab] of [[0,-10,'north 10'],[0,-25,'north 25'],[-20,-15,'NW 20,15']]){o=await h.obj('starter-toilet');await h.drag(o.cx,o.cy,o.cx+dx,o.cy+dy);o=await h.obj('starter-toilet');log('drag '+lab,s(o),'stackHit',stackHit(o));}
await h.click('prop-cx');await p.fill('[data-testid=prop-cx]','46');await p.press('[data-testid=prop-cx]','Enter');
await h.click('prop-cy');await p.fill('[data-testid=prop-cy]','170');await p.press('[data-testid=prop-cy]','Enter');o=await h.obj('starter-toilet');log('prop cx46 cy170',s(o),'stackHit',stackHit(o));
await h.click('prop-cy');await p.fill('[data-testid=prop-cy]','198');await p.press('[data-testid=prop-cy]','Enter');
await h.click('prop-cx');await p.fill('[data-testid=prop-cx]','46');await p.press('[data-testid=prop-cx]','Enter');o=await h.obj('starter-toilet');log('reset toilet',s(o));
let [nx,ny]=await hpos('n');await h.drag(nx,ny,nx,ny-15);o=await h.obj('starter-toilet');log('handle-n -15 into stack',s(o),'stackHit',stackHit(o));
await h.click('prop-d');await p.fill('[data-testid=prop-d]','32');await p.press('[data-testid=prop-d]','Enter');o=await h.obj('starter-toilet');log('prop-d 32',s(o),'stackHit',stackHit(o));
// tub north via handle-n (rot 90 tub) 
await sel('starter-tub');o=await h.obj('starter-tub');[nx,ny]=await hpos('n');await h.drag(nx,ny,nx,ny-20);o=await h.obj('starter-tub');log('tub handle-n -20 into stack',s(o),'stackHit',stackHit(o));
o=await h.obj('starter-tub');await h.drag(o.cx,o.cy,o.cx,o.cy-40);o=await h.obj('starter-tub');log('tub drag north 40',s(o),'stackHit',stackHit(o));
await h.shot('fix006-stack-clamped.png');
log('ALL stackHit',JSON.stringify((await h.objs()).map(o=>[o.id,stackHit(o)])));
console.log('errors',h.errors);require('fs').writeFileSync('c.log',L.join('\n'));await h.browser.close();})();
