const $ = id => document.getElementById(id)
const FIELDS = [['work','Activity',5,3599,5],['rest','Rest',5,3599,5],['rounds','Sets',1,99,1]]
const ACCENTS = {purple:'#73628A',blue:'#70ABAF',green:'#55EC7B',yellow:'#FFE74C',orange:'#A33B20',red:'#F8333C'}
const SOFT = {...ACCENTS, purple:'#A89DB6', orange:'#D08A76', red:'#FA6D74'} // lighter tints, for small text on the dark screen
const ON = {purple:'#F0F6FC',blue:'#0D1117',green:'#0D1117',yellow:'#0D1117',orange:'#F0F6FC',red:'#0D1117'} // text on a solid button
const ICONS = {timer:'⏱',bolt:'⚡\uFE0F',rest:'⏸',repeat:'🔁',bookmark:'🔖'}
const EMOJIS = ['🏃','🚴','🏋️','🧘','🤸','🥊','🏊','🚶','💪','🔥','❤️','🧠','📚','✍️','💻','🎧','🎸','🎨','🍅','☕\uFE0F','🧹']
const iconOf = p => ICONS[p.icon] || p.icon // a built-in icon's name, or an emoji
const shadeOf = color => `color-mix(in srgb, ${ACCENTS[color]} 30%, #0D1117)` // a preset's color, dimmed for backgrounds
const KEY = 'interval-presets'
const COUNTDOWN = 5000
const FAST = 5 // speed while the dial is held
const HOLD = 350 // how long a press lasts before it counts as a hold, in ms
const TICK = 440, GO = 523, EASE = 349 // beep pitches: counting down, activity starts, activity ends
let rate = 1, lastDing = {}
let ready = null // when the opening countdown ends
let settings = {work:60,rest:10,rounds:6}, extra = 0, elapsed = 0, started = null, offset = 0
let active = null, editing = null, lastPhase = '', audio, lock
let presets = []
try { presets = JSON.parse(localStorage.getItem(KEY)) || [] } catch {}
// Presets saved before the palette changed take the closest new color.
const NEAREST = {peach:'orange',rose:'red',gold:'yellow',lavender:'purple',sky:'blue',teal:'blue',sage:'green'}
presets = presets.map(p => ({...p, color:NEAREST[p.color] || p.color, work:Math.max(5, p.work), rest:Math.max(5, p.rest)}))

const clock = s => `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`
const duration = p => (p.work + p.rest)*p.rounds - p.rest
const accent = () => ACCENTS[active?.color] || ACCENTS.purple
const rounds = () => settings.rounds + extra
const total = () => (settings.work + settings.rest) * rounds() - settings.rest
const now = () => started === null ? elapsed : Math.min(total()*1000, offset + (Date.now() - started)*rate)

// Each layer is [pitch, volume, seconds to fade]. `wait` is in seconds.
function play(wait, attack, layers) {
  navigator.vibrate?.(80)
  if (!audio) return
  const at = audio.currentTime + wait
  for (const [pitch, volume, length] of layers) {
    const o = audio.createOscillator(), g = audio.createGain()
    o.frequency.value = pitch
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(volume, at + attack)
    g.gain.exponentialRampToValueAtTime(.001, at + length)
    o.connect(g).connect(audio.destination); o.start(at); o.stop(at + length)
  }
}
// A soft, low beep. The faint octave above gives it a little warmth.
const ding = (wait, pitch, length) => play(wait, .02, [[pitch, .5, length], [pitch*2, .06, length]])
// A small bell for the end of the workout: the higher layers fade first, as in a real one.
const chime = wait => play(wait, .006, [[659, .36, 3.2], [1318, .16, 2.3], [1819, .09, 1.4], [3559, .035, .6]])
// Beeps as each of the last `from` seconds begins, then a longer one at zero, or the chime if no pitch is given.
// Looks slightly ahead so they are evenly spaced.
function countdown(name, left, pitch, from = 3) {
  const second = Math.max(0, Math.ceil(left - .25))
  if (second > from || (lastDing.name === name && second >= lastDing.second)) return
  lastDing = {name, second}
  const wait = Math.max(0, left - second)/rate
  if (second) ding(wait, TICK, .5)
  else if (pitch) ding(wait, pitch, .9)
  else chime(wait)
}
function setRate(to) {
  if (started !== null) { offset = now(); started = Date.now() }
  rate = to
  $('dialbox').classList.toggle('fast', rate > 1)
}
async function awake(on) {
  try {
    if (on) lock = await navigator.wakeLock?.request('screen')
    else { await lock?.release(); lock = null }
  } catch {}
}

