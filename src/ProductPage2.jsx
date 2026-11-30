/* global enablePaginationSync */
import { useEffect } from 'react'
import './alpina/css/bundle.css'
import './ActivitiesPage.css'
import './ProductPage2.css'
import markup from './pdp/body-2.html?raw'
import localDataSource from './pdp/local-data.js.txt?raw'
import { createIndicator } from './pdp/galleryIndicator.js'
import { enableDrag, enableWheel, readDuration, slideBy } from './pdp/galleryMotion.js'
import { enableZoom } from './pdp/galleryZoom.js'

// Second product detail layout: same rebuilt Alpina markup as /product, but the gallery is one
// horizontal row of 1:1 slides that runs behind the buy box instead of a vertical thumbnail rail.
let scriptsLoaded = false

function loadScript(src) {
  return new Promise((resolve) => {
    const el = document.createElement('script')
    el.src = src
    el.onload = el.onerror = resolve
    document.body.appendChild(el)
  })
}

const isDesktop = window.matchMedia('(min-width: 1023px)')
const isMobile = window.matchMedia('(max-width: 767px)')

// Tablet L and up: the v2 looping row. The site itself only knows vertical thumbs with a fade.
function initDesktop(slider, pagination) {
  const swiper = new window.Swiper(slider, {
    speed: readDuration(slider),
    slidesPerView: 'auto',
    spaceBetween: 4,
    loop: true,
    allowTouchMove: false, // galleryMotion.js handles dragging
    pagination: { el: pagination, clickable: true },
  })
  const indicator = createIndicator(slider, pagination, { loop: true })
  swiper.on('setTranslate paginationRender', indicator.wake)
  const controls = slider.parentElement
  const prev = controls.querySelector('.pdp-controls__prev')
  const next = controls.querySelector('.pdp-controls__next')
  const onPrev = () => slideBy(swiper, -1)
  const onNext = () => slideBy(swiper, 1)
  prev.addEventListener('click', onPrev)
  next.addEventListener('click', onNext)
  const stopWheel = enableWheel(swiper, controls)
  const stopDrag = enableDrag(swiper, slider)

  return () => {
    prev.removeEventListener('click', onPrev)
    next.removeEventListener('click', onNext)
    stopWheel()
    stopDrag()
    indicator.destroy()
    swiper.destroy(true, true)
  }
}

// Tablet P: the repo's options from product-showcase.js
function initTablet(slider, pagination) {
  const swiper = new window.Swiper(slider, {
    slidesPerView: 'auto',
    spaceBetween: 16,
    watchOverflow: true,
    freeMode: true,
    pagination: { el: pagination, clickable: true },
  })
  const indicator = createIndicator(slider, pagination)
  swiper.on('setTranslate paginationRender', indicator.wake)

  return () => {
    indicator.destroy()
    swiper.destroy(true, true)
  }
}

// Mobile: native scrolling, with the dots synced by the repo's enablePaginationSync (01_default.js)
function initMobile(slider, pagination) {
  const stopSync = enablePaginationSync(slider.parentElement, pagination)
  const indicator = createIndicator(slider, pagination)

  return () => {
    indicator.destroy()
    stopSync?.()
  }
}

function initGallery(slider) {
  const pagination = slider.parentElement.querySelector('.swiper-pagination')
  let destroy
  const setup = () => {
    destroy?.()
    slider.scrollLeft = 0
    const init = isDesktop.matches ? initDesktop : isMobile.matches ? initMobile : initTablet
    destroy = init(slider, pagination)
  }
  setup()
  isDesktop.addEventListener('change', setup)
  isMobile.addEventListener('change', setup)
}

// Product gallery modal: one image at a time, left and right, at every width. The repo's script still opens
// and closes the modal; it only knows a vertical list, so this slider is set up here.
function initModal(slider) {
  const modal = slider.closest('.product-gallery-modal')
  const pagination = modal.querySelector('.swiper-pagination')
  const swiper = new window.Swiper(slider, {
    slidesPerView: 1,
    spaceBetween: 16,
    loop: true,
    speed: readDuration(slider),
    allowTouchMove: false, // galleryMotion.js handles dragging
    pagination: { el: pagination, clickable: true },
  })
  const indicator = createIndicator(slider, pagination, { loop: true })
  swiper.on('setTranslate paginationRender', indicator.wake)
  const zoom = enableZoom(swiper, slider)
  enableWheel(swiper, modal, zoom.isZoomed)
  enableDrag(swiper, slider, zoom.isZoomed)
  modal.querySelector('.product-gallery-modal__arrow--prev').addEventListener('click', () => slideBy(swiper, -1))
  modal.querySelector('.product-gallery-modal__arrow--next').addEventListener('click', () => slideBy(swiper, 1))

  document.addEventListener('click', (event) => {
    const image = event.target.closest('.product-showcase__image[data-modal-slide]')
    if (image) {
      zoom.zoomOut(false)
      slider.querySelector('.swiper-wrapper').getAnimations().forEach((animation) => animation.cancel())
      swiper.slideToLoop(Number(image.dataset.modalSlide) - 1, 0)
    }
  })
  document.addEventListener('keydown', ({ key }) => {
    if (!modal.classList.contains('is-open-modal')) return
    if (key === 'ArrowLeft') slideBy(swiper, -1)
    if (key === 'ArrowRight') slideBy(swiper, 1)
  })
}

function ProductPage2() {
  useEffect(() => {
    if (scriptsLoaded) return
    scriptsLoaded = true
    // Sandbox: skip the first-visit region picker the site opens when this cookie is missing
    document.cookie = 'region_selected=true; path=/; max-age=31536000'
    new Function(`${localDataSource}; window.localData = localData;`)()
    loadScript('/pdp/js/vendor.js')
      .then(() => loadScript('/pdp/js/bundle.js'))
      .then(() => {
        // The bundle initialises on DOMContentLoaded/load, which already fired
        document.dispatchEvent(new Event('DOMContentLoaded'))
        window.dispatchEvent(new Event('load'))

        const slider = document.querySelector('[data-slider-v2="product-showcase"]')
        if (slider && window.Swiper && !slider.dataset.ready) {
          slider.dataset.ready = 'true'
          initGallery(slider)
          initModal(document.querySelector('[data-slider-v2="product-gallery-modal"]'))
        }
      })
  }, [])

  // The class scopes this page's CSS so it beats the Alpina bundle, which loads after it in production
  return <div className="pdp-v2" style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: markup }} />
}

export default ProductPage2
