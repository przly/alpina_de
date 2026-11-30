// Motion for the desktop gallery. Swiper keeps the slides, the loop and the dots; this moves them.
// Trackpad swipes and drags follow the hand 1:1. On release the resting point is projected from the velocity,
// the closest image to it becomes the target, and a spring carries on at that same velocity.
// Swiper always jumps to its target at once; what you see is an additive animation on top, so any motion can
// be caught or redirected from where the slides are on screen.

const DECELERATION = 0.995 // per ms, how far a release is projected (iOS scrolling is 0.998)
const MAX_IMAGES = 3 // one swipe travels at most this far past the image it was released on
const SPRING = 15.7 // a spring response of 0.4s
const SPRING_FLICK = 11 // softer, so a flick glides in instead of being pulled
const SPRING_MAX = 20
const FLICK_SPEED = 1000 // px/s
const ID = 'gallery-slide'

const clamp = (value, min, max) => Math.min(Math.max(value, min), max)
const project = (velocity) => ((velocity / 1000) * DECELERATION) / (1 - DECELERATION)
const running = ({ wrapperEl }) => wrapperEl.getAnimations().filter(({ id }) => id === ID)

// --gallery-dur in milliseconds, 0 with reduced motion; the production build rewrites 400ms as .4s
export function readDuration(el) {
  const value = getComputedStyle(el).getPropertyValue('--gallery-dur').trim()
  return (parseFloat(value) || 0) * (value.endsWith('ms') ? 1 : 1000)
}

function moveTo(swiper, translate) {
  swiper.setTransition(0)
  swiper.setTranslate(translate)
  swiper.updateProgress(translate)
  swiper.updateActiveIndex()
  swiper.updateSlidesClasses()
}

// Catches the slides where they are on screen. Returns whether they were moving.
function hold(swiper) {
  const animations = running(swiper)
  const moving = animations.length > 0 || swiper.animating
  if (!moving) return false
  const translate = swiper.getTranslate()
  animations.forEach((animation) => animation.cancel())
  swiper.animating = false
  moveTo(swiper, translate)
  return true
}

// Moves 1:1 with the hand, wrapping around the loop
function track(swiper, dx) {
  const loopFix = () => swiper.loopFix({ direction: dx < 0 ? 'next' : 'prev', byMousewheel: true })
  loopFix()
  moveTo(swiper, swiper.translate + dx)
  loopFix()
}

// Runs a change that jumps the slides and returns how far (px) they moved away from where they were on screen
function jump(swiper, change) {
  const anchor = swiper.slides[swiper.activeIndex]
  const before = anchor.getBoundingClientRect().left
  change()
  return before - anchor.getBoundingClientRect().left
}

// Keyframes of a critically damped spring from `offset` px with `velocity` px/s to 0, without overshoot
function springKeyframes(offset, velocity) {
  const closing = velocity * offset < 0
  // At 2v/d the spring starts with no acceleration at all: no pull, no brake
  const natural = (2 * Math.abs(velocity)) / Math.abs(offset)
  const w = closing ? clamp(natural, Math.abs(velocity) > FLICK_SPEED ? SPRING_FLICK : SPRING, SPRING_MAX) : SPRING
  const v = closing && Math.abs(velocity) > w * Math.abs(offset) ? -w * offset : velocity
  const at = (t) => (offset + (v + w * offset) * t) * Math.exp(-w * t)

  const keyframes = []
  const frame = 1 / 60
  for (let t = 0; t < 1.5 && (t === 0 || Math.abs(at(t)) > 0.3 || Math.abs(at(t + frame)) > 0.3); t += frame) {
    keyframes.push({ transform: `translateX(${at(t)}px)` })
  }
  keyframes.push({ transform: 'translateX(0)' })
  return { keyframes, duration: (keyframes.length - 1) * frame * 1000 }
}

