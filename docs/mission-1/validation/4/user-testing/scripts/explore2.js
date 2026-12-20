const {open}=require('./lib.js');
(async()=>{const h=await open();const p=h.page;
await h.click('phase-after');
console.log(await p.$$eval('[data-testid^="opening-"],[data-testid^="barn-panel"],[data-testid^="wall-"]',els=>els.map(e=>e.dataset.testid+' '+JSON.stringify(e.dataset)+' '+e.outerHTML.slice(0,200))));
for(const k of ['closet-module','couch','mirror']){await h.click('add-'+k);await p.waitForTimeout(100);}
console.log(await h.objs());console.log(await h.issues());
console.log(await p.$$eval('[data-testid^="keep-clear"],[data-testid=plan-keep-clear]',els=>els.map(e=>e.dataset.testid+' '+JSON.stringify(e.dataset))));
await h.browser.close();})();
