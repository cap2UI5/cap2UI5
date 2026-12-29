// The images in gallery/screens: each sample's first screen, taken from the
// real app. Run while `npm run gallery` serves this directory (or point
// GALLERY_URL at another cap2UI5 server that has the samples).
// MISSING=1 takes only those that have no image yet, ONLY=494 a single one.
import {chromium} from "playwright";
import fs from "node:fs";
const base=process.env.GALLERY_URL||"http://127.0.0.1:4004/";
const queue=JSON.parse(fs.readFileSync("app/playground/catalog.json")).catalog
  .filter(x=>!process.env.MISSING || !fs.existsSync("gallery/screens/"+x.id+".jpg"))
  .filter(x=>!process.env.ONLY || x.id===process.env.ONLY);
fs.mkdirSync("gallery/screens",{recursive:true});
const browser=await chromium.launch(process.env.PW_CHROMIUM?{executablePath:process.env.PW_CHROMIUM}:{});
const context=await browser.newContext({viewport:{width:840,height:510},deviceScaleFactor:0.6,httpCredentials:{username:"alice",password:""}});
try {
  await Promise.all(Array.from({length:4},async()=>{
    while(queue.length){
      const {id,app}=queue.shift();
      const page=await context.newPage();
      try{
        page.on("pageerror",e=>console.warn(id,e.message.slice(0,120)));
        page.on("response",r=>{if(r.status()>=400)console.warn(id,r.status(),r.url().slice(0,155))});
        await page.goto(base+"rest/root/z2ui5?app_start="+app,{waitUntil:"domcontentloaded"});
        await page.waitForSelector(".sapUiView, .sapMDialog, .sapMPopover",{timeout:16000});
        await page.evaluate(()=>document.fonts.ready);
        await page.waitForTimeout(500);
        await page.screenshot({path:"gallery/screens/"+id+".jpg",type:"jpeg",quality:80});
      }catch(e){console.warn(id,e.message.split("\n")[0])}
      finally{await page.close()}
    }
  }));
}finally{await browser.close()}
