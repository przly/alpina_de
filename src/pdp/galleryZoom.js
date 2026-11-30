// Click to zoom into that spot of the image, click again to zoom out. While zoomed in, dragging or two-finger
// scrolling moves around the image instead of changing it. Changing the image zooms out.

const SCALE = 2
const PAN_START = 8 // px before a press becomes a pan
const RUBBER = 0.35 // how much the image still follows past its edge
const VELOCITY_WINDOW = 100 // ms
const GLIDE = 99 // ms of release velocity added on, as iOS does with a deceleration of 0.99

const clamp = (value, min, max) => Math.min(Math.max(value, min), max)

export function enableZoom(swiper, slider) {
  let img = null // the zoomed image
  let offset = { x: 0, y: 0 }
  let pan = null
  let suppressClick = false

  // Size of the picture itself, without the empty space object-fit leaves around it
  const pictureSize = (el) => {
    const fit = Math.min(el.clientWidth / el.naturalWidth, el.clientHeight / el.naturalHeight)
    return { width: el.naturalWidth * fit, height: el.naturalHeight * fit }
  }

  const fromCentre = (event) => {
    const box = slider.getBoundingClientRect()
    return { x: event.clientX - box.left - box.width / 2, y: event.clientY - box.top - box.height / 2 }
  }

  const limits = () => {
    const { width, height } = pictureSize(img)
    return {
      x: Math.max(0, (width * SCALE - slider.clientWidth) / 2),
      y: Math.max(0, (height * SCALE - slider.clientHeight) / 2),
    }
  }

  const within = ({ x, y }) => {
    const max = limits()
    return { x: clamp(x, -max.x, max.x), y: clamp(y, -max.y, max.y) }
  }

  const show = (next, animate) => {
    offset = next
    img.style.transition = animate ? '' : 'none'
    img.style.transform = `translate(${next.x}px, ${next.y}px) scale(${SCALE})`
  }

  const imageAt = (event) => {
    const el = event.target.closest?.('.swiper-slide')?.querySelector('img')
    if (!el?.naturalWidth) return null
    const { x, y } = fromCentre(event)
    const { width, height } = pictureSize(el)
    return Math.abs(x) <= width / 2 && Math.abs(y) <= height / 2 ? el : null
  }

  const zoomOut = (animate = true) => {
    if (!img) return
    img.style.transition = animate ? '' : 'none'
    img.style.transform = ''
    img = null
    pan = null
    slider.classList.remove('is-zoomed', 'is-panning')
  }

  const onClick = (event) => {
    if (suppressClick) {
      suppressClick = false
      return
    }
    if (img) {
      zoomOut()
      return
    }
    const target = imageAt(event)
    if (!target) return
    img = target
    slider.classList.add('is-zoomed')
    // The clicked spot stays under the pointer
    const point = fromCentre(event)
    show(within({ x: point.x * (1 - SCALE), y: point.y * (1 - SCALE) }), true)
  }

  const onDown = (event) => {
    suppressClick = false
    if (!img || pan || !event.isPrimary || event.button !== 0) return
    pan = { id: event.pointerId, x: event.clientX, y: event.clientY, moving: false, start: offset, history: [] }
  }

  const onMove = (event) => {
    if (!img) {
      slider.classList.toggle('can-zoom', slider.contains(event.target) && Boolean(imageAt(event)))
      return
    }
    if (event.pointerId !== pan?.id) return
    const dx = event.clientX - pan.x
    const dy = event.clientY - pan.y
    if (!pan.moving) {
      if (Math.hypot(dx, dy) < PAN_START) return
      pan.moving = true
      pan.x = event.clientX
      pan.y = event.clientY
      // Catch it where it is on screen, even mid-animation
      const { e, f } = new DOMMatrix(getComputedStyle(img).transform)
      pan.start = { x: e, y: f }
      slider.setPointerCapture(event.pointerId)
      slider.classList.add('is-panning')
      return
    }
    const free = { x: pan.start.x + dx, y: pan.start.y + dy }
    const edge = within(free)
    show({ x: edge.x + (free.x - edge.x) * RUBBER, y: edge.y + (free.y - edge.y) * RUBBER }, false)
    pan.history = [...pan.history, { x: event.clientX, y: event.clientY, time: event.timeStamp }].filter(
      ({ time }) => event.timeStamp - time <= VELOCITY_WINDOW,
    )
  }

  const onUp = (event) => {
    if (event.pointerId !== pan?.id) return
    const { moving, history } = pan
    pan = null
    slider.classList.remove('is-panning')
    if (!moving) return
    suppressClick = event.type === 'pointerup'
    const recent = history.filter(({ time }) => event.timeStamp - time <= VELOCITY_WINDOW)
    const [first, last] = [recent[0], recent.at(-1)]
    const elapsed = recent.length > 1 ? event.timeStamp - first.time : 0
    const glide = elapsed ? GLIDE / elapsed : 0
    show(
      within({
        x: offset.x + (glide && (last.x - first.x) * glide),
        y: offset.y + (glide && (last.y - first.y) * glide),
      }),
      true,
    )
  }

  const onWheel = (event) => {
    if (!img || event.ctrlKey) return
    event.preventDefault()
    const unit = event.deltaMode === 1 ? 16 : 1
    show(within({ x: offset.x - event.deltaX * unit, y: offset.y - event.deltaY * unit }), false)
  }

  slider.addEventListener('click', onClick)
  slider.addEventListener('pointerdown', onDown)
  slider.addEventListener('wheel', onWheel, { passive: false })
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
  window.addEventListener('resize', () => zoomOut(false))
  swiper.on('slideChange', () => zoomOut())

  return { isZoomed: () => Boolean(img), zoomOut }
}
