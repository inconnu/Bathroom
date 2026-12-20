const {open,OUT}=require('./lib');const fs=require('fs');
(async()=>{const h=await open();const p=h.page;const R={};
R.walkDisabled2d=await p.isDisabled('[data-testid=walk-toggle]');
await h.to3d();
const bb=await p.locator('[data-testid=three-canvas]').boundingBox();const cx=bb.x+bb.width/2,cy=bb.y+bb.height/2;
// ORBIT
R.orbit0=await h.cv();await h.shot('002-01-orbit-home.png');
await p.mouse.move(cx,cy);await p.mouse.down();await p.mouse.move(cx+300,cy,{steps:15});await p.mouse.up();await p.waitForTimeout(400);
R.orbitRotated=await h.cv();await h.shot('002-02-orbit-rotated.png');
await p.mouse.move(cx,cy);for(let i=0;i<5;i++){await p.mouse.wheel(0,-300);await p.waitForTimeout(80)}await p.waitForTimeout(500);
R.orbitZoomIn=await h.cv();await h.shot('002-03-orbit-zoomed-in.png');
for(let i=0;i<10;i++){await p.mouse.wheel(0,300);await p.waitForTimeout(80)}await p.waitForTimeout(500);
R.orbitZoomOut=await h.cv();await h.shot('002-04-orbit-zoomed-out.png');
// WALK
R.walkDisabled3d=await p.isDisabled('[data-testid=walk-toggle]');
await h.click('walk-toggle');await p.waitForTimeout(500);
R.walkPressed=await p.getAttribute('[data-testid=walk-toggle]','aria-pressed');
R.walkStart=await h.cam();await h.shot('002-05-walk-start-facing-barn-s.png');
// 1) strafe west into ext-w (solid wall with window) : expect x stops at ~9
let s=await h.hold('KeyA',4000,c=>false);R.westStop=s.at(-1);R.westMinX=Math.min(...s.map(c=>c.x));await h.shot('002-06-walk-west-wall.png');
// 2) walk north from x~9 into bed-s solid portion (x 0-50): expect y stops ~289
s=await h.hold('KeyW',3000);R.northAtWest=s.at(-1);R.northAtWestMinY=Math.min(...s.map(c=>c.y));await h.shot('002-07-walk-blocked-bed-s.png');
// 3) strafe east back to opening centre x~68
s=await h.hold('KeyD',3000,c=>c.x>=66);R.eastToOpening=s.at(-1);
// 4) walk north through barn-s into bathroom, then on through barn-n into NW bedroom, stop at ext-n
const track=[];s=await h.hold('KeyW',3000,c=>c.y<230);track.push(...s);R.inBathroom=s.at(-1);await h.shot('002-08-walk-in-bathroom.png');
s=await h.hold('KeyW',6000);track.push(...s);R.northEnd=s.at(-1);await h.shot('002-09-walk-north-end-ext-n.png');
R.trackYs=track.map(c=>c.y);R.trackXs=[...new Set(track.map(c=>c.x))];R.trackZs=[...new Set(track.map(c=>c.z))];
// 5) look: drag right on canvas (unlocked fallback)
R.yawBefore=(await h.cam()).yaw;
await p.mouse.move(cx,cy);await p.mouse.down();await p.mouse.move(cx+250,cy,{steps:15});await p.mouse.up();await p.waitForTimeout(300);
R.yawAfterDragRight=(await h.cam()).yaw;await h.shot('002-10-walk-looked-right.png');
// 6) move forward in looked direction; x should change
const before=await h.cam();s=await h.hold('KeyW',1500);R.fwdAfterLook={before,after:s.at(-1)};
// 7) S backward
s=await h.hold('KeyS',800);R.back=s.at(-1);
// 8) Escape exits to orbit
await p.keyboard.press('Escape');await p.waitForTimeout(400);R.afterEscape=await h.cv();R.walkPressedAfterEsc=await p.getAttribute('[data-testid=walk-toggle]','aria-pressed');
R.errors=h.errors;R.log=h.log.slice(0,20);
fs.writeFileSync(OUT+'002-results.json',JSON.stringify(R,null,1));const {trackYs,...rest}=R;console.log(JSON.stringify(rest,null,1));console.log('ys',trackYs.join(' '));await h.browser.close();})();
