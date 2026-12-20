const {open}=require('./lib.js');
(async()=>{const h=await open();const p=h.page;
console.log(await p.$$eval('[data-testid^="room-"]',els=>els.map(e=>e.dataset.testid+' '+JSON.stringify(e.dataset)+' '+(e.getAttribute('x')||'')+','+(e.getAttribute('y')||'')+' '+(e.getAttribute('width')||'')+'x'+(e.getAttribute('height')||'')+' '+(e.getAttribute('points')||e.getAttribute('d')||''))));
console.log(await p.$$eval('[data-testid]',els=>[...new Set(els.map(e=>e.dataset.testid))].join(' ')));
await h.click('add-king-bed');await p.waitForTimeout(100);
console.log(await h.objs());
console.log(await p.$$eval('[data-testid^="keep-clear"],[data-testid=plan-keep-clear]',els=>els.map(e=>e.dataset.testid+' '+JSON.stringify(e.dataset))));
await h.browser.close();})();
