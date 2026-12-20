const {open,OUT}=require('./lib');const fs=require('fs');
(async()=>{const h=await open();const p=h.page;const R={};
await h.to3d();await h.click('walk-toggle');await p.waitForTimeout(400);
let s=await h.hold('KeyS',4000);R.pos=s.at(-1);
const bb=await p.locator('[data-testid=three-canvas]').boundingBox();R.canvas=bb;
await h.shot('002-11-walk-south-end-facing-bed-s.png');
// scan columns: centre column (through opening) and a column on solid wall left of opening
const b64=fs.readFileSync(OUT+'002-11-walk-south-end-facing-bed-s.png').toString('base64');
const p2=await h.browser.newPage();
R.scan=await p2.evaluate(async([src,bb])=>{const img=new Image();img.src=src;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const g=c.getContext('2d');g.drawImage(img,0,0);
 const px=(x,y)=>Array.from(g.getImageData(x,y,1,1).data.slice(0,3));
 const col=x=>{const out=[];let prev=null;for(let y=Math.ceil(bb.y);y<bb.y+bb.height;y++){const v=px(x,y).join(',');if(v!==prev){out.push([y,v]);prev=v}}return out};
 const row=y=>{const out=[];let prev=null;for(let x=Math.ceil(bb.x);x<bb.x+bb.width;x++){const v=px(x,y).join(',');if(v!==prev){out.push([x,v]);prev=v}}return out};
 const cx=Math.round(bb.x+bb.width/2), cy=Math.round(bb.y+bb.height/2);
 return {cx,cy,colCentre:col(cx),colSide:col(cx-250),rowAtHorizon:row(cy)}},['data:image/png;base64,'+b64,bb]);
await p2.close();
R.errors=h.errors;fs.writeFileSync(OUT+'002b-height-results.json',JSON.stringify(R,null,1));console.log(JSON.stringify(R));await h.browser.close();})();