function render() {
  if (ready !== null && Date.now() >= ready) { started = ready; offset = 0; ready = null; lastPhase = 'Activity' }
  elapsed = now()
  const {work, rest} = settings, done = elapsed >= total()*1000
  if (done && started !== null) { started = null; awake(false) }
  const running = started !== null, cycle = (work+rest)*1000
  $('dialbox').classList.toggle('paused', !running && elapsed > 0 && !done)
  const round = Math.min(rounds(), Math.floor(elapsed/cycle)+1), within = elapsed % cycle
  const resting = !done && within >= work*1000 && round < rounds()
  const length = resting ? rest : work
  const left = done ? 0 : Math.max(0, length - (within - (resting ? work*1000 : 0))/1000)
  const phase = done ? 'Complete' : resting ? 'Rest' : 'Activity'
  if (lastPhase && phase !== lastPhase) {
    if (rate > 1) { setRate(1); $('dialbox').classList.add('spent') } // a hold only speeds through the current set or rest
  }
  if (running && resting) countdown(`rest ${round}`, left, GO, 0)
  else if (running) countdown(`set ${round}`, left, round === rounds() ? null : EASE) // the last set ends on the chime
  lastPhase = phase
  const color = resting ? (['blue','green'].includes(active?.color) ? '#F0F6FC' : '#70ABAF') : accent(), fill = done ? 0 : (resting ? 1-left/length : left/length)*100
  if (ready !== null) return renderCountdown()
  $('timer').style.setProperty('--a', resting ? color : SOFT[active?.color || 'purple'])
  $('ring').style.stroke = color
  $('ring').style.strokeDasharray = `${fill} 100`
  $('ring').style.opacity = fill > 0 ? 1 : 0
  $('phase').textContent = phase
  $('time').textContent = clock(Math.ceil(left))
  renderCount(round)
  $('hint').textContent = rate > 1 ? '▶︎▶︎' : running ? '❚❚' : '▶︎'
  $('dial').setAttribute('aria-label', running ? 'Pause timer' : 'Start timer')
  $('start').classList.toggle('going', running)
  $('startlabel').textContent = running ? 'Back to timer' : elapsed && !done ? 'Resume' : 'Start'
  $('restart').disabled = !running && !elapsed
  $('add').disabled = done || rounds() >= 99
}
// Added sets belong to this workout only, so they are shown apart from the preset's own count.
function renderCount(round) {
  const over = round - settings.rounds
  $('count').hidden = over > 0
  $('count').textContent = `Set ${round} of ${settings.rounds}`
  $('extra').hidden = !extra
  $('extra').textContent = over > 0 ? `Extra set ${over} of ${extra}` : `+${extra}`
  $('extra').disabled = !canRemove()
  $('extra').setAttribute('aria-label', `${$('extra').textContent}. Remove one extra set`)
}
// A set that has started, or whose rest before it has, can no longer be removed.
const canRemove = () => extra > 0 && now() < (total() - settings.work - settings.rest)*1000
function renderCountdown() {
  const left = ready - Date.now(), color = '#F0F6FC'
  countdown('ready', left/1000, GO)
  $('timer').style.setProperty('--a', color)
  $('ring').style.stroke = color
  $('ring').style.strokeDasharray = `${left/COUNTDOWN*100} 100`
  $('ring').style.opacity = 1
  $('phase').textContent = 'Get ready'
  $('time').textContent = Math.ceil(left/1000)
  renderCount(1)
  $('hint').textContent = '✕'
  $('dial').setAttribute('aria-label', 'Cancel countdown')
  $('start').classList.add('going')
  $('startlabel').textContent = 'Back to timer'
  $('restart').disabled = true
  $('add').disabled = rounds() >= 99
}
function reset() { setRate(1); started = ready = null; offset = elapsed = extra = 0; lastPhase = ''; lastDing = {}; awake(false) }

