import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { initial, names, parseProject, sessionKey, voices, type Channel, type Note, type Project, type Voice } from './model'
import { starterNotes } from './score'
import { renderWav } from './exportWav'
import { Transport } from './transport'
import { Player } from './Player'
import { Meter, Strip, WaveTabs } from './Controls'
import Sequence from './Sequence'

const keys='AWSEDFTGYHUJK'
const menus=['file','edit','view','sound','help'] as const
type Panel='sequence'|'help'|'effects'
type History={past:Note[][],project:Project,future:Note[][]}
type Command=[string,()=>void,boolean?]

function initSession() {
  try {
    const data=localStorage.getItem(sessionKey)
    if(data)return parseProject(data)
    // The old 'new project' command persisted an empty score. Import v2
    // once, keeping the previous save intact and any mixing changes.
    const previous=localStorage.getItem('rnwave.studio.v2')
    if(previous){
      const p=parseProject(previous)
      return p.notes.length ? p : {...p,notes:starterNotes()}
    }
  } catch { /* The browser may disable storage or hold an obsolete save. */ }
  return initial(starterNotes())
}
function withNotes(h:History,notes:Note[]):History {
  return {past:[...h.past.slice(-63),h.project.notes],project:{...h.project,notes},future:[]}
}
function Modal({title,children,close}:{title:Panel,children:ReactNode,close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const d=ref.current!
    d.showModal()
    return ()=>d.close()
  },[])
  return <dialog ref={ref} aria-label={title} onCancel={e=>{e.preventDefault(); close()}}
    onClick={e=>{if(e.target===e.currentTarget)close()}}>
    <div><div className="dialog-head">RNwave / {title}<button aria-label="Закрыть" onClick={close}>×</button></div>
      {children}</div>
  </dialog>
}

