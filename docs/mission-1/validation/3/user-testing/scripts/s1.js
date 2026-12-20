const {open,OUT,close}=require('./lib');const fs=require('fs');
(async()=>{const R={};const h=await open();const p=h.page;
 R.initial=await h.objs(); R.initialItems=await h.items(); R.toolbarTestids=await p.$$eval('[data-testid=configs-panel] [data-testid]',e=>e.map(x=>x.dataset.testid));
 // STORE-001
 await h.dragEl('[data-testid=obj-starter-toilet]',0,6); R.afterMove=await h.objs();
 await h.setName('Plan One'); await h.click('btn-save'); R.toastSave=await h.toast(); R.items1=await h.items(); R.ls1=await h.ls();
 await h.shot('s001-saved.png');
 const saved=await h.objs();
 await h.select('starter-tub'); await h.click('btn-rotate'); await h.select('starter-counter'); await h.click('btn-delete'); R.edited=await h.objs();
 await h.shot('s001-edited.png');
 const id1=R.items1[0].id; await h.click('config-item-'+id1); R.loaded=await h.objs(); R.loadedEqual=JSON.stringify(R.loaded.map(o=>({...o,issue:null})))===JSON.stringify(saved.map(o=>({...o,issue:null})));
 R.phaseAfterLoad=await p.$eval('[data-testid=plan-svg]',s=>s.dataset.phase);
 await h.shot('s001-loaded.png');
 // STORE-002
 await h.setName(''); await h.click('btn-save-as'); R.toastSaveAs=await h.toast(); R.items2=await h.items(); R.ls2=await h.ls();
 const cfg1Before=R.ls1['bathroom-planner:config:'+id1]; R.cfg1Unchanged=R.ls2['bathroom-planner:config:'+id1]===cfg1Before;
 await h.setName('Renamed Copy'); await h.click('btn-rename'); R.toastRename=await h.toast(); R.items3=await h.items(); R.ls3=await h.ls();
 await h.shot('s002-renamed.png');
 const active=R.items3.find(i=>i.active==='true'); R.activeAfterRename=active;
 await h.click('btn-delete-config'); R.confirmVisible=await p.isVisible('[data-testid=confirm-delete]'); await h.shot('s002-confirm.png');
 R.itemsDuringConfirm=await h.items();
 await h.click('btn-confirm-delete'); R.toastDelete=await h.toast(); R.items4=await h.items(); R.ls4=await h.ls(); R.nameAfterDelete=await p.inputValue('[data-testid=config-name]');
 R.deletedKeyGone=!(('bathroom-planner:config:'+active.id) in R.ls4);
 await h.shot('s002-deleted.png');
 // STORE-003: active = Plan One
 await h.click('config-item-'+id1); await h.select('starter-toilet'); await h.prop('cx','30'); 
 const pre=await h.objs(); await p.waitForTimeout(1100); const preItems=await h.items(); const preName=await p.inputValue('[data-testid=config-name]');
 await p.reload(); await p.waitForSelector('[data-testid=plan-svg]'); await p.waitForTimeout(200);
 const post=await h.objs(); R.s3={pre,post,equal:JSON.stringify(pre.map(o=>({...o,issue:null})))===JSON.stringify(post.map(o=>({...o,issue:null}))),preItems,postItems:await h.items(),preName,postName:await p.inputValue('[data-testid=config-name]'),draft:JSON.parse((await h.ls())['bathroom-planner:draft']||'null')};
 await h.shot('s003-after-reload.png');
 R.errors=h.errors; R.requests=[...new Set(h.requests)];
 fs.writeFileSync(OUT+'raw-s1.json',JSON.stringify(R,null,1)); console.log(JSON.stringify(R,null,1).slice(0,9000)); await close();
})().catch(e=>{console.error(e);process.exit(1)});