function begin() {
  audio ||= new (window.AudioContext || window.webkitAudioContext)()
  audio.resume()
  if (elapsed >= total()*1000) reset()
  if (elapsed) { offset = elapsed; started = Date.now() }
  else ready = Date.now() + COUNTDOWN
  awake(true)
  render()
}
// Press and hold speeds the timer up until release. A shorter press is a normal tap.
let holding, held = false
const frames = () => { if (rate > 1) { render(); requestAnimationFrame(frames) } }
$('dial').addEventListener('pointerdown', e => {
  held = false
  $('dialbox').classList.remove('spent')
  if (started === null || e.button) return
  holding = setTimeout(() => {
    if (started === null) return
    held = true; drag = null
    setRate(FAST); frames()
  }, HOLD)
})
function release() {
  clearTimeout(holding)
  $('dialbox').classList.remove('spent')
  if (rate > 1) { setRate(1); render() }
  if (held) setTimeout(() => held = false, 400) // the click that ends a hold must not also pause
}
for (const type of ['pointerup', 'pointercancel', 'blur']) addEventListener(type, release)
$('dial').addEventListener('touchmove', e => { if (held && e.cancelable) e.preventDefault() }, {passive:false}) // a hold doesn't swipe the page
$('dial').oncontextmenu = e => e.preventDefault()
$('dial').onclick = () => {
  if (held) { held = false; return }
  if (ready !== null) reset()
  else if (started !== null) { elapsed = now(); started = null; awake(false) }
  else return begin()
  render()
}
$('start').onclick = () => {
  if (started === null && ready === null) begin()
  show('timer')
}
$('restart').onclick = () => {
  const cycle = (settings.work + settings.rest)*1000
  const i = Math.min(rounds()-1, Math.floor(now()/cycle))
  const running = started !== null
  elapsed = offset = i*cycle; started = running ? Date.now() : null; lastPhase = ''; lastDing = {}
  render()
}
$('add').onclick = () => { extra++; render() }
$('extra').onclick = () => { if (canRemove()) extra--; render() }

function clamp(key, value) {
  const [, , min, max] = FIELDS.find(f => f[0] === key)
  return Math.min(max, Math.max(min, value))
}
function change(key, value) {
  value = clamp(key, value)
  if (value !== settings[key]) { reset(); active = null; settings = {...settings, [key]: value} }
  draw()
}
function el(tag, props, ...kids) {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...kids); return node
}
// Builds the Activity, Rest and Sets controls once, and returns a function that refreshes their numbers.
function steppers(box, get, change) {
  const inputs = FIELDS.map(([key, label, , , step]) => {
    const input = el('input', {inputMode: key === 'rounds' ? 'numeric' : 'text', ariaLabel: label})
    input.onchange = () => {
      const m = input.value.trim().match(key === 'rounds' ? /^(\d+)$/ : /^(?:(\d+):)?(\d+)$/)
      change(key, !m ? get()[key] : key === 'rounds' ? +m[1] : (+m[1] || 0)*60 + +m[2])
    }
    const button = (text, verb, by) => el('button', {type:'button', className:'step', textContent:text, ariaLabel:`${verb} ${label}`, onclick:() => change(key, get()[key] + by)})
    box.append(el('div', {className:'row'}, el('b', {textContent:label}), el('div', {}, button('−', 'Decrease', -step), ' ', input, ' ', button('+', 'Increase', step))))
    return [key, input]
  })
  return () => { for (const [key, input] of inputs) input.value = key === 'rounds' ? get()[key] : clock(get()[key]) }
}
const syncRows = steppers($('rows'), () => settings, change)
function draw() {
  syncRows()
  $('total').textContent = clock(duration(settings))
  closeRow = null
  $('list').replaceChildren(...(presets.length ? presets.map(card) : [el('p', {textContent:'No presets yet'})]))
  drawMenu()
  render()
}
function use(p) {
  reset(); settings = {work:p.work, rest:p.rest, rounds:p.rounds}; active = p; draw()
}
function menu(on) {
  $('menu').hidden = $('shade').hidden = !on
  $('chip').setAttribute('aria-expanded', on)
}
function drawMenu() {
  $('chipname').textContent = active ? `${iconOf(active)} ${active.name}` : 'Custom interval'
  document.documentElement.style.setProperty('--accent', accent())
  $('start').classList.toggle('preset-on', !!active) // white until a preset is chosen
  document.documentElement.style.setProperty('--soft', SOFT[active?.color || 'purple'])
  document.documentElement.style.setProperty('--on', ON[active?.color || 'purple'])
  $('menu').replaceChildren(...presets.map(p => {
    const dot = el('i', {}), current = active?.id === p.id
    dot.style.background = ACCENTS[p.color]
    const item = el('button', {onclick:() => { if (!current) use(p); menu(false); $('chip').focus() }},
      dot, el('b', {textContent:`${iconOf(p)} ${p.name}`}), el('span', {textContent:clock(duration(p))}))
    item.setAttribute('aria-current', current)
    return item
  }), ...(presets.length ? [] : [el('p', {textContent:'No presets yet'}),
    el('button', {textContent:'Create one in settings', onclick:() => show('settings')})]))
}
$('chip').onclick = () => menu($('menu').hidden)
$('shade').onclick = () => menu(false)
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('menu').hidden) { menu(false); $('chip').focus() } })

