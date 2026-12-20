const {open,OUT}=require('./lib.js');const fs=require('fs');
(async()=>{const h=await open();const p=h.page;const L=(...a)=>console.log(...a);
const furn=async(pg=p)=>(await pg.$$eval('[data-testid^="obj-"]',els=>els.map(e=>({id:e.dataset.testid.slice(4),kind:e.dataset.kind,cx:+e.dataset.cx,cy:+e.dataset.cy,w:+e.dataset.w,d:+e.dataset.d,rot:+e.dataset.rot})))).filter(o=>['king-bed','closet-module','couch','mirror'].includes(o.kind));
const sig=a=>JSON.stringify(a.map(o=>[o.kind,o.cx,o.cy,o.w,o.d,o.rot]).sort());
const undoEnabled=()=>p.$eval('[data-testid=btn-undo]',b=>!b.disabled);const redoEnabled=()=>p.$eval('[data-testid=btn-redo]',b=>!b.disabled);
const ls=()=>p.evaluate(()=>Object.fromEntries(Object.keys(localStorage).map(k=>[k,localStorage.getItem(k)])));
await h.click('phase-after');
// undo/redo
for(const k of ['king-bed','closet-module','couch','mirror']){await h.click('add-'+k);await p.waitForTimeout(80);}
L('added',sig(await furn()));
L('undo enabled',await undoEnabled());await h.click('btn-undo');await p.waitForTimeout(80);L('undo add mirror ->',(await furn()).map(o=>o.kind));
await h.click('btn-redo');await p.waitForTimeout(80);L('redo ->',(await furn()).map(o=>o.kind));
await h.dragEl('[data-testid=obj-king-bed-1]',10,0);L('bed moved',JSON.stringify(await h.obj('king-bed-1')));
await h.click('btn-undo');await p.waitForTimeout(80);L('undo move',JSON.stringify(await h.obj('king-bed-1')));
await h.click('btn-redo');await p.waitForTimeout(80);L('redo move',JSON.stringify(await h.obj('king-bed-1')));
await p.click('[data-testid=obj-couch-1]');await h.click('btn-rotate');await p.waitForTimeout(80);L('couch rot',(await h.obj('couch-1')).rot);
await h.click('btn-undo');await p.waitForTimeout(80);L('undo rot',(await h.obj('couch-1')).rot);await h.click('btn-redo');await p.waitForTimeout(80);L('redo rot',(await h.obj('couch-1')).rot);
await p.click('[data-testid=obj-closet-module-1]');await p.fill('[data-testid=prop-w]','48');await p.press('[data-testid=prop-w]','Enter');await p.waitForTimeout(80);L('closet w',(await h.obj('closet-module-1')).w);
await p.click('[data-testid=obj-couch-1]');await h.click('btn-undo');await p.waitForTimeout(80);L('undo resize',(await h.obj('closet-module-1')).w);await h.click('btn-redo');await p.waitForTimeout(80);L('redo resize',(await h.obj('closet-module-1')).w);
await p.click('[data-testid=obj-couch-1]');await h.click('btn-delete');await p.waitForTimeout(80);L('couch deleted',!!(await h.obj('couch-1')));
await h.click('btn-undo');await p.waitForTimeout(80);L('undo delete',!!(await h.obj('couch-1')));
await h.shot('furn004-1-undo-redo.png');
const S1=sig(await furn());L('state S1',S1);
// save
await p.fill('[data-testid=config-name]','Furniture A');await h.click('btn-save');await p.waitForTimeout(700);
const dump1=await ls();fs.writeFileSync(OUT+'furn004-localStorage-after-save.json',JSON.stringify(dump1,null,1));
for(const [k,v] of Object.entries(dump1)){const kinds=(v.match(/"kind":"(king-bed|closet-module|couch|mirror)"/g)||[]);L('LS',k,'furniture entries:',kinds.length);}
const items=await p.$$eval('[data-testid^="config-item-"]',e=>e.map(x=>x.dataset.testid+' '+x.dataset.name+' active='+x.dataset.active));L('config items',items);
// modify then load
await p.click('[data-testid=obj-king-bed-1]');await h.click('btn-delete');await p.click('[data-testid=obj-mirror-1]',{force:true});await h.click('btn-delete');await p.waitForTimeout(80);
L('after deletes',(await furn()).map(o=>o.kind));
await p.click('[data-testid^="config-item-"]');await p.waitForTimeout(150);
L('after load matches S1',sig(await furn())===S1,(await furn()).map(o=>o.kind));await h.shot('furn004-2-loaded.png');
L('undo enabled after load',await undoEnabled());await h.click('btn-undo');await p.waitForTimeout(100);L('undo load ->',(await furn()).map(o=>o.kind));
await h.click('btn-redo');await p.waitForTimeout(100);L('redo load ->',sig(await furn())===S1);
// autosave: make edit then reload
await h.dragEl('[data-testid=obj-king-bed-1]',0,10);const S2=sig(await furn());await p.waitForTimeout(800);
const dump2=await ls();fs.writeFileSync(OUT+'furn004-localStorage-autosave.json',JSON.stringify(dump2,null,1));
L('draft has bed',/king-bed/.test(dump2['bathroom-planner:draft']||''));
await p.reload();await p.waitForSelector('[data-testid=plan-svg]');await p.waitForTimeout(200);
L('after reload matches S2',sig(await furn())===S2,'phase',await p.$eval('[data-testid=plan-svg]',s=>s.dataset.phase));await h.shot('furn004-3-reloaded.png');
// export
await h.click('phase-after');
const [dl]=await Promise.all([p.waitForEvent('download'),h.click('btn-export')]);const ef=OUT+'furn004-export-'+dl.suggestedFilename();await dl.saveAs(ef);
const ej=fs.readFileSync(ef,'utf8');L('export file',dl.suggestedFilename(),'furniture kinds',(ej.match(/"kind":\s*"(king-bed|closet-module|couch|mirror)"/g)||[]));
// import into fresh context
const b2=h.browser;const ctx=await b2.newContext({viewport:{width:1400,height:900}});const p2=await ctx.newPage();const err2=[];p2.on('pageerror',e=>err2.push(e.message));
await p2.goto('http://localhost:5318/');await p2.waitForSelector('[data-testid=plan-svg]');
L('fresh ctx furniture before import',(await furn(p2)).length);
await p2.getByTestId('input-import').setInputFiles(ef);await p2.waitForTimeout(300);
L('fresh ctx after import matches S2',sig(await furn(p2))===S2,(await furn(p2)).map(o=>o.kind),'toast',await p2.$eval('[data-testid=toast]',t=>t.textContent));
await p2.screenshot({path:OUT+'furn004-4-imported-fresh.png'});
await p2.waitForTimeout(700);const dump3=await p2.evaluate(()=>Object.fromEntries(Object.keys(localStorage).map(k=>[k,localStorage.getItem(k)])));fs.writeFileSync(OUT+'furn004-localStorage-fresh-after-import.json',JSON.stringify(dump3,null,1));
await p2.reload();await p2.waitForSelector('[data-testid=plan-svg]');await p2.waitForTimeout(200);L('fresh ctx after reload matches',sig(await furn(p2))===S2);
L('errors',h.errors,err2);
await b2.close();})();
