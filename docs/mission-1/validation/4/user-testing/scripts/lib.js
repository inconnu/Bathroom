const { chromium } = require('/Users/craigkelley/Projects/Bathroom/node_modules/playwright');
const URL='http://localhost:5318/';
const OUT='/Users/craigkelley/Projects/Bathroom/docs/mission-1/validation/4/user-testing/';
async function open(){
  const browser=await chromium.launch();
  const page=await browser.newPage({viewport:{width:1400,height:900}});
  const errors=[];
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errors.push(m.type()+': '+m.text())});
  page.on('pageerror',e=>errors.push('pageerror: '+e.message));
  await page.goto(URL); await page.evaluate(()=>localStorage.clear()); await page.reload();
  await page.waitForSelector('[data-testid=plan-svg]');
  const h={browser,page,errors};
  h.objs=()=>page.$$eval('[data-testid^="obj-"]',els=>els.map(e=>({id:e.dataset.testid.slice(4),kind:e.dataset.kind,cx:+e.dataset.cx,cy:+e.dataset.cy,w:+e.dataset.w,d:+e.dataset.d,rot:+e.dataset.rot,sel:e.dataset.selected,issue:e.dataset.issue||null})));
  h.obj=async id=>(await h.objs()).find(o=>o.id===id);
  h.xf=()=>page.$eval('[data-testid=plan-svg]',s=>{const r=s.getBoundingClientRect();return{l:r.left,t:r.top,s:+s.dataset.scale,tx:+s.dataset.tx,ty:+s.dataset.ty}});
  h.scr=async(x,y)=>{const f=await h.xf();return[f.l+f.tx+x*f.s,f.t+f.ty+y*f.s]};
  h.drag=async(x0,y0,x1,y1,steps=10)=>{const a=await h.scr(x0,y0),b=await h.scr(x1,y1);await page.mouse.move(...a);await page.mouse.down();await page.mouse.move(...b,{steps});await page.mouse.up();await page.waitForTimeout(50)};
  h.dragEl=async(sel,dx,dy,steps=10)=>{const bb=await page.locator(sel).boundingBox();const f=await h.xf();const x=bb.x+bb.width/2,y=bb.y+bb.height/2;await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx*f.s,y+dy*f.s,{steps});await page.mouse.up();await page.waitForTimeout(50)};
  h.shot=n=>page.screenshot({path:OUT+n});
  h.issues=()=>page.$$eval('[data-testid=issues-panel] [data-testid^="issue-"]',els=>els.map(e=>e.dataset.testid+' | '+e.textContent.trim()));
  h.click=t=>page.click(`[data-testid=${t}]`);
  return h;
}
module.exports={open,OUT};
