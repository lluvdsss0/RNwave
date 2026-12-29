import { useEffect, useRef } from 'react'
import { voices, type Voice } from './model'
import type { Frame } from './transport'

const tau = Math.PI * 2
function point(step:number,r:number){
  const a=step*tau/16
  return [200+Math.sin(a)*r,200-Math.cos(a)*r] as const
}
function radius(midi:number,v:Voice) {
  if(v===4) return 167
  if(v===3) return 47+Math.min(18,Math.max(0,(midi-32)*.92))
  // Keep the main octave large and give high/low notes a distinct radius too.
  const p=Math.tanh((midi-66)/7)
  return v===2 ? 92+p*42 : 115+p*52
}
const ticks = Array.from({length:16},(_,i)=>{
  // Leave the two marks under the tonearm legible.
  const labelRadius=i===3 || i===4 ? 158 : 181
  const [x,y]=point(i,labelRadius-11),[a,b]=point(i,40),[u,v]=point(i,labelRadius)
  return <g key={i}>
    <line x1={a} y1={b} x2={x} y2={y} stroke="#3266ce" opacity={i%4?.56:1} strokeWidth={i%4?.85:1.55}/>
    <text x={u} y={v+5.8} textAnchor="middle" fill="#2157d0" fontSize="17.5" fontWeight="bold">{i+1}</text>
  </g>
})

function paint(ctx:CanvasRenderingContext2D,frame:Frame,active:Voice,reduce:boolean){
  ctx.clearRect(0,0,400,400)
  const phase=frame.step%16
  for(const v of [...voices.filter(x=>x!==active),active]){
    const notes=frame.notes.filter(n=>n.voice===v)
    const color=v===active?'#ff3e9f':v===3?'#5ea8ff':'#2572ed'
    ctx.lineWidth=v===active?4:1.7
    ctx.strokeStyle=color
    ctx.fillStyle=color
    ctx.lineCap='round'
    let prev: {x:number,y:number,step:number}|undefined
    for(const n of notes){
      const [x,y]=point(n.step,radius(n.midi,v))
      const weight=(v===active?7.2:v===4?2:4.15)*(.56+.48*n.velocity)
      const glow=n.live?n.flash??0:frame.playing && !reduce && phase>=n.step ? Math.max(0,1-(phase-n.step)*.76):0
      if(!n.live && v!==4){
        if(prev && n.step>prev.step && n.step-prev.step<=2){
          ctx.beginPath()
          ctx.moveTo(prev.x,prev.y)
          const [midX,midY]=point((n.step+prev.step)/2,(Math.hypot(x-200,y-200)+Math.hypot(prev.x-200,prev.y-200))*.52)
          ctx.quadraticCurveTo(midX,midY,x,y)
          ctx.stroke()
        }
        prev={x,y,step:n.step}
      }
      ctx.save()
      ctx.globalAlpha=.6+.4*n.velocity
      if(glow>0) {
        ctx.shadowBlur=15
        ctx.shadowColor=color
        ctx.globalAlpha=glow*.33
        ctx.beginPath();ctx.arc(x,y,weight*2.35,0,tau);ctx.fill()
        ctx.globalAlpha=1
      }
      ctx.beginPath();ctx.arc(x,y,weight*(1+.45*glow),0,tau);ctx.fill()
      ctx.restore()
    }
  }
  const pos=reduce?Math.floor(phase):phase
  const [x,y]=point(pos,38),[endX,endY]=point(pos,170)
  ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(endX,endY)
  ctx.strokeStyle='white';ctx.lineWidth=5;ctx.stroke()
  ctx.strokeStyle='#4c88ff';ctx.lineWidth=2.3;ctx.stroke()
  if(frame.playing && !reduce){
    const hit=frame.notes.find(n=>n.voice===active && phase>=n.step && phase-n.step<.55)
    if(hit){
      const [x,y]=point(pos,radius(hit.midi,active))
      const g=ctx.createRadialGradient(x,y,0,x,y,21)
      g.addColorStop(0,'white');g.addColorStop(.4,'#ffb1e6c0');g.addColorStop(1,'#ff9cca00')
      ctx.fillStyle=g;ctx.fillRect(x-21,y-21,42,42)
      ctx.strokeStyle='#fff';ctx.lineWidth=1.6
      ctx.beginPath();ctx.moveTo(x-12,y);ctx.lineTo(x+12,y);ctx.moveTo(x,y-14);ctx.lineTo(x,y+14);ctx.stroke()
    }
  }
}

export function Disc({frame,voice}:{frame:Frame,voice:Voice}){
  const glass=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    const c=glass.current?.getContext('2d')
    if(!c) return
    c.setTransform(2,0,0,2,0,0)
    paint(c,frame,voice,matchMedia('(prefers-reduced-motion: reduce)').matches)
  },[frame,voice])
  return <div className="cd" role="img" aria-label="Индикатор текущего такта, 16 шагов">
    <svg viewBox="0 0 400 400" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <radialGradient id="spindle">
          <stop offset="0" stopColor="#b6daff"/><stop offset=".38" stopColor="#73aff0"/>
          <stop offset=".46" stopColor="#cce9ff"/><stop offset=".49" stopColor="#629ae2"/>
          <stop offset=".53" stopColor="#dcedff"/><stop offset=".6" stopColor="#5793db"/>
          <stop offset=".81" stopColor="#a3d3ff"/><stop offset=".87" stopColor="#effaff"/>
          <stop offset=".92" stopColor="#729cdf"/><stop offset="1" stopColor="#fcfdff"/>
        </radialGradient>
      </defs>
      {[55,76,97,118,139,160].map(r=><circle key={r} cx="200" cy="200" r={r} fill="none" stroke="#638fee" opacity=".7" strokeWidth="1.0"/>)}
      {ticks}
      <circle cx="200" cy="200" r="39" fill="url(#spindle)" stroke="#7babed"/>
      <circle cx="200" cy="200" r="28.4" fill="none" stroke="white" opacity=".66" strokeWidth="5" strokeDasharray="1.5 12.22"/>
      <circle cx="200" cy="200" r="196" fill="none" stroke="white" strokeWidth="1.8"/>
    </svg>
    <canvas ref={glass} width={800} height={800} aria-hidden="true" />
  </div>
}
