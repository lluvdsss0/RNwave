import {check} from './browser.mjs'
import assert from 'node:assert/strict'

// DOM positions measured against the approved 1086 × 1448 reference.
const reference={
  '.window':[32,0,1022,1439],
  '.deck':[55,151,511,432],
  '.cd':[143,158,403,412],
  '.display':[599,404,424,126],
  '.waves':[49,601,988,92],
  '.strip':[47,713,491,306],
  '.strip:nth-child(3)':[47,1031,491,324],
  footer:[32,1390,1022,49]
}
function near(actual,expected,description,tolerance=3){
  actual.forEach((value,i)=>assert.ok(Math.abs(value-expected[i])<=tolerance,
    description+' expected '+expected+' got '+actual))
}

await check(async open=>{
  for(const [w,h] of [[1086,1448],[1440,900],[1280,720],[768,1024],[390,844],[320,760]]){
    const p=await open(w,h,w<701)
    const details=await p.evaluate(selectors=>Object.fromEntries(selectors.map(selector=>{
      const {x,y,width,height}=document.querySelector(selector).getBoundingClientRect()
      return [selector,[x,y,width,height].map(Math.round)]
    })),Object.keys(reference))
    const centers=selector=>p.locator(selector).evaluateAll(items=>items.map(el=>{
      const {x,y,width,height}=el.getBoundingClientRect()
      return [Math.round(x+width/2),Math.round(y+height/2)]
    }))
    const knobs=await centers('.dial')
    const tracks=await centers('.strip .track')
    assert.equal(tracks.length,16)
    assert.equal(knobs.length,12)
    assert.deepEqual(await p.locator('.cd text').allTextContents(),Array.from({length:16},(_,i)=>String(i+1)))
    assert.equal(await p.locator('.dial text').count(),12*11)
    assert.ok([...knobs,...tracks].every(([x,y])=>x>0 && x<w && y>0 && y<details.footer[1]))
    if(w===1086){
      for(const [key,box] of Object.entries(reference)) near(details[key],box,key)
      for(let i=0;i<4;i++){
        const right=i%2, lower=i>=2
        const dialX=right?[658,784,912]:[156,282,409]
        const trackY=lower?[1102,1134,1165,1197]:[782,813,844,875]
        dialX.forEach((x,j)=>near(knobs[i*3+j],[x,lower?1279:949],'dial '+i+'.'+j))
        trackY.forEach((y,j)=>near(tracks[i*4+j],[right?809:308,y],'track '+i+'.'+j))
      }
      console.log('Reference blocks, 16 tracks and 12 dials within 3 CSS pixels',details)
    }
    await p.screenshot({path:'.test-output/layout-'+w+'.png',fullPage:true})
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),w)
    if(w===1086||w===390||w===320){
      if(w<701)await p.locator('.bars button').nth(1).tap()
      else await p.locator('.bars button').nth(1).click()
      await p.locator('.seq').waitFor()
      await p.screenshot({path:'.test-output/editor-'+w+'.png'})
      if(w<701){
        await p.locator('.seq-tip button').tap()
        const cell=p.locator('[data-step="17"][data-midi="70"]')
        await cell.tap()
        assert.equal(await cell.getAttribute('aria-pressed'),'true')
        await cell.tap()
        assert.equal(await cell.getAttribute('aria-pressed'),'false')
      }
    }
    console.log(w+' × '+h+' OK')
    await p.close()
  }
})
