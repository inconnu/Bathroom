const {open,OUT,close,hitsStack,fp}=require('./lib');const fs=require('fs');
const strip=a=>a.map(o=>({...o,issue:null}));const eq=(a,b)=>JSON.stringify(strip(a))===JSON.stringify(strip(b));
(async()=>{const R={steps:{}};const h=await open();const p=h.page;const S=R.steps;
 // step 1
 await h.select('starter-counter'); await h.click('btn-delete');
 const before=new Set((await h.objs()).map(o=>o.id)); await h.click('add-counter'); let c=(await h.objs()).find(o=>!before.has(o.id)); S.addedCounter=c;
 if(c.rot%180===0){await h.select(c.id); await h.click('btn-rotate');}
 await h.select(c.id); await h.prop('w','96'); await h.prop('cx','84'); await h.prop('cy','228');
 c=await h.obj(c.id); S.counter=c; S.counterFootprint=fp(c); S.counterFlushGreen=fp(c).x1===95; S.counterLen96=c.w===96;
 await h.shot('c001-1-counter.png');
 // step 2
 const t0=await h.obj('starter-toilet'); await h.select('starter-toilet'); await h.prop('cy',String(t0.cy+6)); S.toiletBefore=t0; S.toiletAfter=await h.obj('starter-toilet');
 await h.setName('Option A'); await h.click('btn-save'); S.saveToast=await h.toast(); const optA=await h.objs(); S.optA=optA; const itemsA=await h.items(); const idA=itemsA.find(i=>i.name==='Option A').id;
 await p.waitForTimeout(700); const lsA=await h.ls(); S.lsA=lsA;
 await h.shot('c001-2-optionA.png');
 // step 3
 await h.click('phase-before'); S.phaseB=await p.$eval('[data-testid=plan-svg]',s=>s.dataset.phase); await h.shot('c001-3-before.png');
 await h.click('phase-after'); S.phaseA=await p.$eval('[data-testid=plan-svg]',s=>s.dataset.phase);
 S.step3LayoutSame=eq(await h.objs(),optA); S.step3ConfigSame=(await h.ls())['bathroom-planner:config:'+idA]===lsA['bathroom-planner:config:'+idA];
 await h.shot('c001-3-after-again.png');
 // step 4
 await h.setName('Option B'); await h.click('btn-save-as'); S.saveAsToast=await h.toast(); S.items4=await h.items();
 await h.select('starter-tub'); await h.click('btn-rotate'); S.tubRotated=await h.obj('starter-tub');
 S.optAConfigUnchanged=(await h.ls())['bathroom-planner:config:'+idA]===lsA['bathroom-planner:config:'+idA];
 await h.shot('c001-4-optionB-rotated.png');
 // step 5
 await h.click('config-item-'+idA); S.loadedA=await h.objs(); S.tubAfterLoad=await h.obj('starter-tub'); S.loadEqualsA=eq(S.loadedA,optA); S.items5=await h.items();
 await h.shot('c001-5-loadA.png');
 // step 6
 await p.waitForTimeout(1000); await p.reload(); await p.waitForSelector('[data-testid=plan-svg]'); await p.waitForTimeout(300);
 S.reloaded=await h.objs(); S.reloadEqualsA=eq(S.reloaded,optA); S.items6=await h.items(); S.name6=await p.inputValue('[data-testid=config-name]');
 S.lsFinal=await h.ls(); await h.shot('c001-6-reloaded.png');
 // ---- QUAL-002 continuation: add/edit each fixture type, phase toggles, save, reload, load
 const Q={};
 for(const k of ['bathtub','toilet','counter']){const ids=new Set((await h.objs()).map(o=>o.id)); await h.click('add-'+k); const n=(await h.objs()).find(o=>!ids.has(o.id)); Q['added_'+k]=n; if(!n) continue;
   await h.select(n.id); await h.click('btn-rotate'); await h.prop('d', String(n.d+2)); await h.dragEl('[data-testid=obj-'+n.id+']',3,-3); await p.keyboard.press('ArrowLeft'); Q['edited_'+k]=await h.obj(n.id);}
 await h.click('btn-undo'); await h.click('btn-redo');
 await h.click('phase-before'); await h.click('phase-after');
 await h.setName('QUAL session'); await h.click('btn-save'); const qItems=await h.items();
 await p.waitForTimeout(800); await p.reload(); await p.waitForSelector('[data-testid=plan-svg]'); await p.waitForTimeout(300);
 await h.click('config-item-'+idA); await h.click('config-item-'+qItems.find(i=>i.name==='QUAL session').id); Q.finalObjs=await h.objs();
 const [dl]=await Promise.all([p.waitForEvent('download'),h.click('btn-export')]); Q.exportName=dl.suggestedFilename();
 await h.click('zoom-in'); await h.click('zoom-fit'); await h.click('grid-toggle'); await h.click('grid-toggle');
 await h.shot('q002-final.png');
 R.qual={...Q,consoleErrorsWarnings:h.errors,allRequests:h.requests,nonLocal:h.requests.filter(r=>!/^\w+ (http:\/\/localhost:5318\/|blob:http:\/\/localhost:5318\/|data:)/.test(r))};
 fs.writeFileSync(OUT+'raw-c001-q002.json',JSON.stringify(R,null,1));
 const b=JSON.parse(JSON.stringify(R)); delete b.steps.lsA; delete b.steps.lsFinal; console.log(JSON.stringify(b)); await close();
})().catch(e=>{console.error(e);process.exit(1)});
