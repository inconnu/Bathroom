const {open,OUT,close,hitsStack,fp}=require('./lib');const fs=require('fs');
(async()=>{const R={checks:[]};const h=await open();const p=h.page;
 const stack0=await p.$eval('[data-testid=wall-stack]',e=>e.outerHTML);
 const chk=async label=>{const s=await p.$eval('[data-testid=wall-stack]',e=>e.outerHTML).catch(()=>null);const o=await h.objs();const hits=o.filter(hitsStack).map(x=>x.id);
   const r={label,stackPresent:!!s,stackUnchanged:s===stack0,immutable:s&&/data-immutable="true"/.test(s),overlapping:hits,objs:o.length};R.checks.push(r);return r};
 await chk('initial');
 for(const k of ['bathtub','toilet','counter']) await h.click('add-'+k);
 await chk('after adding 3 fixtures'); await h.shot('x002-1-added.png');
 // drag starter toilet north into stack wall
 const t0=await h.obj('starter-toilet'); await h.dragEl('[data-testid=obj-starter-toilet]',-10,-14); R.toiletAfterDrag={from:t0,to:await h.obj('starter-toilet')};
 await chk('after drag toward stack'); await h.shot('x002-2-drag.png');
 // drag tub north onto stack
 const tub0=await h.obj('starter-tub'); await h.dragEl('[data-testid=obj-starter-tub]',0,-40); R.tubAfterDrag={from:tub0,to:await h.obj('starter-tub')};
 await chk('after tub drag toward stack');
 // numeric
 await h.select('starter-toilet'); const tn=await h.obj('starter-toilet'); await h.prop('cx','24'); await h.prop('cy','182'); R.toiletAfterNumeric={from:tn,to:await h.obj('starter-toilet'),toast:await h.toast().catch(()=>null),propCy:await p.inputValue('[data-testid=prop-cy]')};
 await chk('after numeric overlap attempt'); await h.shot('x002-3-numeric.png');
 await h.select('starter-tub'); await h.prop('d','80'); R.tubAfterResize=await h.obj('starter-tub');
 await chk('after numeric resize attempt');
 // undo all, redo all
 for(let i=0;i<40&&await p.isEnabled('[data-testid=btn-undo]');i++){await h.click('btn-undo'); const r=await chk('undo '+i); if(r.overlapping.length) break;}
 R.afterUndoAll=await h.objs(); await h.shot('x002-4-undone.png');
 for(let i=0;i<40&&await p.isEnabled('[data-testid=btn-redo]');i++){await h.click('btn-redo'); await chk('redo '+i);}
 R.afterRedoAll=await h.objs(); await h.shot('x002-5-redone.png');
 // crafted import
 const file={schemaVersion:1,id:'evil',name:'Crafted overlap',createdAt:'2026-12-20T00:00:00.000Z',updatedAt:'2026-12-20T00:00:00.000Z',layout:{schemaVersion:1,objects:[{id:'starter-tub',kind:'bathtub',cx:15,cy:214,w:60,d:30,rot:90},{id:'toilet-9',kind:'toilet',cx:20,cy:180,w:18,d:28,rot:0}]}};
 fs.writeFileSync(OUT+'crafted-stack-overlap.bathroom-plan.json',JSON.stringify(file,null,1));
 const lsB=await h.ls(); const layB=await h.objs();
 await p.getByTestId('input-import').setInputFiles(OUT+'crafted-stack-overlap.bathroom-plan.json'); await p.waitForTimeout(250);
 R.import={toast:await h.toast(),layoutUnchanged:JSON.stringify(await h.objs())===JSON.stringify(layB),items:await h.items()};
 await chk('after crafted import'); await h.shot('x002-6-import-rejected.png');
 await p.waitForTimeout(900); await p.reload(); await p.waitForSelector('[data-testid=plan-svg]'); await p.waitForTimeout(300);
 R.afterReload=await h.objs(); R.reloadEqualsRedo=JSON.stringify(R.afterReload.map(o=>({...o,issue:null})))===JSON.stringify(R.afterRedoAll.map(o=>({...o,issue:null})));
 await chk('after reload'); await h.shot('x002-7-reload.png');
 await h.click('phase-before'); R.beforeStack=await p.$eval('[data-testid=wall-stack]',e=>({imm:e.dataset.immutable,html:e.outerHTML.slice(0,200)})); await h.shot('x002-8-before.png');
 R.errors=h.errors; R.allOk=R.checks.every(c=>c.stackPresent&&c.stackUnchanged&&c.immutable&&c.overlapping.length===0);
 R.stack0=stack0.slice(0,400);
 fs.writeFileSync(OUT+'raw-x002.json',JSON.stringify(R,null,1));
 console.log(JSON.stringify({...R,checks:R.checks.filter(c=>!(c.stackUnchanged&&c.immutable&&!c.overlapping.length)),nChecks:R.checks.length}));await close();
})().catch(e=>{console.error(e);process.exit(1)});
