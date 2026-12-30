const $ = id => document.getElementById(id)
const FIELDS = [['work','Work',1,3599,5],['rest','Rest',0,3599,5],['rounds','Rounds',1,99,1]]
const COLORS = {peach:'#fbe8dc',sage:'#e8eee5',lavender:'#ece9f2',sky:'#e2edf4',gold:'#f8edcf'}
const ICONS = {timer:'⏱',bolt:'⚡',rest:'⏸',repeat:'🔁',bookmark:'🔖'}
const KEY = 'interval-presets'
let settings = {work:60,rest:10,rounds:6}, extra = 0, elapsed = 0, started = null, offset = 0
let active = null, editing = null, lastPhase = '', audio, lock
let presets = []
try { presets = JSON.parse(localStorage.getItem(KEY)) || [] } catch {}

const clock = s => `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`
const rounds = () => settings.rounds + extra
const total = () => (settings.work + settings.rest) * rounds() - settings.rest
const now = () => started === null ? elapsed : Math.min(total()*1000, offset + Date.now() - started)

function beep() {
  navigator.vibrate?.(200)
  if (!audio) return
  const o = audio.createOscillator()
  o.frequency.value = 880; o.connect(audio.destination); o.start(); o.stop(audio.currentTime + .25)
}
async function awake(on) {
  try {
    if (on) lock = await navigator.wakeLock?.request('screen')
    else { await lock?.release(); lock = null }
  } catch {}
}

function render() {
  elapsed = now()
  const {work, rest} = settings, done = elapsed >= total()*1000
  if (done && started !== null) { started = null; awake(false) }
  const running = started !== null, cycle = (work+rest)*1000
  const round = Math.min(rounds(), Math.floor(elapsed/cycle)+1), within = elapsed % cycle
  const resting = !done && within >= work*1000 && round < rounds()
  const length = resting ? rest : work
  const left = done ? 0 : Math.max(0, length - (within - (resting ? work*1000 : 0))/1000)
  const phase = done ? 'Complete' : resting ? 'Rest interval' : 'Set'
  if (lastPhase && phase !== lastPhase && (running || done) && elapsed) beep()
  lastPhase = phase
  const color = resting ? '#b4d5ae' : '#ff9d75', fill = done ? 0 : (resting ? 1-left/length : left/length)*100
  $('timer').style.setProperty('--a', color)
  $('ring').style.stroke = color
  $('ring').style.strokeDasharray = `${fill} 100`
  $('ring').style.opacity = fill > 0 ? 1 : 0
  $('phase').textContent = phase
  $('time').textContent = clock(Math.ceil(left))
  $('round').textContent = `Round ${round} of ${rounds()}`
  $('hint').textContent = running ? '❚❚' : '▶︎'
  $('dial').setAttribute('aria-label', running ? 'Pause timer' : 'Start timer')
  $('chip').textContent = active ? `${ICONS[active.icon]} ${active.name}` : 'Custom interval'
  $('restart').disabled = !running && !elapsed
  $('add').disabled = done || rounds() >= 99
}
function reset() { started = null; offset = elapsed = extra = 0; lastPhase = ''; awake(false) }

$('dial').onclick = () => {
  audio ||= new (window.AudioContext || window.webkitAudioContext)()
  audio.resume()
  if (started !== null) { elapsed = now(); started = null; awake(false) }
  else {
    if (elapsed >= total()*1000) reset()
    offset = elapsed; started = Date.now(); awake(true)
  }
  render()
}
$('restart').onclick = () => {
  const cycle = (settings.work + settings.rest)*1000
  const i = Math.min(rounds()-1, Math.floor(now()/cycle))
  const running = started !== null
  elapsed = offset = i*cycle; started = running ? Date.now() : null; lastPhase = ''
  render()
}
$('add').onclick = () => { extra++; render() }

