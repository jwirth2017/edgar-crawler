// Finished still from a fixed camera (start `npx vite preview --port 4173` first):
//   NODE_PATH=$(npm root -g) node tools/photo.cjs out.png <exposures> <width> <height> <camera> <hour> <house>
const { chromium } = require('playwright'); const C=require('./cameras.cjs');
const [out,N=24,w=960,h=640,cam='2-three-quarter',hour='',H='arrowhead']=process.argv.slice(2);
(async()=>{const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});const p=await b.newPage({viewport:{width:+w,height:+h}});
p.on('pageerror',e=>console.log('ERR',e.message));p.on('console',m=>{if(m.type()==='error'||/did not load/.test(m.text()))console.log(m.text().slice(0,900))});
await p.goto(`http://localhost:${process.env.PORT||4173}/index.html?house=${H}&static=1${process.env.Q||''}`);await p.waitForFunction(()=>window.__house&&window.__estimate,null,{timeout:120000});
await p.addStyleTag({content:'body>*:not(#app):not(script){display:none!important}#labels{display:none!important}'});
const s={...C[H][cam]};if(hour)s.hour=+hour;const t=Date.now();
const info=await p.evaluate(async([s,N])=>{const h=window.__house,c=h.camera;const ti=document.getElementById('time');ti.min=4;ti.value=s.hour;ti.dispatchEvent(new Event('input'));h.setPhase(s.ph||1);
if(!c.__up){const f=Object.getPrototypeOf(c).updateProjectionMatrix;c.updateProjectionMatrix=function(){f.call(this);this.projectionMatrix.elements[9]+=this.__shift||0;this.projectionMatrixInverse.copy(this.projectionMatrix).invert();};c.__up=1;}
c.__shift=s.shift;c.fov=s.fov;if(s.at)h.goPreset({type:'walk',level:s.level,at:s.at,look:s.look,pitch:0});else h.goPreset({type:'orbit',eye:[s.e[0],s.e[1],s.z],target:[s.l[0],s.l[1],s.tz??s.z]});
c.updateProjectionMatrix();h.render(1);await new Promise(r=>setTimeout(r,30));h.render(2);
return h.info();},[s,+N]);
const step=i=>p.evaluate(i=>{const h=window.__house;if(i)h.more();else h.develop(1);const g=document.querySelector('canvas').getContext('webgl2');g.finish();g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,new Uint8Array(4));},i);
for(let i=0;i<+N;i++){await step(i);if(i&&i%999==0){await p.screenshot({path:out,timeout:120000});console.log(i,Date.now()-t);}}
console.log(JSON.stringify(info).slice(0,500));await p.screenshot({path:out,timeout:120000});console.log(Date.now()-t,'ms');await b.close();})();
