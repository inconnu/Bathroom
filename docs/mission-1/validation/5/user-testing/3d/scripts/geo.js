const { chromium } = require('/Users/craigkelley/Projects/Bathroom/node_modules/playwright');
(async()=>{
const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1400,height:900}});
await p.goto('http://localhost:5318/'); await p.waitForSelector('[data-testid=plan-svg]');
for(const ph of ['before','after']){
await p.click('[data-testid=phase-'+ph+']'); await p.waitForTimeout(200);
console.log('== '+ph);
console.log((await p.$$eval('[data-testid^=wall-]',els=>els.map(e=>`${e.dataset.testid} ${e.dataset.kind||''} x${e.dataset.x} y${e.dataset.y} w${e.dataset.w} h${e.dataset.h}`))).join('\n'));
console.log((await p.$$eval('[data-testid^=opening-]',els=>els.map(e=>`${e.dataset.testid} ${e.dataset.kind} wall=${e.dataset.wall} along=${e.dataset.along} width=${e.dataset.width}`))).join('\n'));
console.log((await p.$$eval('[data-testid^=room-]',els=>els.map(e=>e.dataset.testid+' '+JSON.stringify(e.dataset)))).join('\n'));
}
await b.close();})();
