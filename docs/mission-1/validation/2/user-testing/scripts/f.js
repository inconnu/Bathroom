const {open}=require('./lib.js');
const L=[];const log=(...a)=>{const t=a.join(' ');L.push(t);console.log(t)};
(async()=>{const h=await open();const p=h.page;
const sel=async id=>{const o=await h.obj(id);await h.drag(o.cx,o.cy,o.cx,o.cy,1)};
const snap=async()=>JSON.stringify((await h.objs()).map(({sel,issue,...o})=>o));
const issuesSnap=async()=>JSON.stringify(await h.issues());
const S=[];const push=async lab=>{S.push({lab,s:await snap(),i:await issuesSnap()});log('state',S.length-1,lab,S[S.length-1].s)};
const ud=async()=>[await p.isDisabled('[data-testid=btn-undo]'),await p.isDisabled('[data-testid=btn-redo]')];
await push('initial');log('undo/redo disabled initially',JSON.stringify(await ud()));
await h.click('add-bathtub');await push('add');
let o=await h.obj('bathtub-1');await h.drag(o.cx,o.cy,o.cx-9.3,o.cy-7.8,25);await push('move (one 25-step drag)');
await h.click('prop-w');await p.fill('[data-testid=prop-w]',`5'6"`);await p.press('[data-testid=prop-w]','Enter');await push('resize prop-w');
const b=await p.locator('[data-testid=handle-e]').boundingBox();const xf=await h.xf();const hx=(b.x+b.width/2-xf.l-xf.tx)/xf.s,hy=(b.y+b.height/2-xf.t-xf.ty)/xf.s;
await h.drag(hx,hy,hx-10,hy,20);await push('resize handle-e');
await h.click('btn-rotate');await push('rotate');
await sel('starter-toilet');await p.keyboard.press('Shift+ArrowRight');await push('nudge');
await p.keyboard.press('Delete');await push('delete starter-toilet');
await h.shot('hist-final.png');
// undo alternating button / Meta+z
const N=S.length-1;let ok=true;
for(let k=N;k>=1;k--){const via=k%2?'btn-undo':'Meta+z';if(via==='btn-undo')await h.click('btn-undo');else{await p.locator('body').click({position:{x:5,y:5}}).catch(()=>{});await p.keyboard.press('Meta+z');}await p.waitForTimeout(60);
 const cur=await snap();const m=cur===S[k-1].s, mi=(await issuesSnap())===S[k-1].i;ok=ok&&m&&mi;log(`undo via ${via}: expect state ${k-1} (${S[k-1].lab}) match=${m} issuesMatch=${mi}`+(m?'':' GOT '+cur));}
log('undo/redo disabled at bottom',JSON.stringify(await ud()));
await h.shot('hist-undone-all.png');
for(let k=1;k<=N;k++){const via=k%2?'btn-redo':'Shift+Meta+z';if(via==='btn-redo')await h.click('btn-redo');else await p.keyboard.press('Shift+Meta+z');await p.waitForTimeout(60);
 const cur=await snap();const m=cur===S[k].s;ok=ok&&m;log(`redo via ${via}: expect state ${k} (${S[k].lab}) match=${m}`+(m?'':' GOT '+cur));}
log('undo/redo disabled at top',JSON.stringify(await ud()));
// Ctrl+z too
await p.keyboard.press('Control+z');log('Control+z -> state',S.findIndex(x=>x.s===null));const afterCtrl=await snap();log('Ctrl+z matches state',S.findIndex(x=>x.s===afterCtrl));
if(afterCtrl===S[N].s){await h.click('btn-undo');}
// now at N-1. new edit clears redo
log('before new edit, redo disabled?',(await ud())[1]);
await h.click('add-counter');log('after new edit (add-counter), redo disabled?',(await ud())[1]);
const x=await snap();await p.keyboard.press('Shift+Meta+z');await h.click('btn-redo',{force:true}).catch(()=>{});log('redo after new edit changes nothing:',x===await snap());
await h.click('btn-undo');log('undo new edit -> back to state',S.findIndex(q=>q.s===(null))===-1?S.findIndex(q=>q.s===undefined):0, 'match N-1:', (await snap())===S[N-1].s);
console.log('ALLOK',ok,'errors',h.errors);require('fs').writeFileSync('f.log',L.join('\n'));await h.browser.close();})();
