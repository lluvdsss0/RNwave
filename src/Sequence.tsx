import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { voices, names, type Project, type Voice, type Note } from './model'
import type { Transport } from './transport'
import './sequence.css'

type Props = {
  project: Project
  voice: Voice
  bar: number
  selectVoice: (voice: Voice) => void
  selectBar: (bar: number) => void
  setNotes: (notes: Note[]) => void
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
  transport: Transport
  onOctave?: (baseMidi: number | null) => void
}

const notes = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
const drums = [36, 38, 42, 46]
const drumNames = ['kick', 'key', 'hat', 'double']
const steps = Array.from({ length: 16 }, (_, i) => i)
const bars = [0, 1, 2, 3]
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const pad = (n: number) => String(n).padStart(2, '0')
const noteId = (n: Note) => [n.voice, n.step, n.midi].join('-')
const pitch = (n: number, voice: Voice) => voice === 4 ? drumNames[drums.indexOf(n)] : notes[n % 12] + (Math.floor(n / 12) - 1)

// Keep the editable bar independent of the transport. Only redraw when an actual step changes.
function useClock(transport: Transport, bar: number) {
  function read() {
    const frame = transport.frame(bar)
    return {
      step: frame.playing && !frame.countIn ? Math.floor(frame.step) % 64 : -1,
      recording: frame.recording, playing: frame.playing, beats: Math.ceil(frame.countIn / 4),
    }
  }
  const [clock, setClock] = useState(read)
  useEffect(() => {
    let raf: number
    let previous = ''
    const poll = () => {
      const current = read()
      const key = [current.step, current.recording, current.playing, current.beats].join('.')
      if (previous !== key) {
        setClock(current)
        previous = key
      }
      raf = requestAnimationFrame(poll)
    }
    poll()
    return () => cancelAnimationFrame(raf)
  }, [transport, bar])
  return clock
}

type Resize = { pointer: number, startX: number, width: number, original: Note }
type Clipboard = { voice: Voice, bar: number, events: Note[] }

