type Phase = 'prompt' | 'point' | 'sketch' | 'generating' | 'updated'

const LOOP_MS = 18000
const PROMPT_TEXT = 'Design a calm daily task app for Takt'
const SKETCH_TEXT = '"Make bar thicker & show 40%"'

const root = document.getElementById('stage-root')
const revEl = document.getElementById('stage-rev')
const metaRightDesktop = document.querySelector<HTMLElement>('.meta-right-desktop')
const promptTypedEl = document.getElementById('prompt-typed')
const autoLiveBadge = document.getElementById('auto-live-badge')
const targetBadge = document.getElementById('target-badge')
const progressLabel = document.getElementById('progress-label')
const progressPct = document.getElementById('progress-pct')
const sketchTypedEl = document.getElementById('sketch-typed')
const taskList = document.getElementById('task-list')
const darkroomCmd = document.getElementById('darkroom-cmd')
const darkroomStatus = document.getElementById('darkroom-status')
const darkroomTimer = document.getElementById('darkroom-timer')
const darkroomFill = document.getElementById('darkroom-progress-fill')
const pauseBtn = document.getElementById('btn-pause')
const pauseLabel = document.getElementById('pause-label')
const restoreBtn = document.getElementById('btn-restore')
const acceptBtn = document.getElementById('btn-accept')
const heroPill = document.getElementById('hero-pill')
const heroCopyStatus = document.getElementById('hero-copy-status')
const phaseButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-jump-phase]'))

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

let elapsedMs = reducedMotion ? 14000 : 0
let paused = reducedMotion
let lastFrame = performance.now()
let currentPhase: Phase | null = null

function phaseForTime(ms: number): Phase {
  if (ms < 3800) return 'prompt'
  if (ms < 6800) return 'point'
  if (ms < 10500) return 'sketch'
  if (ms < 13500) return 'generating'
  return 'updated'
}

function formatTimer(ms: number): string {
  const sec = Math.min(18, Math.floor(ms / 1000))
  return `0:${String(sec).padStart(2, '0')} / 0:18`
}

function applyPhase(phase: Phase) {
  if (!root || currentPhase === phase) return
  currentPhase = phase
  root.dataset.phase = phase

  for (const btn of phaseButtons) {
    btn.setAttribute('aria-pressed', String(btn.dataset.jumpPhase === phase))
  }

  if (phase === 'prompt') {
    if (revEl) revEl.textContent = 'rev 1'
    if (metaRightDesktop) metaRightDesktop.textContent = 'Live server ready'
    if (targetBadge) targetBadge.textContent = 'Rendering rev 1...'
    if (progressLabel) progressLabel.textContent = '2 of 8 completed'
    if (progressPct) progressPct.textContent = '25%'
    if (darkroomCmd) darkroomCmd.textContent = '/duka Design a calm daily task app'
    if (darkroomStatus) darkroomStatus.textContent = 'Auto-starting live mode...'
    if (taskList && !reducedMotion) {
      taskList.classList.add('is-entering')
      requestAnimationFrame(() => {
        requestAnimationFrame(() => taskList.classList.remove('is-entering'))
      })
    }
  } else if (phase === 'point') {
    if (revEl) revEl.textContent = 'rev 6'
    if (metaRightDesktop) metaRightDesktop.textContent = 'Zoom 100%'
    if (targetBadge) targetBadge.textContent = '#progress_strip'
    if (progressLabel) progressLabel.textContent = '2 of 8 completed'
    if (progressPct) progressPct.textContent = '25%'
    if (darkroomCmd) darkroomCmd.textContent = 'Selecting #progress_strip'
    if (darkroomStatus) darkroomStatus.textContent = 'Inspecting 318 x 74'
  } else if (phase === 'sketch') {
    if (revEl) revEl.textContent = 'rev 6'
    if (metaRightDesktop) metaRightDesktop.textContent = 'Zoom 100%'
    if (targetBadge) targetBadge.textContent = '#progress_strip'
    if (progressLabel) progressLabel.textContent = '2 of 8 completed'
    if (progressPct) progressPct.textContent = '25%'
    if (darkroomCmd) darkroomCmd.textContent = 'Sketching note on #progress_strip'
    if (darkroomStatus) darkroomStatus.textContent = 'Sending to local agent...'
  } else if (phase === 'generating') {
    if (revEl) revEl.textContent = 'rev 6 -> 7'
    if (metaRightDesktop) metaRightDesktop.textContent = 'Generating...'
    if (targetBadge) targetBadge.textContent = 'Generating rev 7...'
    if (progressLabel) progressLabel.textContent = '2 of 8 completed'
    if (progressPct) progressPct.textContent = '25%'
    if (darkroomCmd) darkroomCmd.textContent = '"Make progress bar thicker and show 40%"'
    if (darkroomStatus) darkroomStatus.textContent = 'Generating updated preview...'
  } else {
    if (revEl) revEl.textContent = 'rev 7'
    if (metaRightDesktop) metaRightDesktop.textContent = 'Zoom 100%'
    if (targetBadge) targetBadge.textContent = '#progress_strip  rev 7'
    if (progressLabel) progressLabel.textContent = '3 of 8 completed'
    if (progressPct) progressPct.textContent = '40%'
    if (darkroomCmd) darkroomCmd.textContent = '"Make progress bar thicker and show 40%"'
    if (darkroomStatus) darkroomStatus.textContent = 'Updated rev 6 to 7'
  }
}