// Lets go of the slides at `velocity` (px/s, negative is towards the next image). Faster than `commitSpeed`,
// the direction alone decides and it goes at least one image that way.
function release(swiper, velocity, commitSpeed = Infinity) {
  const { slidesGrid } = swiper
  const size = slidesGrid[1] - slidesGrid[0]
  if (!size) return
  const position = -swiper.translate
  const closest = clamp(Math.round(position / size), 0, slidesGrid.length - 1)
  let target = Math.round((position - project(velocity)) / size)
  if (velocity <= -commitSpeed) target = Math.max(target, Math.floor(position / size) + 1)
  if (velocity >= commitSpeed) target = Math.min(target, Math.ceil(position / size) - 1)
  const images = clamp(target - closest, -MAX_IMAGES, MAX_IMAGES)

  const offset = jump(swiper, () => {
    swiper.slideTo(closest, 0)
    for (let i = 0; i < Math.abs(images); i += 1) {
      if (images > 0) swiper.slideNext(0)
      else swiper.slidePrev(0)
    }
  })
  if (Math.abs(offset) < 0.5 || !readDuration(swiper.el)) return
  const { keyframes, duration } = springKeyframes(offset, velocity)
  swiper.wrapperEl.animate(keyframes, { id: ID, duration, composite: 'add' })
}

// Arrow buttons. Every click counts, and a click mid-slide blends into the motion.
export function slideBy(swiper, direction) {
  swiper.animating = false // or Swiper's loop drops the click
  const distance = jump(swiper, () => (direction > 0 ? swiper.slideNext(0) : swiper.slidePrev(0)))
  const duration = readDuration(swiper.el)
  if (!duration || !distance) return
  swiper.wrapperEl.animate([{ transform: `translateX(${distance}px)` }, { transform: 'translateX(0)' }], {
    id: ID,
    duration,
    easing: getComputedStyle(swiper.el).getPropertyValue('--gallery-ease').trim() || 'ease-out',
    composite: 'add',
  })
}

// ---------- Trackpad ----------
// The browser doesn't say when the fingers lift, only that the steps start to fade. That's the release: the
// rest of the momentum is ignored and the spring takes over. Cancelling the events also keeps the browser's
// back/forward gesture from triggering. Vertical scrolling and pinch zoom pass through.

// Every scroll wobbles, so a gesture has to show clear sideways intent before the slides move, and it then
// stays locked to that direction.
const AXIS_START = 12 // px before the direction is decided
const AXIS_RATIO = 1.5 // how much more sideways than vertical it has to be
const AXIS_IDLE = 120 // ms without events that ends a vertical scroll
const AXIS_SWITCH = 40 // px of purely sideways movement that takes over from a vertical scroll
const IDLE = 50 // ms without events: the fingers have stopped
const FADE_EVENTS = 5 // this many steps that only shrink...
const FADE_RATIO = 0.9 // ...by at least this much
const FADE_MIN = 8 // ...from at least this many px

// `isBlocked` can hand the gesture to something else, such as a zoomed image
export function enableWheel(swiper, target, isBlocked = () => false) {
  let idleTimer
  let axis = null // 'x', 'y' or not decided yet
  let travel = { x: 0, y: 0 }
  let sidewaysRun = 0
  let tracking = false
  let released = false
  let steps = []
  let speed = 0
  let lastTime = 0

  const reset = () => {
    tracking = false
    released = false
    steps = []
    speed = 0
    lastTime = 0
  }

  const end = () => {
    clearTimeout(idleTimer)
    if (tracking && !released) release(swiper, 0)
    reset()
    axis = null
    travel = { x: 0, y: 0 }
    sidewaysRun = 0
  }

  // Returns the direction this gesture is locked to, if it's clear yet
  const readAxis = (step, dy) => {
    if (axis === 'x') {
      // A clear turn to vertical hands the gesture back to the page
      if (Math.abs(dy) > 10 && Math.abs(dy) > 2 * step) {
        end()
        axis = 'y'
      }
    } else if (axis === 'y') {
      sidewaysRun = step > 2 * Math.abs(dy) ? sidewaysRun + step : 0
      if (sidewaysRun >= AXIS_SWITCH) axis = 'x'
    } else {
      travel = { x: travel.x + step, y: travel.y + Math.abs(dy) }
      if (travel.x + travel.y >= AXIS_START) axis = travel.x >= AXIS_RATIO * travel.y ? 'x' : 'y'
    }
    return axis
  }

  const isFading = () =>
    steps.length === FADE_EVENTS &&
    steps[0] >= FADE_MIN &&
    steps.every((step, i) => i === 0 || step <= steps[i - 1]) &&
    steps.at(-1) <= steps[0] * FADE_RATIO

  // Momentum only shrinks: a step that grows, or a run that stops shrinking, is the hand again
  const isHand = (step) =>
    step > steps.at(-1) + 4 || (step > 4 && steps.length === FADE_EVENTS && steps.every((s) => s === step))

  const onWheel = (event) => {
    if (event.ctrlKey || isBlocked()) return
    const unit = event.deltaMode === 1 ? 16 : 1
    const dx = -event.deltaX * unit
    const dy = event.deltaY * unit
    const step = Math.abs(dx)
    clearTimeout(idleTimer)
    const direction = readAxis(step, dy)
    idleTimer = setTimeout(end, direction === 'x' ? IDLE : AXIS_IDLE)

    // Sideways steps are cancelled even when they don't move the slides, or the browser goes back
    if (event.cancelable && (direction === 'x' || step > Math.abs(dy))) event.preventDefault()
    if (direction !== 'x') return

    const turned = dx * speed < 0 && step > 2
    if (released && !turned && !isHand(step)) {
      steps = [...steps, step].slice(-FADE_EVENTS)
      return
    }
    if (released || turned) {
      reset()
    }
    tracking = true
    steps = [...steps, step].slice(-FADE_EVENTS)

    hold(swiper)
    track(swiper, dx)

    const elapsed = lastTime ? clamp(event.timeStamp - lastTime, 4, IDLE) : 16
    speed = lastTime ? speed + 0.4 * ((dx / elapsed) * 1000 - speed) : (dx / elapsed) * 1000
    lastTime = event.timeStamp

    if (isFading()) {
      released = true
      release(swiper, speed)
    }
  }

  target.addEventListener('wheel', onWheel, { passive: false, capture: true })
  return () => {
    clearTimeout(idleTimer)
    target.removeEventListener('wheel', onWheel, { capture: true })
  }
}

