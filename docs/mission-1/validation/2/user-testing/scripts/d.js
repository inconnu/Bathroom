const {open}=require('./lib.js');
const s=o=>o?`${o.id} cx${o.cx} cy${o.cy} w${o.w} d${o.d} rot${o.rot} sel${o.sel} issue${o.issue}`:'ABSENT';
const L=[];const log=(...a)=>{const t=a.join(' ');L.push(t);console.log(t)};
(async()=>{const h=await open();const p=h.page;
const sel=async id=>{const o=await h.obj(id);await h.drag(o.cx,o.cy,o.cx,o.cy,1)};
const setProp=async(t,v)=>{await p.fill(`[data-testid=${t}]`,v);await p.press(`[data-testid=${t}]`,'Enter');await p.waitForTimeout(80)};
const flagged=async()=>JSON.stringify((await h.objs()).filter(o=>o.issue==='true').map(o=>o.id));
const cnt=async()=>p.getAttribute('[data-testid=issues-panel]','data-count');
log('FIX007 initial issues',JSON.stringify(await h.issues()),'count',await cnt(),'flagged',await flagged());
// overlap
await h.click('add-bathtub');let o=await h.obj('bathtub-1');log('added',s(o));
await h.drag(o.cx,o.cy,o.cx-20,o.cy-30);o=await h.obj('bathtub-1');log('dragged onto starter-tub',s(o),'| starter-tub',s(await h.obj('starter-tub')));
log('issues',JSON.stringify(await h.issues()),'count',await cnt(),'flagged',await flagged());
await h.shot('fix007-overlap.png');
await h.drag(o.cx,o.cy,o.cx+20,o.cy+30);o=await h.obj('bathtub-1');log('moved away',s(o));
log('issues',JSON.stringify(await h.issues()),'count',await cnt(),'flagged',await flagged());
await sel('bathtub-1');await h.click('btn-delete');
// toilet side clearance
await sel('starter-toilet');await setProp('prop-cx','62');o=await h.obj('starter-toilet');log('starter-toilet cx62 (8.0 from counter at x73?)',s(o));
log('issues',JSON.stringify(await h.issues()),'flagged',await flagged());
await h.shot('fix007-side-clearance.png');
await setProp('prop-cx','56');o=await h.obj('starter-toilet');log('starter-toilet cx56 (17 from counter)',s(o));
log('issues',JSON.stringify(await h.issues()),'flagged',await flagged());
await setProp('prop-cx','46');
// front clearance
await h.click('add-toilet');o=await h.obj('toilet-1');log('added toilet-1 (in front of starter)',s(o));
log('issues',JSON.stringify(await h.issues()),'flagged',await flagged());
await h.shot('fix007-front-clearance.png');
// fix: move toilet-1 out of the way (drag far south-east-ish) 
await setProp('prop-cx','60');await setProp('prop-cy','262');o=await h.obj('toilet-1');log('toilet-1 moved to',s(o));
log('issues',JSON.stringify(await h.issues()),'flagged',await flagged());
await h.click('btn-delete');log('toilet-1 deleted; issues',JSON.stringify(await h.issues()),'count',await cnt(),'flagged',await flagged(),'status',await p.textContent('[data-testid=issues-status]'));
await h.shot('fix007-cleared.png');
// clicking an issue selects object
console.log("done")
console.log('errors',h.errors);require('fs').writeFileSync('d.log',L.join('\n'));await h.browser.close();})();