const SWIPE = 168 // width of the Edit and Delete buttons
let closeRow = null // closes the preset row that is swiped open
function card(p) {
  let from = null, base = 0, x = 0, moved = false, opened = false
  const slide = to => { x = to; load.style.transform = `translateX(${x}px)` }
  const toggle = on => {
    if (on && !opened) { closeRow?.(); closeRow = () => toggle(false) }
    else if (!on && opened) closeRow = null
    opened = on
    node.classList.remove('drag'); node.classList.toggle('open', on); slide(on ? -SWIPE : 0)
    if (!on) { delete node.dataset.sure; del.textContent = 'Delete' }
  }
  const load = el('button', {className:'load', onclick:() => {
    if (moved) { moved = false; return }
    if (opened) return toggle(false)
    if (active?.id !== p.id) use(p) // tapping the active preset must not restart a workout
  }}, el('span', {className:'tile', textContent:iconOf(p)}),
    el('span', {className:'info'}, el('b', {textContent:p.name}),
      el('small', {textContent:`${clock(p.work)} on, ${clock(p.rest)} rest, ${p.rounds} ${p.rounds === 1 ? 'set' : 'sets'}`})),
    el('span', {className:'length', textContent:clock(duration(p))}))
  load.style.setProperty('--shade', shadeOf(p.color))
  load.style.setProperty('--edge', SOFT[p.color])
  load.setAttribute('aria-current', active?.id === p.id)
  const start = at => { from = at; base = x; moved = false }
  const drag = at => {
    const dx = at - from
    if (!moved) { moved = true; node.classList.add('drag') }
    slide(Math.max(-SWIPE, Math.min(0, base + dx)))
  }
  const finish = at => {
    if (from !== null && moved) {
      toggle(base ? x < base + 40 : x < -40)
      if (!base && at - from > 60) show('timer') // a right swipe on a closed row goes back
    }
    from = null
  }
  const cancel = () => { if (from !== null && moved) toggle(!!base); from = null; moved = false }
  // Fingers: claim a sideways swipe from its very first movement, or iOS takes it over as a scroll and the row stops following.
  let startY = 0, sideways = null
  load.addEventListener('touchstart', e => {
    if (e.touches.length > 1) return cancel()
    start(e.touches[0].clientX); startY = e.touches[0].clientY; sideways = null
  }, {passive:true})
  load.addEventListener('touchmove', e => {
    if (from === null) return
    const {clientX, clientY} = e.touches[0], dx = Math.abs(clientX - from), dy = Math.abs(clientY - startY)
    if (sideways === null && dx !== dy) sideways = dx > dy
    if (!sideways) return
    if (e.cancelable) e.preventDefault()
    if (moved || dx >= 8) drag(clientX)
  }, {passive:false})
  load.addEventListener('touchend', e => finish(e.changedTouches[0].clientX))
  load.addEventListener('touchcancel', cancel)
  // Mouse and pen
  const touch = e => e.pointerType === 'touch'
  load.onpointerdown = e => { if (!touch(e) && e.isPrimary && !e.button) start(e.clientX) }
  load.onpointermove = e => {
    if (touch(e) || from === null || !e.isPrimary) return
    if (!moved && Math.abs(e.clientX - from) < 8) return
    if (!moved) load.setPointerCapture(e.pointerId)
    drag(e.clientX)
  }
  load.onpointerup = e => { if (!touch(e)) finish(e.clientX) }
  load.onpointercancel = e => { if (!touch(e)) cancel() }
  const edit = el('button', {className:'edit', textContent:'Edit', ariaLabel:`Edit ${p.name}`, onfocus:() => toggle(true), onclick:() => { toggle(false); open(p) }})
  const del = el('button', {className:'delete', textContent:'Delete', onfocus:() => toggle(true), onclick:() => {
    if (node.dataset.sure) {
      presets = presets.filter(x => x.id !== p.id); if (active?.id === p.id) active = null; store()
    } else { node.dataset.sure = 1; del.textContent = 'Confirm' }
  }})
  const node = el('div', {className:'preset'}, el('div', {className:'actions'}, edit, del), load)
  return node
}
function store() {
  try { localStorage.setItem(KEY, JSON.stringify(presets)) } catch { alert('Could not save on this device.') }
  draw()
}
// The save and edit pop-up works on a draft, which only becomes a preset on Save.
let draft = null
const syncDraft = steppers($('draftrows'), () => draft, (key, value) => { draft[key] = clamp(key, value); drawForm() })
const press = (node, on) => node.setAttribute('aria-pressed', on)
function drawForm() {
  const form = $('form')
  form.style.setProperty('--c', ACCENTS[draft.color])
  form.style.setProperty('--on', ON[draft.color])
  form.style.setProperty('--pale', shadeOf(draft.color))
  form.style.setProperty('--edge', SOFT[draft.color])
  for (const b of $('colors').children) press(b, b.dataset.key === draft.color)
  for (const b of $('icons').children) press(b, b.dataset.key === draft.icon)
  const custom = !ICONS[draft.icon]
  press($('pick'), custom)
  $('pick').textContent = custom ? draft.icon : '☺︎'
  $('summary').textContent = `${clock(draft.work)} on, ${clock(draft.rest)} rest × ${draft.rounds}`
  syncDraft()
}
function panel(id, trigger, on) {
  $(id).hidden = !on
  $(trigger).setAttribute('aria-expanded', on)
}
function pickIcon(icon) { draft.icon = icon; panel('emojipanel', 'pick', false); $('emoji').value = ''; drawForm() }
$('colors').append(...Object.keys(ACCENTS).map(key => {
  const b = el('button', {type:'button', ariaLabel:key[0].toUpperCase() + key.slice(1), onclick:() => { draft.color = key; drawForm() }})
  b.dataset.key = key
  b.style.setProperty('--c', ACCENTS[key])
  return b
}))
$('icons').append(...Object.keys(ICONS).map(key => {
  const b = el('button', {type:'button', textContent:ICONS[key], ariaLabel:key[0].toUpperCase() + key.slice(1), onclick:() => pickIcon(key)})
  b.dataset.key = key
  return b
}), el('button', {type:'button', id:'pick', ariaLabel:'Choose an emoji', onclick:() => panel('emojipanel', 'pick', $('emojipanel').hidden)}))
$('emojis').append(...EMOJIS.map(e => el('button', {type:'button', textContent:e, onclick:() => pickIcon(e)})))
$('emoji').oninput = () => {
  const parts = [...new Intl.Segmenter().segment($('emoji').value)].map(s => s.segment)
  const found = parts.filter(s => /\p{Extended_Pictographic}|\p{Regional_Indicator}{2}|\u20e3/u.test(s)).pop()
  if (found) pickIcon(found)
}
$('emoji').onkeydown = e => { if (e.key === 'Enter') e.preventDefault() }
$('gear').onclick = () => panel('draftrows', 'gear', $('draftrows').hidden)
$('cancel').onclick = () => $('dlg').close('no')

