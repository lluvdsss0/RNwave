import { useEffect, useRef, type CSSProperties } from 'react'
import { names, waves, type Wave, type Voice, type Channel } from './model'
import type { Transport } from './transport'

const cap = (v:number)=>Math.min(1,Math.max(0,v))
type Param = { value:number; label:string; change:(n:number)=>void }

export function Slider({value,label,change,vertical,display}:Param & {vertical?:boolean;display?:string}) {
  const ratio=(value*100).toFixed(2)+'%'
  const val=display??Math.round(value*100)+'%'
  return <div className={'slider'+(vertical?' vertical':'')} style={{'--ratio':ratio} as CSSProperties}>
    <div className="track"><span className="thumb" /><output aria-hidden="true">{val}</output></div>
    <input type="range" min={0} max={1000} step={1} value={Math.round(value*1000)}
      aria-label={label} aria-valuetext={val} aria-orientation={vertical?'vertical':'horizontal'}
      onChange={event=>change(event.currentTarget.valueAsNumber/1000)}
      onKeyDown={e=>{
        if(e.key.startsWith('Arrow')){
          e.preventDefault()
          change(cap(value+(['ArrowUp','ArrowRight'].includes(e.key)?1:-1)*.01))
        }
      }}/>
  </div>
}

const ticks=Array.from({length:10},(_,i)=>
  <text key={i} x="50" y="14" textAnchor="middle" fill="currentColor"
    transform={'rotate('+(i*36)+' 50 50)'} fontSize="15" fontWeight="bold">{i+1}</text>)
function Dial({value,label,change}:Param){
  const origin=useRef<{x:number,y:number,v:number}>()
  const ref=useRef<HTMLDivElement>(null)
  const val=(1+9*value).toFixed(1)
  useEffect(()=>{
    const el=ref.current!
    const wheel=(e:WheelEvent)=>{
      if(document.activeElement!==el) return
      e.preventDefault()
      change(cap(value-Math.sign(e.deltaY)/18))
    }
    el.addEventListener('wheel',wheel,{passive:false})
    return ()=>el.removeEventListener('wheel',wheel)
  },[value,change])
  return <div ref={ref} className="dial" tabIndex={0} role="slider" aria-label={label}
    aria-valuemin={1} aria-valuemax={10} aria-valuenow={Number(val)} title={label+' · '+val}
    onPointerDown={e=>{
      const el=e.currentTarget
      el.focus({preventScroll:true})
      el.setPointerCapture(e.pointerId)
      origin.current={x:e.clientX,y:e.clientY,v:value}
    }}
    onPointerMove={e=>{
      if(!origin.current||!e.currentTarget.hasPointerCapture(e.pointerId))return
      const {x,y,v}=origin.current
      change(cap(v+(y-e.clientY+e.clientX-x)/150))
    }}
    onLostPointerCapture={()=>{origin.current=undefined}}
    onKeyDown={e=>{
      const commands:Record<string,number>={ArrowRight:value+.025,ArrowUp:value+.025,ArrowLeft:value-.025,ArrowDown:value-.025,Home:0,End:1}
      if(e.key in commands){e.preventDefault();change(cap(commands[e.key]))}
    }}>
    <svg viewBox="0 0 100 100" aria-hidden="true">
      {ticks}
      <circle cx="50" cy="50" r="30" fill="var(--pink)"/>
      <path d="M50 24V43" stroke="white" strokeWidth="3" strokeLinecap="round" transform={'rotate('+((value-.5)*310)+' 50 50)'}/>
      <text x="50" y="64" textAnchor="middle" fontSize="17" fill="white">{label}</text>
    </svg>
    <output aria-hidden="true">{val}</output>
  </div>
}

