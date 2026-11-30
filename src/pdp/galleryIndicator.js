// Pagination dots that follow the slides' position on screen, frame by frame: the dash stretches from one dot
// to the next along with the swipe, scroll or animation. The repo's or Swiper's own pagination still creates
// the dots and handles clicks.

const MAX_DOTS = 7 // a window of dots that follows the active one
const DOT = 4
const DASH = 24
const GAP = 4
const EDGE_SCALE = 0.5 // of the outermost dot when more images follow on that side

const clamp = (value, min, max) => Math.min(Math.max(value, min), max)

// Position in images, e.g. 2.5 is halfway between the third and fourth, measured so it includes any animation
function readPosition(slider, count, loop) {
  const slides = slider.querySelectorAll('.swiper-slide')
  if (slides.length < 2) return 0
  const first = slides[0].getBoundingClientRect().left
  const size = slides[1].getBoundingClientRect().left - first
  if (!size) return 0
  const origin = slider.getBoundingClientRect().left + parseFloat(getComputedStyle(slider).paddingLeft)
  const index = loop ? Number(slides[0].dataset.swiperSlideIndex) : 0
  const position = index + (origin - first) / size
  return loop ? ((position % count) + count) % count : clamp(position, 0, count - 1)
}

function render(dots, position) {
  const last = dots.length - 1
  // Between the last and the first image the dash runs back along the dots
  const active = position > last ? last * (1 - (position - last)) : position
  const lastStart = Math.max(dots.length - MAX_DOTS, 0)
  const start = clamp(active - Math.floor(MAX_DOTS / 2), 0, lastStart)
  const end = start + MAX_DOTS - 1

  dots.forEach((dot, i) => {
    const on = clamp(1 - Math.abs(i - active), 0, 1)
    const shown = 1 - clamp(Math.max(start - i, i - end), 0, 1)
    const leftEdge = clamp(1 - (i - start), 0, 1) * clamp(start, 0, 1)
    const rightEdge = clamp(1 - (end - i), 0, 1) * clamp(lastStart - start, 0, 1)
    const { style } = dot
    style.width = `${shown * (DOT + (DASH - DOT) * on)}px`
    style.setProperty('margin-right', `${(shown - 1) * GAP}px`, 'important')
    style.opacity = shown
    style.visibility = shown ? '' : 'hidden'
    style.transform = `scale(${1 - (1 - EDGE_SCALE) * Math.max(leftEdge, rightEdge)})`
    style.setProperty('--active', on)
  })
}

// Returns `wake`, to call when the slides may have started moving, and `destroy`
export function createIndicator(slider, pagination, { loop = false } = {}) {
  const wrapper = slider.querySelector('.swiper-wrapper')
  let frame = null
  let shownPosition = null
  let shownDots = []
  let idle = 0

  const update = () => {
    const dots = [...pagination.querySelectorAll('.swiper-pagination-bullet')]
    const position = dots.length ? readPosition(slider, dots.length, loop) : 0
    const changed =
      dots.length !== shownDots.length || dots[0] !== shownDots[0] || Math.abs(position - shownPosition) > 0.0005
    if (changed) {
      render(dots, position)
      shownDots = dots
      shownPosition = position
    }
    return changed
  }

  const tick = () => {
    const moving = update() || wrapper.getAnimations().length > 0
    idle = moving ? 0 : idle + 1
    frame = idle < 10 ? requestAnimationFrame(tick) : null
    // At rest on an image: land exactly
    const image = Math.round(shownPosition)
    if (!frame && Math.abs(shownPosition - image) < 0.01) render(shownDots, loop ? image % shownDots.length : image)
  }

  const wake = () => {
    idle = 0
    frame ??= requestAnimationFrame(tick)
  }

  slider.addEventListener('scroll', wake, { passive: true })
  window.addEventListener('resize', wake)
  wake()

  return {
    wake,
    destroy() {
      cancelAnimationFrame(frame)
      slider.removeEventListener('scroll', wake)
      window.removeEventListener('resize', wake)
      shownDots.forEach((dot) => dot.removeAttribute('style'))
    },
  }
}