function open(p) {
  if (!p && presets.length >= 50) return alert('You have reached the 50-preset limit.')
  editing = p
  draft = {name:'', color:active?.color || 'purple', icon:active?.icon || 'timer', ...settings, ...p}
  $('dlgtitle').textContent = p ? 'Edit preset' : 'Save preset'
  $('name').value = draft.name
  $('emoji').value = ''
  panel('emojipanel', 'pick', false); panel('draftrows', 'gear', false)
  drawForm()
  $('dlg').returnValue = ''
  $('dlg').showModal()
  $('dlg').scrollTop = 0
}
$('dlg').onclose = () => {
  closeRow?.() // focus returns to the Edit button, which would leave its row open
  if ($('dlg').returnValue !== 'ok') return
  const {color, icon, work, rest, rounds} = draft
  const p = {id: editing?.id || String(Date.now()), name:$('name').value.trim(), color, icon, work, rest, rounds}
  presets = editing ? presets.map(x => x.id === p.id ? p : x) : [p, ...presets]
  if (!editing || active?.id === p.id) {
    const changed = FIELDS.some(([k]) => p[k] !== settings[k])
    if (!changed) active = p
    else if (started === null && ready === null && !elapsed) { settings = {work, rest, rounds}; active = p }
    else active = null
  }
  store()
}
$('save').onclick = () => open(null)

