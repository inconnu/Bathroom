const { chromium } = require('/Users/craigkelley/Projects/Bathroom/node_modules/playwright');
const URL='http://localhost:5318/';
const OUT='/Users/craigkelley/Projects/Bathroom/docs/mission-1/validation/3/user-testing/';
let browser;
async function open(opts={}){
  browser=browser||await chromium.launch();
  const context=await browser.newContext({viewport:{width:1400,height:900},acceptDownloads:true});
  const page=await context.newPage();
  const errors=[],requests=[];
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errors.push(m.type()+': '+m.text())});
  page.on('pageerror',e=>errors.push('pageerror: '+e.message));
  context.on('request',r=>requests.push(r.method()+' '+r.url()));
  if(opts.init) await context.addInitScript(opts.init);
  await page.goto(URL);
  await page.waitForSelector('[data-testid=plan-svg]');
  const h={browser,context,page,errors,requests};
  h.objs=()=>page.$$eval('[data-testid^="obj-"]',els=>els.map(e=>({id:e.dataset.testid.slice(4),kind:e.dataset.kind,cx:+e.dataset.cx,cy:+e.dataset.cy,w:+e.dataset.w,d:+e.dataset.d,rot:+e.dataset.rot,issue:e.dataset.issue||null})).sort((a,b)=>a.id<b.id?-1:1));
  h.obj=async id=>(await h.objs()).find(o=>o.id===id);
  h.xf=()=>page.$eval('[data-testid=plan-svg]',s=>{const r=s.getBoundingClientRect();return{l:r.left,t:r.top,s:+s.dataset.scale,tx:+s.dataset.tx,ty:+s.dataset.ty}});
  h.scr=async(x,y)=>{const f=await h.xf();return[f.l+f.tx+x*f.s,f.t+f.ty+y*f.s]};
  h.dragEl=async(sel,dx,dy,steps=10)=>{const bb=await page.locator(sel).boundingBox();const f=await h.xf();const x=bb.x+bb.width/2,y=bb.y+bb.height/2;await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx*f.s,y+dy*f.s,{steps});await page.mouse.up();await page.waitForTimeout(80)};
  h.shot=n=>page.screenshot({path:OUT+n});
  h.click=async t=>{await page.click(`[data-testid=${t}]`);await page.waitForTimeout(80)};
  h.select=async id=>{const bb=await page.locator(`[data-testid=obj-${id}]`).boundingBox();await page.mouse.click(bb.x+bb.width/2,bb.y+bb.height/2);await page.waitForTimeout(80)};
  h.setName=async n=>{await page.fill('[data-testid=config-name]',n)};
  h.items=()=>page.$$eval('[data-testid^="config-item-"]',els=>els.map(e=>({id:e.dataset.id,name:e.dataset.name,active:e.dataset.active})));
  h.ls=()=>page.evaluate(()=>{const o={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);o[k]=localStorage.getItem(k)}return o});
  h.toast=()=>page.$eval('[data-testid=toast]',t=>({hidden:t.hidden||getComputedStyle(t).display==='none',kind:t.dataset.kind,text:t.textContent.trim()}));
  h.prop=async(p,v)=>{await page.fill(`[data-testid=prop-${p}]`,String(v));await page.press(`[data-testid=prop-${p}]`,'Enter');await page.waitForTimeout(80)};
  h.stack=()=>page.$eval('[data-testid=wall-stack]',e=>({imm:e.dataset.immutable,bbox:(e.getBBox?(()=>{const b=e.getBBox();return[b.x,b.y,b.width,b.height]})():null),html:e.outerHTML.slice(0,300)}));
  return h;
}
function fp(o){const r=o.rot%180!==0;const w=r?o.d:o.w,d=r?o.w:o.d;return{x0:o.cx-w/2,x1:o.cx+w/2,y0:o.cy-d/2,y1:o.cy+d/2}}
function hitsStack(o){const f=fp(o);return f.x0<48&&f.x1>0&&f.y0<184&&f.y1>180}
module.exports={open,OUT,fp,hitsStack,close:async()=>browser&&browser.close()};
