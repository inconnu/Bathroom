const {open,OUT,close}=require('./lib');const fs=require('fs');
(async()=>{const h=await open();const p=h.page;const f=OUT+'export-Export_Me.bathroom-plan.json';
 await p.getByTestId('input-import').setInputFiles(f); await p.waitForTimeout(250); const early=await h.ls(); await p.waitForTimeout(1000);
 const lsB=await h.ls();
 const diffEarly=Object.keys(lsB).filter(k=>early[k]!==lsB[k]);
 await p.getByTestId('input-import').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{"schemaVersion":1, layout: oops')}); await p.waitForTimeout(1200);
 const lsA=await h.ls(); const t=await h.toast();
 const r={diffEarly,toast:t,changed:Object.keys({...lsA,...lsB}).filter(k=>lsA[k]!==lsB[k]),errors:h.errors};
 fs.writeFileSync(OUT+'raw-s2b-malformed-recheck.json',JSON.stringify(r,null,1));console.log(r);await close();})();