export default function App(){
  const [history,update]=useState<History>(()=>({project:initSession(),past:[],future:[]}))
  const {project,past,future}=history
  const [error,setError]=useState('')
  const [transport]=useState(()=>new Transport(project, n=>update(h=>withNotes(h,[
    ...h.project.notes.filter(e=>e.voice!==n.voice||e.step!==n.step||e.midi!==n.midi),n
  ])),setError))
  const [voice,selectVoice]=useState<Voice>(1)
  const [bar,selectBar]=useState(1)
  const [panel,setPanel]=useState<Panel>()
  const [menu,setMenu]=useState<typeof menus[number]>()
  const [fold,collapse]=useState<Voice[]>([])
  const [display,setDisplay]=useState<'open'|'wide'|'hidden'|'closed'>('open')
  const [rate,setRate]=useState(0)
  const [saving,setSaving]=useState(false)
  const octave=useRef<number|null>(null)
  const channel=project.channels[voice]
  const hidden=display==='hidden'||display==='closed'
  const patch=(patch:Partial<Project>)=>update(h=>({...h,project:{...h.project,...patch}}))
  const adjust=(v:Voice,changes:Partial<Channel>)=>update(h=>({...h,project:{...h.project,
    channels:{...h.project.channels,[v]:{...h.project.channels[v],...changes}}}}))
  const undo=useCallback(()=>update(h=>!h.past.length?h:{
    project:{...h.project,notes:h.past[h.past.length-1]},
    past:h.past.slice(0,-1),future:[h.project.notes,...h.future]
  }),[])
  const redo=useCallback(()=>update(h=>!h.future.length?h:{
    project:{...h.project,notes:h.future[0]},
    past:[...h.past,h.project.notes],future:h.future.slice(1)
  }),[])

  useLayoutEffect(()=>{transport.update(project)},[project,transport])
  useEffect(()=>{
    try { localStorage.setItem(sessionKey,JSON.stringify(project)) }
    catch { setError('Автосохранение недоступно. До закрытия страницы скачайте звук через file → save melody.') }
  },[project])

  useEffect(()=>{
    function dismiss(e:PointerEvent){
      if(!(e.target as Element).closest('nav'))setMenu(undefined)
    }
    function blur(){transport.releaseAll();setMenu(undefined)}
    function escape(e:KeyboardEvent){if(e.key==='Escape')setMenu(undefined)}
    window.addEventListener('pointerdown',dismiss)
    window.addEventListener('blur',blur)
    window.addEventListener('keydown',escape)
    return ()=>{
      window.removeEventListener('pointerdown',dismiss)
      window.removeEventListener('blur',blur)
      window.removeEventListener('keydown',escape)
      transport.dispose()
    }
  },[transport])
  useEffect(()=>{
    function down(e:KeyboardEvent){
      if(hidden||e.repeat||e.altKey||panel==='help'||menu)return
      const el=e.target as HTMLElement
      if(el.matches('textarea, input:not([type=range]), [contenteditable=true]'))return
      if(e.metaKey||e.ctrlKey){
        if(e.code==='KeyZ'){e.preventDefault();if(e.shiftKey)redo();else undo()}
        return
      }
      if(!e.code.startsWith('Key'))return
      const index=(voice===4?'ASDF':keys).indexOf(e.code.slice(3))
      if(index===-1)return
      e.preventDefault()
      const midi=voice===4?[36,38,42,46][index]:(octave.current??(voice===3?36:60))+index
      transport.on(e.code,voice,midi)
    }
    const up=(e:KeyboardEvent)=>transport.off(e.code)
    window.addEventListener('keydown',down)
    window.addEventListener('keyup',up)
    return ()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up)}
  },[panel,voice,menu,undo,redo,transport,hidden])
  useEffect(()=>{
    const tick=setInterval(()=>{
      const sample=transport.synth?.master.context.sampleRate
      if(sample) setRate(sample)
    },500)
    return ()=>clearInterval(tick)
  },[transport])

  async function saveMelody(){
    if(saving)return
    setSaving(true)
    setError('')
    try{
      const wav=await renderWav(project)
      const link=document.createElement('a')
      const url=URL.createObjectURL(wav)
      link.href=url
      link.download='RNwave-'+project.mode+'-'+project.bpm+'bpm.wav'
      document.body.append(link)
      try { link.click() }
      finally {
        link.remove()
        setTimeout(()=>URL.revokeObjectURL(url),60000)
      }
    }catch(error){
      setError(error instanceof Error && !(error instanceof DOMException)
        ? error.message : 'Не удалось сохранить мелодию. Попробуйте ещё раз.')
    }finally{
      setSaving(false)
    }
  }

  const commands:Record<typeof menus[number],Command[]>={
    file:[['save melody',saveMelody,saving]],
    edit:[['sequence',()=>setPanel('sequence')],['undo',undo,!past.length],['redo',redo,!future.length]],
    view:[['restore panels',()=>collapse([])],['window size',()=>setDisplay(display==='wide'?'open':'wide')]],
    sound:[[project.echo?'✓ echo':'echo',()=>patch({echo:!project.echo})],['effects',()=>setPanel('effects')],['new variation',()=>patch({seed:(project.seed+1)>>>0})]],
    help:[['как играть',()=>setPanel('help')]],
  }
  if(hidden)return <button className="restore" onClick={()=>setDisplay('open')}>RNwave.exe · открыть</button>
  return <main className={display==='wide'?'window wide':'window'}>
    <header className="titlebar">
      <strong>RNwave.exe</strong>
      <button title="Свернуть" onClick={()=>{transport.releaseAll();setDisplay('hidden')}}>−</button>
      <button title="Размер окна" onClick={()=>setDisplay(display==='wide'?'open':'wide')}><span/></button>
      <button title="Закрыть окно" onClick={()=>{transport.stop();setDisplay('closed')}}>×</button>
    </header>
    <nav>{menus.map(key=><div key={key}>
      <button aria-expanded={key===menu} onClick={()=>setMenu(menu===key?undefined:key)}>{key}</button>
      {menu===key&&<div className="dropdown">{commands[key].map(([label,run,disabled])=>
        <button key={label} disabled={disabled} onClick={()=>{setMenu(undefined);run()}}>{label}</button>)}</div>}
    </div>)}</nav>
    <div className="workspace">
      <Player transport={transport} project={project} voice={voice} patch={patch} bar={bar} openBar={i=>{selectBar(i);setPanel('sequence')}}/>
      <WaveTabs wave={channel.wave} set={wave=>adjust(voice,{wave})}/>
      <div className="mixer">{voices.map(v=>
        <Strip key={v} voice={v} c={project.channels[v]} active={v===voice} transport={transport}
          collapsed={fold.includes(v)} select={()=>selectVoice(v)} change={x=>adjust(v,x)}
          toggle={()=>collapse(fold.includes(v)?fold.filter(id=>id!==v):[...fold,v])}/>
      )}</div>
    </div>
    <footer>stereo <Meter transport={transport}/><span>{rate?rate/1000:44.1} kHz</span></footer>
    {panel&&<Modal title={panel} close={()=>setPanel(undefined)}>
      {panel==='sequence'?<Sequence project={project} voice={voice} bar={bar}
        selectVoice={selectVoice} selectBar={selectBar} transport={transport}
        onOctave={v=>{octave.current=v}} setNotes={notes=>update(h=>withNotes(h,notes))}
        undo={undo} redo={redo} canUndo={!!past.length} canRedo={!!future.length}/>:
        panel==='help'?<div className="help">
          <h2>Как играть</h2>
          <p>Нажмите ▶ для старта. Квадрат останавливает музыку. Ползунок рядом отвечает за общую громкость. Розовый рычажок переключает эхо.</p>
          <p>Выберите голос по заголовку канала. Играйте клавишами <b>A W S E D F T G Y H U J K</b>. На click используйте A S D F. Сверху выберите форму волны.</p>
          <p>Откройте один из тактов 1–4 или edit → sequence, чтобы написать мелодию. Включите rec для записи с отсчётом. Отмена — Ctrl/⌘ Z, повтор — Ctrl/⌘ Shift Z.</p>
          <p>В manual повторяются четыре такта. В auto из них складываются шесть частей. Меняйте вариацию в sound. Кнопка m выключает голос, s оставляет его соло.</p>
          <p>Команда <b>file → save melody</b> скачивает WAV. В manual сохраняются четыре такта, в auto — вся композиция. Ноты и настройки сохраняются в этом браузере автоматически.</p>
        </div>:<div className="help">
          <h2>{names[voice-1]}</h2>
          {(['drive','echo'] as const).map(param=><label key={param}>{param} · {Math.round(channel[param]*100)}%
            <input type="range" min="0" max="1" step=".01" value={channel[param]} onChange={e=>adjust(voice,{[param]:e.currentTarget.valueAsNumber})}/>
          </label>)}
          <label><input type="checkbox" checked={project.echo} onChange={()=>patch({echo:!project.echo})}/> Эхо включено</label>
        </div>}
    </Modal>}
    {saving&&<div role="status" className="save-status">Сохраняю мелодию в WAV…</div>}
    {error&&<div role="alert" className="error">{error}<button onClick={()=>setError('')}>×</button></div>}
  </main>
}