export default function Sequence({
  project, voice, bar, selectVoice, selectBar, setNotes, undo, redo, canUndo, canRedo, transport, onOctave,
}: Props) {
  const clock = useClock(transport, bar)
  const [octaves, setOctaves] = useState([4, 4, 2, 0])
  const [clipboard, setClipboard] = useState<Clipboard>()
  const [selection, setSelection] = useState('')
  const [showTip, setShowTip] = useState(() => {
    try { return !localStorage.getItem('rnwave.seqHint') } catch { return true }
  })
  const held = useRef(new Set<string>())
  const drag = useRef<Resize>()
  const gripClick = useRef(false)
  const pending = useRef<Note>()
  const [draft, setDraft] = useState<Note>()
  const octave = octaves[voice - 1]
  const base = 12 * (octave + 1)
  const rows = voice === 4 ? drums : Array.from({ length: 13 }, (_, i) => base + 12 - i)
  const offset = bar * 16
  const playingBar = Math.floor(clock.step / 16)
  const playStep = playingBar === bar ? clock.step % 16 : -1
  const inBar = (n: Note) => n.voice === voice && n.step >= offset && n.step < offset + 16
  const track = project.notes.filter(n => n.voice === voice)
    .map(n => draft && noteId(n) === noteId(draft) ? draft : n)
  const selected = track.find(n => noteId(n) === selection && inBar(n) && rows.includes(n.midi))
  const octaveChange = useRef(onOctave)
  octaveChange.current = onOctave

  useEffect(() => {
    octaveChange.current?.(voice === 4 ? null : base)
  }, [base, voice])
  useEffect(() => () => {
    for (const key of held.current) transport.off(key)
    held.current.clear()
    octaveChange.current?.(null)
    const frame = transport.frame(0)
    if (frame.recording || frame.countIn) transport.toggleRecord()
  }, [transport])

  function adjustOctave(delta: number) {
    setOctaves(old => old.map((o, i) => i + 1 === voice ? clamp(o + delta, 1, 6) : o))
  }

  function playKey(key: string, midi: number) {
    if (held.current.has(key)) return
    held.current.add(key)
    transport.on(key, voice, midi)
  }

  function release(key: string) {
    if (held.current.delete(key)) transport.off(key)
  }

  function toggle(midi: number, step: number) {
    const n: Note = { midi, voice, step, velocity: .8, length: 1 }
    const id = noteId(n)
    if (project.notes.some(event => noteId(event) === id)) {
      setNotes(project.notes.filter(event => noteId(event) !== id))
      setSelection('')
    } else {
      setNotes([...project.notes, n])
      setSelection(id)
      transport.preview(voice, midi, n.velocity)
    }
  }

  // A drag is a single undo action. Commit into the current project so concurrent
  // keyboard recording never drops newly appended events.
  function stage(n?: Note) {
    pending.current = n
    setDraft(n)
  }
  function commit() {
    const n = pending.current
    if (!n) return
    const id = noteId(n)
    const previous = project.notes.find(event => noteId(event) === id)
    if (previous && (previous.length !== n.length || previous.velocity !== n.velocity)) {
      setNotes(project.notes.map(event => noteId(event) === id ? n : event))
    }
    stage()
  }
  function resizeStart(event: PointerEvent<HTMLSpanElement>, n: Note) {
    if (event.button !== 0 || drag.current) return
    event.preventDefault()
    event.stopPropagation()
    const cell = event.currentTarget.parentElement!
    // Capture on the start cell, which remains mounted while its grip moves.
    gripClick.current = true
    cell.setPointerCapture(event.pointerId)
    setSelection(noteId(n))
    drag.current = { pointer: event.pointerId, startX: event.clientX, width: cell.getBoundingClientRect().width, original: n }
  }
  function resize(event: PointerEvent<HTMLButtonElement>) {
    const d = drag.current
    if (!d || d.pointer !== event.pointerId) return
    const length = d.original.length + Math.round((event.clientX - d.startX) / d.width)
    stage({ ...d.original, length: clamp(length, 1, 64) })
  }
  function resizeEnd(event: PointerEvent<HTMLButtonElement>, cancelled = false) {
    if (drag.current?.pointer !== event.pointerId) return
    drag.current = undefined
    if (cancelled) stage()
    else commit()
  }

  function moveFocus(e: KeyboardEvent<HTMLButtonElement>, row: number, col: number, n?: Note) {
    const cell = e.currentTarget
    const h = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')
    const v = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp')
    if (!h && !v) return
    e.preventDefault()
    if (n && e.shiftKey && h) {
      stage({ ...n, length: clamp(n.length + h, 1, 64) })
      commit()
      return
    }
    const next = clamp(row + v, 0, rows.length - 1) * 16 + clamp(col + h, 0, 15)
    cell.closest('.seq-grid')?.querySelectorAll<HTMLButtonElement>('.seq-cell')[next]?.focus()
  }

  function copy() {
    setClipboard({ voice, bar, events: project.notes.filter(inBar) })
  }

  const pasteable = clipboard && (clipboard.voice === 4) === (voice === 4)
  function paste() {
    if (!pasteable) return
    if (track.some(inBar) && !window.confirm('Заменить ноты этого такта?')) return
    const events = clipboard.events.map(n => ({
      ...n, step: n.step % 16 + offset, voice,
      midi: clamp(n.midi + (clipboard.voice === 3 ? 24 : 0) - (voice === 3 ? 24 : 0), 0, 127),
    }))
    setNotes([...project.notes.filter(n => !inBar(n)), ...events])
    setSelection('')
  }

  return (
    <div className="seq">
      <div className="seq-row seq-toolbar">
        <div className="seq-group" role="group" aria-label="Голос">
          {voices.map(v => (
            <button key={v} aria-pressed={v === voice} onClick={() => selectVoice(v)}>
              <small>0{v}</small> {names[v - 1]}
            </button>
          ))}
        </div>
        <div className="seq-group seq-player">
          <button onClick={() => void transport.play()} aria-label="Play" title="Воспроизвести" aria-pressed={clock.playing}><span className="seq-triangle" /></button>
          <button onClick={() => transport.stop()} aria-label="Stop" title="Остановить"><span className="seq-square" /></button>
          <button className="seq-rec" aria-pressed={clock.recording || !!clock.beats} title="Запись с отсчётом в один такт" onClick={() => transport.toggleRecord(bar)}>
            ● rec
          </button>
          <output className="seq-clock" aria-label="Такт и шаг">
            {clock.beats > 0 ? '− ' + clock.beats : clock.step < 0 ? '– · ––' : (playingBar + 1) + ' · ' + pad(clock.step % 16 + 1)}
          </output>
        </div>
      </div>
      {showTip && <div className="seq-tip">
        <span>Нажми ячейку, чтобы поставить или убрать ноту. Потяни правый край ноты для изменения длины. Для записи нажми rec и сыграй после четырёх ударов.</span>
        <button onClick={() => {
          setShowTip(false)
          try { localStorage.setItem('rnwave.seqHint', '1') } catch { /* Optional preference */ }
        }}>ок</button>
      </div>}
      <div className="seq-row seq-small">
        <div className="seq-group" role="group" aria-label="Такт">
          <span>bar</span>
          {bars.map(b => <button key={b} aria-pressed={bar === b} className={b === playingBar ? 'is-sounding' : ''}
            title={'Редактировать такт ' + (b + 1)} onClick={() => selectBar(b)}>{b + 1}</button>)}
        </div>
        {voice !== 4 && <div className="seq-group">
          <button disabled={octave === 1} aria-label="Октава ниже" onClick={() => adjustOctave(-1)}>−</button>
          <span>oct {octave}</span>
          <button disabled={octave === 6} aria-label="Октава выше" onClick={() => adjustOctave(1)}>+</button>
        </div>}
        <div className="seq-group seq-edit">
          <button title="Скопировать такт" onClick={copy} disabled={!track.some(inBar)}>copy{clipboard && ' ' + (clipboard.bar + 1)}</button>
          <button title="Вставить в этот такт" disabled={!pasteable} onClick={paste}>paste</button>
          <button title="Очистить этот такт" disabled={!track.some(inBar)} onClick={() => {
            if (window.confirm('Очистить такт ' + (bar + 1) + ' в канале ' + names[voice - 1] + '?')) {
              setNotes(project.notes.filter(n => !inBar(n)))
              setSelection('')
            }
          }}>clear</button>
          <button aria-label="undo" title="Отменить" onClick={undo} disabled={!canUndo}>↶</button>
          <button aria-label="redo" title="Повторить" onClick={redo} disabled={!canRedo}>↷</button>
        </div>
      </div>

      <div className="seq-scroll">
        <div className="seq-grid">
          <div className="seq-line seq-head">
            <span>1/16</span>
            {steps.map(i => <span key={i} className={playStep === i ? 'is-playing' : ''}>{i + 1}</span>)}
          </div>
          {rows.map((midi, row) => {
            const label = pitch(midi, voice)
            const hotkey = (voice === 4 ? 'ASDF' : 'AWSEDFTGYHUJK')[voice === 4 ? row : midi - base]
            const rowNotes = track.filter(n => n.midi === midi)
            const key = 'editor-key-' + midi
            return (
              <div className={'seq-line' + (label.includes('♯') ? ' is-sharp' : '')} key={midi}>
                <button className="seq-key" aria-label={'Сыграть ' + label}
                  onPointerDown={e => {
                    if (e.button !== 0) return
                    e.currentTarget.setPointerCapture(e.pointerId)
                    playKey('pointer-' + e.pointerId, midi)
                  }}
                  onLostPointerCapture={e => release('pointer-' + e.pointerId)}
                  onPointerUp={e => release('pointer-' + e.pointerId)}
                  onPointerCancel={e => release('pointer-' + e.pointerId)}
                  onKeyDown={e => { if (!e.repeat && [' ', 'Enter'].includes(e.key)) playKey(key, midi) }}
                  onKeyUp={() => release(key)}
                  onBlur={() => release(key)}
                >{label}<small>{hotkey}</small></button>
                {steps.map(col => {
                  const step = offset + col
                  const start = rowNotes.find(n => n.step === step)
                  const sustained = !start && rowNotes.find(n => (step + 64 - n.step) % 64 < n.length)
                  const right = start ? Math.min(start.length, 16 - col) : 1
                  const current = start || sustained
                  const active = current && noteId(current) === selection
                  return <button key={step} data-step={step} data-midi={midi}
                    className={['seq-cell', start && 'is-start', sustained && 'is-held', active && 'is-selected', playStep === col && 'is-playing'].filter(Boolean).join(' ')}
                    aria-label={label + ', шаг ' + (col + 1)}
                    aria-pressed={!!start}
                    tabIndex={col === 0 ? 0 : -1}
                    onKeyDown={e => moveFocus(e, row, col, start)}
                    onFocus={() => { if (start) setSelection(noteId(start)) }}
                    onPointerDownCapture={() => { gripClick.current = false }}
                    onClick={e => {
                      if ((gripClick.current && e.detail !== 0) || e.target !== e.currentTarget) return
                      if (e.shiftKey && current) setSelection(noteId(current))
                      else toggle(midi, step)
                    }}
                    onPointerMove={resize}
                    onPointerUp={e => resizeEnd(e)}
                    onPointerCancel={e => resizeEnd(e, true)}
                    onLostPointerCapture={e => resizeEnd(e, true)}
                  >
                    {start && <span className="seq-grip" title="Выбрать ноту · потяни для изменения длины"
                      style={{ left: 'calc(' + (right * 100) + '% - 13px)' }}
                      onPointerDown={e => resizeStart(e, start)} />}
                  </button>
                })}
              </div>
            )
          })}
        </div>
      </div>

      <div className="seq-row seq-note">
        <span className="seq-badge">{selected ? pitch(selected.midi, voice) + ' · ' + pad(selected.step % 16 + 1) : 'note'}</span>
        <label>velocity
          <input type="range" min="1" max="100" disabled={!selected} value={Math.round((selected?.velocity ?? .8) * 100)}
            onChange={e => selected && stage({ ...selected, velocity: Number(e.target.value) / 100 })}
            onPointerUp={commit} onKeyUp={commit} onBlur={commit} onPointerCancel={() => stage()} />
          <output>{selected ? Math.round(selected.velocity * 100) : '–'}</output>
        </label>
        <label>length
          <input type="range" min="1" max="64" disabled={!selected} value={selected?.length ?? 1}
            onChange={e => selected && stage({ ...selected, length: Number(e.target.value) })}
            onPointerUp={commit} onKeyUp={commit} onBlur={commit} onPointerCancel={() => stage()} />
          <output>{selected?.length ?? '–'}</output>
        </label>
      </div>
    </div>
  )
}
