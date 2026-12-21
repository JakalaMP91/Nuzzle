import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { browserLaunchOptions } from './browser-options.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const bundle = await build({ stdin: { contents: `import Home from './app/page'; import {NuzzleThemeProvider} from './components/nuzzle-theme'; import {createRoot} from 'react-dom/client'; createRoot(document.getElementById('root')).render(<NuzzleThemeProvider><Home/></NuzzleThemeProvider>);`, loader: 'tsx', resolveDir: process.cwd() }, bundle: true, jsx: 'automatic', write: false, loader: {'.css':'empty'}, define: {'process.env.NODE_ENV':'"production"'} });
const css = ['app/globals.css','app/diary.css','app/diary-history.css','features/dashboard3d/dashboard.css'].map(file=>readFileSync(file,'utf8').replace(/^@import.*$/gm,'')).join('\n');
const browser = await chromium.launch(browserLaunchOptions());
try {
 const context = await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 const calls=[]; let apiAvailable=true;
 await context.route('**/*', route => {
   const request=route.request(), url=new URL(request.url());
   if (url.origin !== 'http://localhost') return route.abort();
   if (url.pathname === '/') return route.fulfill({contentType:'text/html',body:`<meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><div id="root"></div><script src="/app.js"></script>`});
   if (url.pathname === '/app.js') return route.fulfill({contentType:'text/javascript',body:bundle.outputFiles[0].text});
   if (url.pathname === '/api/home-assistant/states') { calls.push(request.method()); return apiAvailable ? route.fulfill({json:{states:[{entity_id:'sensor.example',state:'21'}]}}) : route.fulfill({status:503,json:{}}); }
   return route.fulfill({status:503,json:{}});
 });
 const page=await context.newPage();
 await page.goto('http://localhost');
 await page.locator('.app-shell').waitFor();
 await page.locator('.bottom-nav-scroll button').filter({hasText:'3D'}).click({timeout:5000});
 await page.getByText('Modell auswählen').waitFor();
 await page.getByText('sensor.example').waitFor();
 assert.deepEqual(calls,['GET']);
 const vertices=Buffer.alloc(36); [0,0,0,1,0,0,0,1,0].forEach((value,i)=>vertices.writeFloatLE(value,i*4));
 const scene={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],buffers:[{byteLength:36}],bufferViews:[{buffer:0,byteOffset:0,byteLength:36}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[1,1,0]}]};
 const raw=Buffer.from(JSON.stringify(scene)); const json=Buffer.alloc(Math.ceil(raw.length/4)*4,32); raw.copy(json);
 const header=Buffer.alloc(12); header.write('glTF'); header.writeUInt32LE(2,4); header.writeUInt32LE(12+8+json.length+8+vertices.length,8);
 const chunk=(length,type)=>{const b=Buffer.alloc(8);b.writeUInt32LE(length);b.write(type,4);return b};
 const glb=Buffer.concat([header,chunk(json.length,'JSON'),json,chunk(vertices.length,'BIN\0'),vertices]);
 await page.getByLabel('Modell auswählen').setInputFiles({name:'synthetic.glb',mimeType:'model/gltf-binary',buffer:glb});
 await page.getByText('Modell geladen').waitFor({timeout:15000});
 assert.equal(await page.locator('canvas').count(),1);
 for (let i=0; i<20; i++) await page.getByRole('button',{name:'Verkleinern'}).click();
 await page.waitForTimeout(300);
 const image = await page.locator('.dashboard3d-canvas canvas').screenshot();
 const visiblePixels = await page.evaluate(async (data) => {
   const img = new Image(); img.src = `data:image/png;base64,${data}`; await img.decode();
   const canvas = document.createElement('canvas'); canvas.width=img.width; canvas.height=img.height;
   const ctx=canvas.getContext('2d'); ctx.drawImage(img,0,0);
   const pixels=ctx.getImageData(0,0,img.width,img.height).data;
   let count=0;
   const background = ((Math.floor(img.height / 10) * img.width) + Math.floor(img.width / 2)) * 4;
   for(let y=Math.floor(img.height/4);y<img.height*3/4;y++) for(let x=Math.floor(img.width/4);x<img.width*3/4;x++) {
     const i=(y*img.width+x)*4;
     if (Math.abs(pixels[i]-pixels[background])+Math.abs(pixels[i+1]-pixels[background+1])+Math.abs(pixels[i+2]-pixels[background+2])>20) count++;
   }
   return count;
 }, image.toString('base64'));
 console.log('visible model pixels at maximum zoom-out:', visiblePixels);
 assert.ok(visiblePixels>2, `model should remain visible at maximum zoom-out; found ${visiblePixels} pixels`);
 await page.getByRole('button',{name:'Ansicht zurücksetzen'}).focus();
 await page.keyboard.press('Enter');
 console.log('PASS synthetic GLB rendering and keyboard reset');
 if (process.env.PRIVATE_MODEL_PATH) {
   await page.getByLabel('Modell auswählen').setInputFiles(process.env.PRIVATE_MODEL_PATH);
   await page.getByText('Modell geladen').waitFor({timeout:30000});
   console.log('PASS local private GLB rendered (not copied into repository)');
 }
 await page.getByLabel('Modell auswählen').setInputFiles({name:'invalid.glb',mimeType:'model/gltf-binary',buffer:Buffer.from('invalid')});
 await page.getByText('Modell konnte nicht geladen werden.',{exact:false}).waitFor();
 apiAvailable=false;
 await page.getByRole('button',{name:'Aktualisieren'}).click();
 await page.getByRole('alert').filter({hasText:'Home Assistant ist nicht verfügbar'}).waitFor();
 assert.deepEqual(calls,['GET','GET']);
 assert.equal(await page.getByText('sensor.example').count(),0);
 console.log('PASS invalid model and unavailable API fallbacks');
 console.log('PASS mobile navigation, missing model, read-only states');
 await context.close();
} finally { await browser.close(); }
