const { chromium } = require('/Users/craigkelley/Projects/Bathroom/node_modules/playwright');
const OUT='/Users/craigkelley/Projects/Bathroom/docs/mission-1/validation/5/user-testing/3d/';
async function open(){
  const browser=await chromium.launch(); const page=await browser.newPage({viewport:{width:1400,height:900}});
  const log=[], errors=[], reqs=[];
  page.on('console',m=>{const t=m.type()+': '+m.text(); if(/GPU stall due to ReadPixels/.test(t))return; log.push(t); if(m.type()==='error'||m.type()==='warning')errors.push(t)});
  page.on('pageerror',e=>errors.push('pageerror: '+e.message));
  page.on('request',r=>reqs.push(r.url()));
  await page.goto('http://localhost:5318/'); await page.evaluate(()=>localStorage.clear()); await page.reload();
  await page.waitForSelector('[data-testid=plan-svg]');
  const h={browser,page,log,errors,reqs};
  h.objs=()=>page.$$eval('[data-testid^="obj-"]',els=>els.map(e=>({id:e.dataset.testid.slice(4),kind:e.dataset.kind,cx:+e.dataset.cx,cy:+e.dataset.cy,w:+e.dataset.w,d:+e.dataset.d,rot:+e.dataset.rot,sel:e.dataset.selected})));
  h.cv=()=>page.$eval('[data-testid=three-canvas]',e=>({...e.dataset}));
  h.cam=async()=>{const d=await h.cv();const [x,y,z]=d.camera.split(',').map(Number);return{x,y,z,yaw:+d.cameraYaw,mode:d.cameraMode}};
  h.shot=n=>page.screenshot({path:OUT+n});
  h.click=t=>page.click(`[data-testid=${t}]`);
  h.to3d=async()=>{await h.click('mode-3d');await page.waitForSelector('[data-testid=three-canvas]',{state:'visible'});await page.waitForTimeout(800)};
  // hold key until predicate or timeout; returns samples
  h.hold=async(key,ms,stop)=>{const s=[];await page.keyboard.down(key);const t0=Date.now();while(Date.now()-t0<ms){await page.waitForTimeout(50);const c=await h.cam();s.push(c);if(stop&&stop(c))break}await page.keyboard.up(key);await page.waitForTimeout(100);s.push(await h.cam());return s};
  h.redCount=async(file)=>{const fs=require('fs');const b64=fs.readFileSync(OUT+file).toString('base64');const p2=await browser.newPage();const r=await p2.evaluate(async src=>{const img=new Image();img.src=src;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const g=c.getContext('2d');g.drawImage(img,0,0);const d=g.getImageData(0,0,c.width,c.height).data;let n=0,minx=1e9,maxx=0,miny=1e9,maxy=0;for(let i=0;i<d.length;i+=4){if(d[i]>140&&d[i+1]<90&&d[i+2]<90){n++;const p=i/4,x=p%c.width,y=(p/c.width)|0;minx=Math.min(minx,x);maxx=Math.max(maxx,x);miny=Math.min(miny,y);maxy=Math.max(maxy,y)}}return{n,bbox:[minx,miny,maxx,maxy]}},'data:image/png;base64,'+b64);await p2.close();return r};
  return h;
}
module.exports={open,OUT};
