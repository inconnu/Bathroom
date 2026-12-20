const {open}=require('./lib.js');
const fp=o=>{const sw=o.rot%180===0;const W=sw?o.w:o.d,D=sw?o.d:o.w;return{x0:o.cx-W/2,x1:o.cx+W/2,y0:o.cy-D/2,y1:o.cy+D/2}};
const s=o=>`${o.id} cx${o.cx} cy${o.cy} w${o.w} d${o.d} rot${o.rot} sel${o.sel} fp${JSON.stringify(fp(o))}`;
const L=[];const log=(...a)=>{const t=a.join(' ');L.push(t);console.log(t)};
(async()=>{const h=await open();const p=h.page;
// FIX-002 drag
await h.click('add-bathtub');let o=await h.obj('bathtub-1');log('FIX002 start',s(o));
await h.drag(42,260,42-10.37,260-0.61);o=await h.obj('bathtub-1');log('FIX002 drag(-10.37,-0.61)',s(o),'whole?',Number.isInteger(o.cx)&&Number.isInteger(o.cy));
await h.drag(o.cx,o.cy,o.cx+7.43,o.cy-3.21);o=await h.obj('bathtub-1');log('FIX002 drag(+7.43,-3.21)',s(o));
await h.shot('fix002-after-drag.png');
// snap: put west edge ~2.4 from west wall
let f=fp(o);let dx=2.4-f.x0;await h.drag(o.cx,o.cy,o.cx+dx,o.cy);o=await h.obj('bathtub-1');log('FIX002 drop west edge at ~2.4 ->',s(o));
f=fp(o);let dy=(276-2.6)-f.y1;await h.drag(o.cx,o.cy,o.cx+0.2,o.cy+dy);o=await h.obj('bathtub-1');log('FIX002 drop south edge ~2.6 from wall ->',s(o));
await h.shot('fix002-snapped.png');
// no-snap control: 6" away
f=fp(o);await h.drag(o.cx,o.cy,o.cx+6,o.cy-6);o=await h.obj('bathtub-1');log('FIX002 control 6in away ->',s(o));
// keyboard nudge
await h.drag(46,198,46,198,1);o=await h.obj('starter-toilet');log('click-select toilet',s(o));
await p.keyboard.press('ArrowRight');o=await h.obj('starter-toilet');log('ArrowRight',s(o));
await p.keyboard.press('ArrowDown');o=await h.obj('starter-toilet');log('ArrowDown',s(o));
await p.keyboard.press('Shift+ArrowDown');o=await h.obj('starter-toilet');log('Shift+ArrowDown',s(o));
await p.keyboard.press('Shift+ArrowRight');o=await h.obj('starter-toilet');log('Shift+ArrowRight',s(o));
await p.keyboard.press('ArrowLeft');o=await h.obj('starter-toilet');log('ArrowLeft',s(o));
await p.keyboard.press('ArrowUp');o=await h.obj('starter-toilet');log('ArrowUp',s(o));
await h.shot('fix002-nudged.png');
// FIX-003 resize: select bathtub-1
o=await h.obj('bathtub-1');await h.drag(o.cx,o.cy,o.cx,o.cy,1);log('sel bathtub',s(await h.obj('bathtub-1')));
log('handles', JSON.stringify(await p.$$eval('[data-testid^="handle-"]',e=>e.map(x=>x.dataset.testid))));
const hb=await p.locator('[data-testid=handle-e]').boundingBox();const xf=await h.xf();
const hx=(hb.x+hb.width/2-xf.l-xf.tx)/xf.s, hy=(hb.y+hb.height/2-xf.t-xf.ty)/xf.s;log('handle-e at model',hx.toFixed(2),hy.toFixed(2));
await h.drag(hx,hy,hx-8,hy);o=await h.obj('bathtub-1');log('FIX003 handle-e -8',s(o));
await h.shot('fix003-handle-resize.png');
const setProp=async(t,v)=>{await p.fill(`[data-testid=${t}]`,v);await p.press(`[data-testid=${t}]`,'Enter');await p.waitForTimeout(80)};
await setProp('prop-w',`5'6"`);o=await h.obj('bathtub-1');log(`FIX003 prop-w 5'6"`,s(o),'input=',await p.inputValue('[data-testid=prop-w]'));
await setProp('prop-w','30');o=await h.obj('bathtub-1');log('FIX003 prop-w 30 (min 48)',s(o));
await setProp('prop-w','200');o=await h.obj('bathtub-1');log('FIX003 prop-w 200 (max 72)',s(o));
await setProp('prop-d','10');o=await h.obj('bathtub-1');log('FIX003 prop-d 10 (min 27)',s(o));
await setProp('prop-d','99');o=await h.obj('bathtub-1');log('FIX003 prop-d 99 (max 42)',s(o));
await setProp('prop-w',`5'0"`);await setProp('prop-d','30');o=await h.obj('bathtub-1');log('reset',s(o));
// handle shrink below min
const hb2=await p.locator('[data-testid=handle-w]').boundingBox();const x2=(hb2.x+hb2.width/2-xf.l-xf.tx)/xf.s,y2=(hb2.y+hb2.height/2-xf.t-xf.ty)/xf.s;
await h.drag(x2,y2,x2+40,y2);o=await h.obj('bathtub-1');log('FIX003 handle-w +40 (shrink below 48)',s(o));
console.log('errors',h.errors);require('fs').writeFileSync('b.log',L.join('\n'));await h.browser.close();})();