// The two screens sit side by side in a scroller. Touch swipes are native; mouse drags are handled below.
const TABS = ['timer', 'settings'], pages = $('pages')
let page = -1, settle, drag = null, dragged = false
function setPage(n) {
  if (n === page) return
  page = n
  menu(false); closeRow?.()
  document.querySelectorAll('nav button').forEach((b, i) => b.setAttribute('aria-current', i === n ? 'page' : 'false'))
  TABS.forEach((id, i) => { $(id).inert = i !== n })
}
function show(tab) {
  menu(false)
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches
  // Layout changes during a snapping scroll would cancel it, so pause snapping until it lands.
  pages.style.scrollSnapType = 'none'
  clearTimeout(settle)
  const left = () => TABS.indexOf(tab)*pages.clientWidth
  settle = setTimeout(() => { pages.scrollTo({left:left(), behavior:'instant'}); pages.style.scrollSnapType = ''; setPage(TABS.indexOf(tab)) }, 600)
  pages.scrollTo({left:left(), behavior:calm ? 'auto' : 'smooth'})
}
pages.onscroll = () => setPage(Math.round(pages.scrollLeft/pages.clientWidth))
setPage(0)
document.querySelectorAll('nav button').forEach(b => b.onclick = () => show(b.dataset.tab))

pages.addEventListener('pointerdown', e => {
  dragged = false
  clearTimeout(settle); pages.style.scrollSnapType = '' // a new touch takes over from a scroll in progress
  if (e.pointerType === 'mouse' && !e.button && !e.target.closest('.preset, input')) drag = {x:e.clientX, left:pages.scrollLeft, page}
})
pages.addEventListener('pointermove', e => {
  if (!drag) return
  const dx = e.clientX - drag.x
  if (!dragged) {
    if (Math.abs(dx) < 8) return
    dragged = true; pages.setPointerCapture(e.pointerId); pages.style.scrollSnapType = 'none'
  }
  pages.scrollLeft = drag.left - dx
})
function drop(e) {
  if (drag && dragged) {
    const dx = e.clientX - drag.x, to = drag.page + (dx < -60 ? 1 : dx > 60 ? -1 : 0)
    show(TABS[Math.max(0, Math.min(1, to))])
  }
  drag = null
}
pages.addEventListener('pointerup', drop)
pages.addEventListener('pointercancel', drop)
pages.addEventListener('click', e => { if (dragged) { dragged = false; e.stopPropagation(); e.preventDefault() } }, true)
document.addEventListener('visibilitychange', () => { if (!document.hidden && (started !== null || ready !== null)) { awake(true); audio?.resume() } })
setInterval(() => { if (started !== null || ready !== null) render() }, 100)
draw()

document.addEventListener('touchstart', () => {}, {passive:true}) // iPhone Safari only shows :active styles when a touch listener exists
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js')
