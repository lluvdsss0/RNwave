export const voices = [1, 2, 3, 4] as const
export const names = ['glass', 'sms', 'bass', 'click'] as const
export const waves = ['pulse', 'sine', 'sawtooth', 'triangle'] as const
export type Voice = typeof voices[number]
export type Wave = typeof waves[number]
export type Note = { voice:Voice, step:number, midi:number, length:number, velocity:number }
export interface Channel {
  wave:Wave
  muted:boolean
  solo:boolean
  volume:number
  decay:number
  filter:number
  release:number
  gain:number
  tone:number
  res:number
  echo:number
  drive:number
}
export interface Project {
  channels:Record<Voice,Channel>
  master:number
  bpm:number
  echo:boolean
  seed:number
  mode:'manual'|'auto'
  notes:Note[]
}
function channel(wave:Wave, echo:number):Channel {
  return {wave,volume:.38,decay:.56,filter:.30,release:.51,gain:.5,tone:.58,res:.59,
    muted:false,solo:false,echo,drive:.1}
}
export function initial(notes:Note[]):Project {
  return {master:.65,bpm:112,mode:'auto',seed:2006,echo:true,notes,channels:{
    1:channel('triangle',.15), 2:channel('sine',.10),
    3:channel('sine',0), 4:channel('pulse',0)
  }}
}
export const sessionKey = 'rnwave.studio.v2'
const unit = (v:number) => Number.isFinite(v) && v >= 0 && v <= 1
export function parseProject(json:string):Project {
  const p:Project=JSON.parse(json)
  const valid = p && Number.isInteger(p.bpm) && p.bpm>=64 && p.bpm<=168 &&
    Number.isSafeInteger(p.seed) && typeof p.echo==='boolean' && unit(p.master) &&
    ['auto','manual'].includes(p.mode) && voices.every(v=>{
      const c=p.channels?.[v]
      return c && typeof c.solo==='boolean' && typeof c.muted==='boolean' && waves.includes(c.wave) &&
        [c.gain,c.volume,c.filter,c.res,c.release,c.decay,c.tone,c.drive,c.echo].every(unit)
    }) && Array.isArray(p.notes) && p.notes.length<=4096 && p.notes.every(n=>n &&
      voices.includes(n.voice) && Number.isInteger(n.step) && n.step>=0 && n.step<64 &&
      Number.isInteger(n.midi) && n.midi>=0 && n.midi<=127 &&
      (n.voice!==4 || [36,38,42,46].includes(n.midi)) &&
      Number.isFinite(n.length) && n.length>0 && n.length<=64 && unit(n.velocity))
  if (!valid) throw new Error('Проверьте файл проекта RNwave')
  return p
}
