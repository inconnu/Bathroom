const {open}=require('./lib.js');
(async()=>{const h=await open();const p=h.page;const L=(...a)=>console.log(...a);
const layer=()=>p.$$eval('[data-testid=plan-keep-clear]',ls=>ls.map(l=>({mode:l.dataset.mode,zones:[...l.querySelectorAll('[data-testid^="keep-clear"]')].map(z=>z.dataset.testid+' intruded='+z.dataset.intruded)})));
const setP=async(k,v)=>{await p.fill(`[data-testid=prop-${k}]`,String(v));await p.press(`[data-testid=prop-${k}]`,'Enter');await p.waitForTimeout(100)};
await h.click('phase-after');
await h.click('add-mirror');await p.waitForTimeout(100);
await setP('cx',68);await setP('cy',135);
L('mirror approach barn-n',JSON.stringify(await h.obj('mirror-1')),await h.issues(),JSON.stringify(await layer()));
await h.shot('furn003-4-barn-n-approach.png');
await setP('cx',30);await setP('cy',145);
L('mirror slide barn-n (x30,y145)',JSON.stringify(await h.obj('mirror-1')),await h.issues(),JSON.stringify(await layer()));
await h.shot('furn003-5-barn-n-slide.png');
await setP('cy',100);L('mirror clear',JSON.stringify(await h.obj('mirror-1')),await h.issues(),JSON.stringify(await layer()));
// SW bedroom: bed into barn-s approach via drag (bed default cy 360 -> top 320; drag N 30 -> top 290)
await h.click('add-king-bed');await p.waitForTimeout(100);
const bb=await p.locator('[data-testid=obj-king-bed-1]').boundingBox();const f=await h.xf();
let x=bb.x+bb.width/2,y=bb.y+bb.height/2;await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x,y-30*f.s,{steps:8});await p.waitForTimeout(100);
L('bed mid-drag layer',JSON.stringify(await layer()));await h.shot('furn003-6-bed-mid-drag-barn-s.png');
await p.mouse.up();await p.waitForTimeout(150);
L('bed after drop',JSON.stringify(await h.obj('king-bed-1')),await h.issues(),JSON.stringify(await layer()));
await h.shot('furn003-7-barn-s-flagged.png');
// bed into slide path only, west of opening: bed rot0 76x80 at cx 40? footprint x2-78 overlaps approach too. Use mirror in SW slide: x 20, y 281
await p.click('[data-testid=obj-mirror-1]',{force:true});await setP('cy',300);
L('mirror moved to cy300 (SW?)',JSON.stringify(await h.obj('mirror-1')));
await setP('cx',25);await setP('cy',281);
L('mirror SW slide',JSON.stringify(await h.obj('mirror-1')),await h.issues(),JSON.stringify(await layer()));
await h.shot('furn003-8-barn-s-slide.png');
// handle (resize) drag shows zones too?
await p.click('[data-testid=obj-king-bed-1]',{force:true});await p.waitForTimeout(100);
const hb=await p.locator('[data-testid=handle-e]').boundingBox();await p.mouse.move(hb.x+hb.width/2,hb.y+hb.height/2);await p.mouse.down();await p.mouse.move(hb.x+hb.width/2-10*f.s,hb.y+hb.height/2,{steps:5});await p.waitForTimeout(100);
L('resize mid-drag mode',JSON.stringify((await layer()).map(l=>l.mode+' '+l.zones.length)));await p.mouse.up();
// bathroom-side approach zones absent: starter layout had no blocks issues (checked part A)
L('errors',h.errors);
await h.browser.close();})();