function change(key, value) {
  const [, , min, max] = FIELDS.find(f => f[0] === key)
  value = Math.min(max, Math.max(min, value))
  if (value !== settings[key]) { reset(); active = null; settings = {...settings, [key]: value} }
  draw()
}
function el(tag, props, ...kids) {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...kids); return node
}
function draw() {
  $('rows').replaceChildren(...FIELDS.map(([key, label, , , step]) => {
    const input = el('input', {value: key === 'rounds' ? settings[key] : clock(settings[key]), inputMode: key === 'rounds' ? 'numeric' : 'text', ariaLabel: label})
    input.onchange = () => {
      const m = input.value.trim().match(key === 'rounds' ? /^(\d+)$/ : /^(?:(\d+):)?(\d+)$/)
      if (!m) return draw()
      change(key, key === 'rounds' ? +m[1] : (+m[1] || 0)*60 + +m[2])
    }
    return el('div', {className:'row'}, el('b', {textContent:label}), el('div', {},
      el('button', {className:'step', textContent:'−', ariaLabel:`Decrease ${label}`, onclick:() => change(key, settings[key]-step)}), ' ', input, ' ',
      el('button', {className:'step', textContent:'+', ariaLabel:`Increase ${label}`, onclick:() => change(key, settings[key]+step)})))
  }))
  $('total').textContent = clock((settings.work + settings.rest)*settings.rounds - settings.rest)
  $('list').replaceChildren(...(presets.length ? presets.map(card) : [el('p', {textContent:'No presets yet'})]))
  render()
}
function card(p) {
  const load = el('button', {className:'load', onclick:() => {
    reset(); settings = {work:p.work, rest:p.rest, rounds:p.rounds}; active = p; draw(); show('timer')
  }}, el('b', {textContent:`${ICONS[p.icon]} ${p.name}${active?.id === p.id ? ' ✓' : ''}`}),
    el('small', {textContent:`${clock(p.work)} work, ${clock(p.rest)} rest, ${p.rounds} rounds`}))
  const node = el('div', {className:'card preset'}, load,
    el('button', {textContent:'Edit', onclick:() => open(p)}),
    el('button', {textContent:'Delete', onclick:() => {
      if (node.dataset.sure) {
        presets = presets.filter(x => x.id !== p.id); if (active?.id === p.id) active = null; store()
      } else { node.dataset.sure = 1; node.lastChild.textContent = 'Confirm delete' }
    }}))
  node.style.background = COLORS[p.color]
  return node
}
function store() {
  try { localStorage.setItem(KEY, JSON.stringify(presets)) } catch { alert('Could not save on this device.') }
  draw()
}
function open(p) {
  if (!p && presets.length >= 50) return alert('You have reached the 50-preset limit.')
  editing = p
  const data = {name:'', color:active?.color || 'peach', icon:active?.icon || 'timer', ...settings, ...p}
  for (const key of ['name','color','icon','work','rest','rounds']) $('form').elements[key].value = data[key]
  $('dlg').returnValue = ''
  $('dlg').showModal()
}
$('dlg').onclose = () => {
  if ($('dlg').returnValue !== 'ok') return
  const d = Object.fromEntries(new FormData($('form')))
  const p = {id: editing?.id || String(Date.now()), name:d.name.trim(), color:d.color, icon:d.icon, work:+d.work, rest:+d.rest, rounds:+d.rounds}
  presets = editing ? presets.map(x => x.id === p.id ? p : x) : [p, ...presets]
  if (!editing) active = p
  else if (active?.id === p.id) {
    const changed = FIELDS.some(([k]) => p[k] !== settings[k])
    if (!changed) active = p
    else if (started === null && !elapsed) { settings = {work:p.work, rest:p.rest, rounds:p.rounds}; active = p }
    else active = null
  }
  store()
}
$('save').onclick = () => open(null)
for (const [name, list] of [['color', COLORS], ['icon', ICONS]])
  $('form').elements[name].append(...Object.keys(list).map(k => new Option(k[0].toUpperCase() + k.slice(1), k)))

function show(tab) {
  $('timer').hidden = tab !== 'timer'; $('settings').hidden = tab !== 'settings'
  document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === tab))
}
document.querySelectorAll('nav button').forEach(b => b.onclick = () => show(b.dataset.tab))
document.addEventListener('visibilitychange', () => { if (!document.hidden && started !== null) awake(true) })
setInterval(() => { if (started !== null) render() }, 100)
draw()
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js')
