const { chromium } = require('/Users/craigkelley/Projects/Bathroom/node_modules/playwright');
(async()=>{
const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1400,height:900}});
p.on('console',m=>console.log('CONSOLE',m.type(),m.text().slice(0,150)));
p.on('pageerror',e=>console.log('PAGEERR',e.message));
p.on('request',r=>console.log('REQ',r.url()));
await p.goto('http://localhost:5318/'); await p.waitForSelector('[data-testid=plan-svg]');
console.log(await p.$$eval('[data-testid]',els=>els.map(e=>e.dataset.testid).filter(t=>!/^(wall|opening|room|dim|est)/.test(t)).join(' ')));
console.log(await p.$eval('[data-testid=wall-stack]',e=>e.outerHTML.slice(0,400)));
console.log(await p.$eval('[data-testid=opening-barn-s]',e=>e.outerHTML.slice(0,400)));
console.log('--- click 3d');
await p.click('[data-testid=mode-3d]'); await p.waitForSelector('[data-testid=three-canvas]'); await p.waitForTimeout(1500);
console.log(await p.$eval('[data-testid=three-canvas]',e=>JSON.stringify(e.dataset)));
console.log(await p.$$eval('button',els=>els.map(e=>e.dataset.testid+':'+(e.disabled?'D':'E')+(e.offsetParent?'':'(hidden)')).join(' ')));
await b.close();})();