function renderFrame(ms: number) {
  const phase = phaseForTime(ms)
  applyPhase(phase)

  if (phase === 'prompt') {
    const progress = Math.max(0, Math.min(1, (ms - 200) / 1900))
    const chars = reducedMotion ? PROMPT_TEXT.length : Math.max(1, Math.round(progress * PROMPT_TEXT.length))
    if (promptTypedEl) promptTypedEl.textContent = PROMPT_TEXT.slice(0, chars)
    if (autoLiveBadge) autoLiveBadge.classList.toggle('is-hidden', !reducedMotion && ms < 1600)
  } else {
    if (promptTypedEl) promptTypedEl.textContent = PROMPT_TEXT
    if (autoLiveBadge) autoLiveBadge.classList.remove('is-hidden')
  }

  if (phase === 'sketch') {
    const progress = Math.max(0, Math.min(1, (ms - 7100) / 1700))
    const chars = reducedMotion ? SKETCH_TEXT.length : Math.max(1, Math.round(progress * SKETCH_TEXT.length))
    if (sketchTypedEl) sketchTypedEl.textContent = SKETCH_TEXT.slice(0, chars)
  } else {
    if (sketchTypedEl) sketchTypedEl.textContent = SKETCH_TEXT
  }

  if (darkroomTimer) darkroomTimer.textContent = formatTimer(ms)
  if (darkroomFill) darkroomFill.style.width = `${(ms / LOOP_MS) * 100}%`
}

function setPaused(next: boolean) {
  paused = next
  if (pauseBtn) {
    pauseBtn.setAttribute('aria-pressed', String(paused))
    pauseBtn.setAttribute('aria-label', paused ? 'Play demo' : 'Pause demo')
  }
  if (pauseLabel) pauseLabel.textContent = paused ? 'Play' : 'Pause'
  if (!paused) lastFrame = performance.now()
}

function jumpTo(ms: number) {
  elapsedMs = ms % LOOP_MS
  lastFrame = performance.now()
  renderFrame(elapsedMs)
}

function tick(now: number) {
  if (!paused) {
    const delta = Math.min(100, now - lastFrame)
    elapsedMs = (elapsedMs + delta) % LOOP_MS
    renderFrame(elapsedMs)
  }
  lastFrame = now
  requestAnimationFrame(tick)
}

pauseBtn?.addEventListener('click', () => setPaused(!paused))

for (const btn of phaseButtons) {
  btn.addEventListener('click', () => {
    const target = btn.dataset.jumpPhase as Phase | undefined
    if (target === 'point') jumpTo(4000)
    else if (target === 'sketch') jumpTo(8800)
    else if (target === 'updated') jumpTo(14000)
  })
}

restoreBtn?.addEventListener('click', () => jumpTo(8800))

let acceptTimer: number | undefined
acceptBtn?.addEventListener('click', () => {
  if (!acceptBtn) return
  if (acceptTimer !== undefined) window.clearTimeout(acceptTimer)
  acceptBtn.textContent = 'Pinned rev 7'
  acceptTimer = window.setTimeout(() => {
    if (acceptBtn) acceptBtn.textContent = 'Accept rev 7'
    acceptTimer = undefined
  }, 1400)
})

async function copyText(button: HTMLButtonElement, text: string, statusEl?: HTMLElement | null) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    document.execCommand('copy')
    area.remove()
  }
  button.classList.add('is-copied')
  const label = button.querySelector<HTMLElement>('.cmd-copy-label')
  if (label) label.textContent = 'Copied'
  if (statusEl) statusEl.textContent = `Copied ${text.trim()}`
  window.setTimeout(() => {
    button.classList.remove('is-copied')
    if (label) label.textContent = 'Copy'
  }, 1400)
}

heroPill?.addEventListener('click', () => {
  jumpTo(2200)
  copyText(heroPill as HTMLButtonElement, heroPill.dataset.copy || '/duka ', heroCopyStatus)
})

for (const btn of document.querySelectorAll<HTMLButtonElement>('.cmd-copy')) {
  btn.addEventListener('click', () => {
    copyText(btn, btn.dataset.copy || '')
  })
}

setPaused(paused)
renderFrame(elapsedMs)
requestAnimationFrame(tick)