export function Meter({voice,transport}:{voice?:Voice,transport:Transport}) {
  const node=useRef<HTMLSpanElement>(null)
  useEffect(()=>{
    let raf=0,last=0,level=0
    const reduce=matchMedia('(prefers-reduced-motion: reduce)')
    const data=new Float32Array(1024)
    function sample(now:number){
      raf=requestAnimationFrame(sample)
      if(now-last<(reduce.matches?160:38))return
      last=now
      const analyser=voice?transport.synth?.meters[voice]:transport.synth?.master
      if(!analyser)return
      analyser.getFloatTimeDomainData(data)
      let peak=0
      for(const v of data)peak=Math.max(peak,Math.abs(v))
      level=Math.max(peak,level*.78)
      const off=100-Math.round(10*cap(1+Math.log10(level+.000001)/2.3))*10
      node.current!.style.setProperty('--off',off+'%')
    }
    raf=requestAnimationFrame(sample)
    return ()=>cancelAnimationFrame(raf)
  },[transport,voice])
  return <span aria-hidden="true" ref={node} className={'meter '+(voice?'level':'stereo')}><i/><i/></span>
}

function SpectrumIcon(){
  return <svg viewBox="0 0 40 30" className="eq-icon" aria-hidden="true">
    {[1,2,5,3,1].map((n,x)=>Array.from({length:n},(_,i)=>
      <rect key={x+'-'+i} x={x*8} y={24-i*6} width="6.8" height="4.8" fill="currentColor"/>))}
  </svg>
}

type StripProps={
  voice:Voice, c:Channel, active:boolean, transport:Transport, collapsed:boolean
  select:()=>void, toggle:()=>void, change:(patch:Partial<Channel>)=>void
}
export function Strip({voice,c,active,transport,collapsed,select,toggle,change}:StripProps){
  const name='0'+voice+' '+names[voice-1]
  return <section className={'strip'+(active?' chosen':'')} aria-label={name}>
    <div className="strip-head">
      <button className="voice" aria-pressed={active} onClick={select}><SpectrumIcon/>{name}</button>
      <span className="dots" aria-hidden="true"/>
      <button aria-pressed={c.muted} className="tiny" title="Mute" aria-label={'Mute '+name} onClick={()=>change({muted:!c.muted})}>m</button>
      <button aria-pressed={c.solo} className="tiny" title="Solo" aria-label={'Solo '+name} onClick={()=>change({solo:!c.solo})}>s</button>
      <button className="tiny" aria-expanded={!collapsed} title={collapsed?'Развернуть':'Свернуть'} onClick={toggle}>{collapsed?'+':'−'}</button>
    </div>
    {!collapsed&&<div className="strip-body">
      <div className="bank">
        {(['volume','decay','filter','release'] as const).map(param=>
          <div className="strip-line" key={param}><span>{param}</span>
            <Slider label={param} value={c[param]} change={v=>change({[param]:v})}/></div>)}
        <div className="dials">
          {(['gain','tone','res'] as const).map(key=><Dial key={key} label={key} value={c[key]} change={v=>change({[key]:v})}/>)}
        </div>
      </div>
      <Meter voice={voice} transport={transport}/>
    </div>}
  </section>
}

const shapes=[
  ['M4 35 H33 V8 H56 V35 H94 V8 H114 V35 H142',[[4,35],[33,8],[56,8],[75,35],[94,8],[114,8],[142,35]]],
  ['M8 28 Q24 5 41 5 Q58 5 73 25 T102 40 Q118 40 137 19',[[8,28],[41,5],[73,25],[102,40],[137,19]]],
  ['M7 29 L57 6 V38 L87 27 L138 5 V34',[[7,29],[57,6],[57,38],[87,27],[138,5],[138,34]]],
  ['M54 29 L83 4 L97 36 Z',[[54,29],[83,4],[97,36]]],
] as const
export function WaveTabs({wave,set}:{wave:Wave,set:(w:Wave)=>void}){
  return <section className="waves" aria-label="Форма волны">
    {waves.map((w,i)=><button key={w} aria-pressed={w===wave} onClick={()=>set(w)}>
      <svg viewBox="0 0 146 44" aria-hidden="true">
        <path d={shapes[i][0]} fill="none" stroke="currentColor" strokeWidth={5} />
        {shapes[i][1].map(([x,y])=><circle key={x+','+y} cx={x} cy={y} r={8} fill="currentColor"/>)}
      </svg>{w}</button>)}
  </section>
}
