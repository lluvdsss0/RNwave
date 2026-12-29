import { useState, useEffect } from 'react'
import { Disc } from './Disc'
import { Slider } from './Controls'
import type { Voice, Project } from './model'
import type { Frame, Transport } from './transport'

function useDisplay(transport:Transport,bar:number,p:Project){
  const [image,setImage]=useState(()=>({frame:transport.frame(bar),spectrum:Array(10).fill(0) as number[]}))
  useEffect(()=>{
    let id=0, last=-1000, idle=false
    const reduce=matchMedia('(prefers-reduced-motion: reduce)')
    const data=new Uint8Array(1024)
    function draw(now:number){
      id=requestAnimationFrame(draw)
      if(now-last<(reduce.matches?120:24))return
      last=now
      const frame=transport.frame(bar)
      const master=transport.synth?.master
      master?.getByteFrequencyData(data)
      const spectrum=Array.from({length:10},(_,i)=>{
        const start=Math.floor(1.86**i)
        const end=Math.floor(1.86**(i+1))
        let max=0
        for(let k=start;k<end;k++)max=Math.max(max,data[k])
        return Math.round(max/255*9)
      })
      const quiet=!frame.playing && !frame.notes.some(n=>n.live) && !spectrum.some(Boolean)
      if(!quiet || !idle) setImage({frame,spectrum})
      idle=quiet
    }
    draw(performance.now())
    return ()=>cancelAnimationFrame(id)
  },[bar,p,transport])
  return image
}

const heart=['01100110','11111111','11111111','01111110','00111100','00011000']
const seconds=(x:number)=>String(Math.floor(x)).padStart(2,'0')
function Display({frame,spectrum,empty}:{frame:Frame,spectrum:number[],empty:boolean}){
  const {time,progress,scene,step}=frame
  const alternate=frame.mode==='auto'&&frame.playing&&time%8>5
  const track=empty?'edit → sequence':frame.countIn?'rec · '+Math.ceil(frame.countIn/4):frame.recording?'● rec':alternate?scene+' · '+(Math.floor(step/16)+1):'summer_06.mp3'
  return <div className="display">
    <div className="lcd">
      <svg viewBox="0 0 310 84" aria-hidden="true">
        {heart.flatMap((row,y)=>row.split('').map((ch,x)=>ch==='1'&&
          <rect key={x+'-'+y} x={12+x*5} y={12+y*5} width="4.3" height="4.3" fill="var(--pink)"/>))}
        {spectrum.map((level,x)=>Array.from({length:9},(_,i)=>
          <rect key={x+'-'+i} x={65+8.8*x} y={48-4.5*i} width="7.8" height="3.9"
            fill={level>i?(i>5?'var(--pink)':'var(--ink)'):'#d5ecff'}/>))}
        <g fill="currentColor">
          <rect x="260" y="12" width="32" height="14" rx="2" fill="none" stroke="currentColor" strokeWidth="2"/>
          <path d="M293 16h3v6h-3z M263 15h5v8h-5z M270 15h5v8h-5z M277 15h5v8h-5z M284 15h5v8h-5z"/>
          <path d="M17 63L29 69 17 75Z"/>
          <rect x="46" y="64" width="253" height="10" rx="5" stroke="currentColor" strokeWidth="2" fill="none"/>
          <rect x="46" y="64" width={253*progress} height="10" rx="5" />
        </g>
      </svg>
      <time>{seconds(time/60)}:{seconds(time%60)}</time>
      <span className={'track-name'+(track.length>13?' small':'')}>{track}</span>
    </div>
    <svg className="glint" viewBox="0 0 22 22" aria-hidden="true">
      <path d="M10 1h2v6h3v3h6v2h-6v3h-3v6h-2v-6H7v-3H1v-2h6V7h3z" fill="var(--pink)" stroke="var(--pink)"/>
      <path d="M9 9h4v4H9Z" fill="white"/>
    </svg>
  </div>
}

export function Player({transport,bar,voice,project:p,patch,openBar}:{
  transport:Transport,bar:number,voice:Voice,project:Project,patch:(patch:Partial<Project>)=>void,openBar:(i:number)=>void
}){
  const {frame,spectrum}=useDisplay(transport,bar,p)
  const current=frame.playing?Math.floor(frame.step/16)%4:bar
  return <section className="player" aria-label="Проигрыватель">
    <div className="deck">
      <button className="play" aria-label="Play" title="Play" onClick={()=>void transport.play()}><span/></button>
      <button className="stop" aria-label="Stop" title="Stop" onClick={()=>transport.stop()}><span/></button>
      <Slider vertical label="Master volume" value={p.master} change={master=>patch({master})}/>
      <Disc voice={voice} frame={frame}/>
      <button className="arm" title={'Echo · '+(p.echo?'on':'off')} aria-label="Echo" aria-pressed={p.echo} onClick={()=>patch({echo:!p.echo})}>
        <svg viewBox="0 0 161 284" aria-hidden="true">
          <path d="M109 47 C110 182 96 166 9 274" fill="none" stroke="white" strokeWidth={12} strokeLinecap="round" />
          <circle cx="109" cy="50" r="50" fill="var(--ink)"/><circle cx="109" cy="50" r="30" fill="var(--ice)"/>
          <path d="M109 50L59 32" stroke="var(--pink)" strokeWidth="23" strokeLinecap="round" />
        </svg>
      </button>
    </div>
    <div className="console">
      <h1 aria-label="listen to your nostalgia">
        <span><b>listen to</b></span><span><b>your</b></span><span><b>nostalgia</b></span>
      </h1>
      <div className="bars">
        {[0,1,2,3].map(i=><button key={i} title={'Открыть такт '+(i+1)} aria-label={'Открыть такт '+(i+1)} aria-pressed={current===i} onClick={()=>openBar(i)}>{i+1}</button>)}
      </div>
      <div className="modes">
        {(['manual','auto'] as const).map(mode=><button key={mode} aria-pressed={p.mode===mode}
          onClick={()=>patch({mode})}>{mode}</button>)}
      </div>
      <Display frame={frame} spectrum={spectrum} empty={!p.notes.length}/>
      <div className="tempo"><span>{p.bpm} bpm</span>
        <Slider value={(p.bpm-64)/104} label="BPM" display={p.bpm+' bpm'} change={v=>patch({bpm:64+Math.round(v*104)})}/>
      </div>
    </div>
  </section>
}
