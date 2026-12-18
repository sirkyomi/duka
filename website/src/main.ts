const hero = document.querySelector<HTMLElement>('.hero')!
const tools = Array.from(hero.querySelectorAll<HTMLButtonElement>('[data-mode]'))
const playback = hero.querySelector<HTMLButtonElement>('.playback')!
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let index = 0
let paused = reduced.matches
let visible = false
let timer: number | undefined

function selectTool(next: number) {
  index = next
  hero.dataset.tool = tools[next].dataset.mode
  tools.forEach((button, i) => button.setAttribute('aria-pressed', String(i === next)))
}

function updatePlayback() {
  clearInterval(timer)
  playback.setAttribute('aria-label', paused ? 'Play tool animation' : 'Pause tool animation')
  playback.classList.toggle('paused', paused)
  if (visible && !document.hidden && !paused) {
    timer = window.setInterval(() => selectTool((index + 1) % tools.length), 3200)
  }
}

tools.forEach((button, i) => {
  button.addEventListener('click', () => {
    paused = true
    selectTool(i)
    updatePlayback()
  })
})
playback.addEventListener('click', () => {
  paused = !paused
  updatePlayback()
})
reduced.addEventListener('change', () => {
  paused = reduced.matches
  updatePlayback()
})
document.addEventListener('visibilitychange', updatePlayback)
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting
  updatePlayback()
}).observe(hero.querySelector('.showcase')!)

const demo = document.querySelector('video')!
const mobile = matchMedia('(max-width: 820px)')
const desktopSrc = demo.src
const desktopPoster = demo.poster
function chooseDemo() {
  const wasPlaying = !demo.paused && !demo.ended
  demo.poster = mobile.matches ? demo.dataset.mobilePoster! : desktopPoster
  demo.src = mobile.matches ? demo.dataset.mobileSrc! : desktopSrc
  if (wasPlaying) demo.play().catch(() => {})
}
if (mobile.matches) chooseDemo()
mobile.addEventListener('change', chooseDemo)

let demoVisible = false
let autoStarted = false
function startDemoWhenVisible() {
  if (!demoVisible || reduced.matches || autoStarted) return
  autoStarted = true
  demo.play().catch(() => {})
}
new IntersectionObserver(([entry]) => {
  demoVisible = entry.isIntersecting
  startDemoWhenVisible()
}).observe(demo)
reduced.addEventListener('change', () => {
  if (reduced.matches) demo.pause()
  else startDemoWhenVisible()
})
document.querySelector('.watch')?.addEventListener('click', () => {
  autoStarted = true
  demo.play().catch(() => demo.focus())
})

const copyStatus = document.querySelector<HTMLElement>('.status')!
const copyButtons = document.querySelectorAll<HTMLButtonElement>('[data-copy]')
let reset: number | undefined
let latestCopy = 0
for (const button of copyButtons) {
  button.addEventListener('click', async () => {
    const request = ++latestCopy
    clearTimeout(reset)
    copyButtons.forEach(item => item.classList.remove('copied'))
    copyStatus.textContent = ''
    try {
      await navigator.clipboard.writeText(button.dataset.copy!)
      if (request !== latestCopy) return
      button.classList.add('copied')
      copyStatus.textContent = 'Copied'
    } catch {
      if (request !== latestCopy) return
      const range = document.createRange()
      range.selectNodeContents(button.parentElement!.querySelector('code')!)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
      copyStatus.textContent = 'Text selected. Copy it manually.'
    }
    reset = window.setTimeout(() => {
      button.classList.remove('copied')
      copyStatus.textContent = ''
    }, 2000)
  })
}

// Leave the first viewport and restored scroll positions alone.
if (!reduced.matches) {
  const reveals = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      entry.target.classList.remove('awaiting-scroll')
      reveals.unobserve(entry.target)
    }
  })
  const sections = '.intro, .demo-heading > *, .demo video, .setup h2, .setup p, .command, footer'
  for (const item of document.querySelectorAll(sections)) {
    if (item.getBoundingClientRect().top < window.innerHeight) continue
    item.classList.add('scroll-reveal', 'awaiting-scroll')
    reveals.observe(item)
  }
}
