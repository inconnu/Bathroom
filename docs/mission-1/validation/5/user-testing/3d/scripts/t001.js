const {open,OUT}=require('./lib');const fs=require('fs');
(async()=>{const h=await open();const p=h.page;const R={};
// add a king bed so layout != starter, and select starter-toilet
await h.click('add-king-bed');await p.waitForTimeout(200);
await p.click('[data-testid=obj-starter-toilet]');await p.waitForTimeout(200);
R.objs2d=await h.objs();await h.shot('001-1-2d-after.png');
await h.to3d();R.cv3d=await h.cv();await h.shot('001-2-3d-after-orbit.png');R.red_orbit=await h.redCount('001-2-3d-after-orbit.png');
R.threeVisible=await p.isVisible('[data-testid=three-canvas]');R.planVisible=await p.isVisible('[data-testid=plan-svg]');
// tilt to top-down: drag downward on canvas
const bb=await p.locator('[data-testid=three-canvas]').boundingBox();const cx=bb.x+bb.width/2,cy=bb.y+bb.height/2;
await p.mouse.move(cx,cy);await p.mouse.down();await p.mouse.move(cx,cy+600,{steps:20});await p.mouse.up();await p.waitForTimeout(500);
R.camTop=await h.cv();await h.shot('001-3-3d-after-top.png');R.red_top=await h.redCount('001-3-3d-after-top.png');
// low side angle to see wall height
await p.mouse.move(cx,cy);await p.mouse.down();await p.mouse.move(cx+150,cy-350,{steps:20});await p.mouse.up();await p.waitForTimeout(500);
R.camLow=await h.cv();await h.shot('001-4-3d-after-low.png');
// Before phase in 3D
await h.click('phase-before');await p.waitForTimeout(800);R.cvBefore=await h.cv();await h.shot('001-5-3d-before.png');R.red_before=await h.redCount('001-5-3d-before.png');
await h.click('phase-after');await p.waitForTimeout(800);R.cvAfterAgain=await h.cv();
// back to 2D
await h.click('mode-2d');await p.waitForTimeout(500);R.planVisible2=await p.isVisible('[data-testid=plan-svg]');R.threeVisible2=await p.isVisible('[data-testid=three-canvas]').catch(()=>false);
R.objs2dAfter=await h.objs();R.sameLayout=JSON.stringify(R.objs2d)===JSON.stringify(R.objs2dAfter);
await h.shot('001-6-2d-returned.png');
R.errors=h.errors;fs.writeFileSync(OUT+'001-results.json',JSON.stringify(R,null,1));console.log(JSON.stringify(R,null,1));await h.browser.close();})();