// ---------- Mouse and touch drag ----------

const DRAG_START = 8 // px before a press becomes a drag
const VELOCITY_WINDOW = 100 // ms
const COMMIT_SPEED = 400 // px/s, a drag let go faster than this always changes the image

export function enableDrag(swiper, target, isBlocked = () => false) {
  let pointer = null
  let suppressClick = false

  const onDown = (event) => {
    suppressClick = false
    if (pointer || !event.isPrimary || event.button !== 0 || isBlocked()) return
    // Pressing moving slides catches them
    const caught = hold(swiper)
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, caught, dragging: false, history: [] }
  }

  const onMove = (event) => {
    if (event.pointerId !== pointer?.id) return
    if (!pointer.dragging) {
      const dx = event.clientX - pointer.x
      if (Math.abs(dx) < DRAG_START || Math.abs(dx) < Math.abs(event.clientY - pointer.y)) return
      pointer.dragging = true
      pointer.x = event.clientX
      pointer.history = [{ x: event.clientX, time: event.timeStamp }]
      target.setPointerCapture(event.pointerId)
      target.classList.add('is-dragging')
      return
    }
    track(swiper, event.clientX - pointer.x)
    pointer.x = event.clientX
    pointer.history = [...pointer.history, { x: event.clientX, time: event.timeStamp }].filter(
      ({ time }) => event.timeStamp - time <= VELOCITY_WINDOW,
    )
  }

  const onUp = (event) => {
    if (event.pointerId !== pointer?.id) return
    const { dragging, caught, history } = pointer
    pointer = null
    target.classList.remove('is-dragging')
    if (!dragging && !caught) return
    suppressClick = event.type === 'pointerup'
    const recent = history.filter(({ time }) => event.timeStamp - time <= VELOCITY_WINDOW)
    const [first, last] = [recent[0], recent.at(-1)]
    const elapsed = recent.length > 1 ? event.timeStamp - first.time : 0
    release(swiper, elapsed ? ((last.x - first.x) / elapsed) * 1000 : 0, COMMIT_SPEED)
  }

  // A drag, or a press that caught the slides, must not open the gallery modal
  const onClick = (event) => {
    if (!suppressClick) return
    suppressClick = false
    event.preventDefault()
    event.stopPropagation()
  }
  const onDragStart = (event) => event.preventDefault()

  const listeners = [
    [target, 'pointerdown', onDown],
    [window, 'pointermove', onMove],
    [window, 'pointerup', onUp],
    [window, 'pointercancel', onUp],
    [target, 'click', onClick, true],
    [target, 'dragstart', onDragStart],
  ]
  listeners.forEach(([el, ...args]) => el.addEventListener(...args))
  return () => listeners.forEach(([el, ...args]) => el.removeEventListener(...args))
}
