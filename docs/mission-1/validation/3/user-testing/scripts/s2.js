const {open,OUT,close,hitsStack}=require('./lib');const fs=require('fs');
const strip=a=>a.map(o=>({...o,issue:null}));
(async()=>{const R={};
 // ---- STORE-004
 let h=await open();let p=h.page;
 await h.dragEl('[data-testid=obj-starter-toilet]',0,6); await h.select('starter-tub'); await h.prop('cy','220');
 await h.setName('Export Me'); await h.click('btn-save'); const srcItems=await h.items(); const srcLayout=await h.objs();
 const [dl]=await Promise.all([p.waitForEvent('download'),h.click('btn-export')]);
 R.exportToast=await h.toast(); R.filename=dl.suggestedFilename(); const fpath=OUT+'export-'+R.filename.replace(/ /g,'_'); await dl.saveAs(fpath);
 const file=JSON.parse(fs.readFileSync(fpath,'utf8')); R.fileKeys=Object.keys(file); R.fileSchema=file.schemaVersion; R.fileObjs=file.layout&&file.layout.objects;
 await h.shot('s004-exported.png'); R.srcItems=srcItems; R.srcLayout=srcLayout; R.err1=h.errors.slice(); await h.context.close();
 h=await open(); p=h.page; R.cleanLs=await h.ls(); R.cleanItems=await h.items();
 await p.getByTestId('input-import').setInputFiles(fpath); await p.waitForTimeout(200);
 R.importToast=await h.toast(); R.impItems=await h.items(); R.impLayout=await h.objs(); R.impLs=await h.ls();
 R.layoutEqual=JSON.stringify(strip(R.impLayout))===JSON.stringify(strip(srcLayout)); R.newId=R.impItems[0]&&R.impItems[0].id!==srcItems[0].id;
 await h.shot('s004-imported.png');
 // ---- STORE-005 imports (same context, has 1 plan)
 const cases={
  malformed:{name:'bad.json',buf:'{"schemaVersion":1, layout: oops'},
  wrongVersion:{name:'v99.json',buf:JSON.stringify({...file,schemaVersion:99})},
  missingLayout:{name:'nolayout.json',buf:JSON.stringify({schemaVersion:1,id:'x',name:'n',createdAt:file.createdAt,updatedAt:file.updatedAt})},
  wrongShape:{name:'arr.json',buf:'[1,2,3]'},
  stackOverlap:{name:'stack.json',buf:JSON.stringify({...file,name:'Crafted stack',layout:{...file.layout,objects:file.layout.objects.map(o=>o.kind==='toilet'?{...o,cx:24,cy:182}:o)}})},
  outside:{name:'outside.json',buf:JSON.stringify({...file,name:'Crafted outside',layout:{...file.layout,objects:file.layout.objects.map(o=>o.kind==='toilet'?{...o,cx:120,cy:200}:o)}})},
 };
 R.cases={};
 for(const [k,c] of Object.entries(cases)){
  await p.waitForTimeout(100); const lsB=await h.ls(), layB=await h.objs(), itB=await h.items();
  await p.getByTestId('input-import').setInputFiles({name:c.name,mimeType:'application/json',buffer:Buffer.from(c.buf)}); await p.waitForTimeout(250);
  const t=await h.toast(); const lsA=await h.ls(), layA=await h.objs(), itA=await h.items();
  R.cases[k]={toast:t,lsUnchanged:JSON.stringify(lsA)===JSON.stringify(lsB),layoutUnchanged:JSON.stringify(layA)===JSON.stringify(layB),itemsUnchanged:JSON.stringify(itA)===JSON.stringify(itB)};
  await h.shot('s005-import-'+k+'.png');
 }
 R.err2=h.errors.slice(); await h.context.close();
 // ---- STORE-005 corrupt localStorage: draft
 h=await open(); p=h.page; await h.setName('Keep'); await h.click('btn-save'); const keepItems=await h.items(); await p.waitForTimeout(700);
 await p.evaluate(()=>localStorage.setItem('bathroom-planner:draft','{not json'));
 const lsB=await h.ls(); await p.reload(); await p.waitForSelector('[data-testid=plan-svg]'); await p.waitForTimeout(300);
 R.corruptDraft={toast:await h.toast(),lsAfterLoad:await h.ls(),items:await h.items(),objs:await h.objs()}; R.corruptDraft.unchangedOnLoad=JSON.stringify(R.corruptDraft.lsAfterLoad)===JSON.stringify(lsB);
 await h.shot('s005-corrupt-draft.png');
 await h.select('starter-toilet'); await h.prop('cx','40'); await p.waitForTimeout(900); const lsE=await h.ls();
 R.corruptDraft.afterEdit={corruptBackup:lsE['bathroom-planner:draft:corrupt'],draftNowValid:(()=>{try{JSON.parse(lsE['bathroom-planner:draft']);return true}catch{return false}})(),configKept:lsE['bathroom-planner:config:'+keepItems[0].id]===lsB['bathroom-planner:config:'+keepItems[0].id]};
 // corrupt index
 await p.evaluate(()=>localStorage.setItem('bathroom-planner:configs','{"broken":'));
 const lsC=await h.ls(); await p.reload(); await p.waitForSelector('[data-testid=plan-svg]'); await p.waitForTimeout(300);
 R.corruptIndex={toast:await h.toast(),items:await h.items(),status:await p.textContent('[data-testid=configs-status]').catch(()=>null)};
 await h.shot('s005-corrupt-index.png');
 await p.waitForTimeout(900);
 const lsC2=await h.ls(); R.corruptIndex.indexKept=lsC2['bathroom-planner:configs']===lsC['bathroom-planner:configs']; R.corruptIndex.configKept=lsC2['bathroom-planner:config:'+keepItems[0].id]===lsC['bathroom-planner:config:'+keepItems[0].id];
 await h.setName('New while corrupt'); await h.click('btn-save'); R.corruptIndex.saveToast=await h.toast();
 const lsC3=await h.ls(); R.corruptIndex.saveChangedNothing=Object.keys(lsC3).filter(k=>k.startsWith('bathroom-planner:config')).every(k=>lsC3[k]===lsC2[k])&&Object.keys(lsC3).length===Object.keys(lsC2).length;
 await p.getByTestId('input-import').setInputFiles(fpath); await p.waitForTimeout(200); R.corruptIndex.importToast=await h.toast();
 // corrupt single config
 await p.evaluate(id=>{localStorage.setItem('bathroom-planner:configs',JSON.stringify([{id,name:'Keep',updatedAt:'2026-12-20T00:00:00.000Z'}]));localStorage.setItem('bathroom-planner:config:'+id,'garbage{')},keepItems[0].id);
 await p.reload(); await p.waitForSelector('[data-testid=plan-svg]'); await p.waitForTimeout(300);
 const layBefore=await h.objs(); const lsD=await h.ls();
 await p.click('[data-testid=config-item-'+keepItems[0].id+']'); await p.waitForTimeout(150);
 R.corruptConfig={toast:await h.toast(),layoutUnchanged:JSON.stringify(await h.objs())===JSON.stringify(layBefore),valueKept:(await h.ls())['bathroom-planner:config:'+keepItems[0].id]==='garbage{'};
 await h.shot('s005-corrupt-config.png');
 R.err3=h.errors.slice(); R.requests=[...new Set(h.requests)];
 fs.writeFileSync(OUT+'raw-s2.json',JSON.stringify(R,null,1));
 const brief=JSON.parse(JSON.stringify(R)); delete brief.impLs; delete brief.cleanLs; delete brief.corruptDraft.lsAfterLoad; console.log(JSON.stringify(brief,null,0)); await close();
})().catch(e=>{console.error(e);process.exit(1)});
