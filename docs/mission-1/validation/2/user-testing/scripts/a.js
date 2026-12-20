const {open}=require('./lib.js');
const fp=o=>{const sw=o.rot%180===0;const W=sw?o.w:o.d,D=sw?o.d:o.w;return{x0:o.cx-W/2,x1:o.cx+W/2,y0:o.cy-D/2,y1:o.cy+D/2}};
const inside=o=>{const f=fp(o);const inB=f.x0>=0&&f.x1<=95&&f.y0>=152&&f.y1<=276;const stack=f.x0<48&&f.x1>0&&f.y0<184&&f.y1>180;return inB&&!stack};
(async()=>{const h=await open();const p=h.page;const R={};
for(const k of ['bathtub','toilet','counter']){const before=(await h.objs()).map(o=>o.id);await h.click('add-'+k);await p.waitForTimeout(100);
 const n=(await h.objs()).filter(o=>!before.includes(o.id));R['add_'+k]=n.map(o=>({...o,fp:fp(o),inside:inside(o)}));
 await h.shot(`fix001-add-${k}.png`);}
console.log(JSON.stringify(R,null,1));
console.log(await h.issues());
console.log(h.errors);await h.browser.close();})();
