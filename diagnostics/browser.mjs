import {chromium} from 'playwright-core'
import {preview} from 'vite'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'

export async function check(run){
  const server=await preview({base:'/RNwave/',preview:{host:'127.0.0.1',port:0}})
  const browser=await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH}:{channel:'chrome'})
  try{
    await mkdir('.test-output',{recursive:true})
    const errors=[]
    const open=async(width,height,touch=false)=>{
      const page=await browser.newPage({viewport:{width,height},hasTouch:touch})
      page.setDefaultTimeout(5000)
      page.on('pageerror',err=>errors.push(err.message))
      page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
      await page.goto(server.resolvedUrls.local[0])
      await page.locator('.deck').waitFor()
      await page.evaluate(()=>document.fonts.ready)
      return page
    }
    await run(open)
    assert.deepEqual(errors,[])
  }finally{
    await browser.close()
    await new Promise(resolve=>server.httpServer.close(resolve))
  }
}
