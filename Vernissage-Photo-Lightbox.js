// ==UserScript==
// @name         Vernissage Photo Lightbox
// @namespace    https://vernissage.photos/
// @version      2.0.0
// @description  Fullscreen photo viewer with cursor-centered zoom and panning
// @match        https://vernissage.photos/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(() => {
    'use strict';

    const OVERLAY_ID = 'vpl-overlay';
    const PHOTO_SELECTOR = '.photo-image-container img.link, gallery-item.g-active-item img.g-image-item';

    // Не запускаем скрипт повторно.
    if (document.getElementById(OVERLAY_ID)) return;

    const style = document.createElement('style');
    style.textContent = `
        #${OVERLAY_ID} {
            position: fixed;
            inset: 0;
            z-index: 2147483647;
            display: none;
            background: rgba(0, 0, 0, .96);
            color: #eee;
            font: 14px Arial, sans-serif;
            user-select: none;
            -webkit-user-select: none;
        }

        #${OVERLAY_ID}.vpl-open {
            display: block;
        }

        #${OVERLAY_ID} #vpl-stage {
            position: absolute;
            inset: 0;
            overflow: hidden;
            cursor: grab;
            touch-action: none;
        }

        #${OVERLAY_ID} #vpl-stage.vpl-dragging {
            cursor: grabbing;
        }

        #${OVERLAY_ID} #vpl-image {
            position: absolute;
            left: 50%;
            top: 50%;
            max-width: none;
            max-height: none;
            width: auto;
            height: auto;
            object-fit: contain;
            transform-origin: center center;
            pointer-events: none;
            will-change: transform;
        }

        #${OVERLAY_ID} #vpl-toolbar {
            position: absolute;
            left: 50%;
            bottom: 20px;
            transform: translateX(-50%);
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 8px 12px;
            background: rgba(25, 25, 25, .3);
            border: 1px solid #555;
            border-radius: 8px;
            box-shadow: 0 2px 12px #0008;
            white-space: nowrap;
        }
        #${OVERLAY_ID} #vpl-fit {
            background: rgba(25, 25, 25, .3);
        }

        #${OVERLAY_ID} #vpl-100 {
            background: rgba(25, 25, 25, .3);
        }

        #${OVERLAY_ID} button {
            border: 1px solid #666;
            border-radius: 5px;
            padding: 6px 12px;
            background: #333;
            color: #eee;
            font: inherit;
            cursor: pointer;
        }

        #${OVERLAY_ID} button:hover {
            background: #505050;
        }

        #${OVERLAY_ID} #vpl-scale {
            min-width: 48px;
            text-align: center;
            color: #bbb;
            font-variant-numeric: tabular-nums;
        }

        #${OVERLAY_ID} #vpl-close {
            position: absolute;
            top: 16px;
            right: 20px;
            width: 40px;
            height: 40px;
            padding: 0;
            border: 0;
            border-radius: 50%;
            background: rgba(50, 50, 50, .5);
            color: white;
            font-size: 26px;
            line-height: 40px;
        }

        #${OVERLAY_ID} #vpl-hint {
            position: absolute;
            top: 22px;
            left: 50%;
            transform: translateX(-50%);
            color: #999;
            font-size: 12px;
            pointer-events: none;
        }

        @media (max-width: 600px) {
            #${OVERLAY_ID} #vpl-toolbar {
                bottom: 12px;
                gap: 5px;
                padding: 6px;
            }

            #${OVERLAY_ID} button {
                padding: 6px 9px;
            }

            #${OVERLAY_ID} #vpl-hint {
                top: 12px;
                left: 12px;
                transform: none;
            }
        }
    `;
    document.head.appendChild(style);

    // Создаём интерфейс просмотрщика.
    const overlay = document.createElement('div');
    overlay.id = OVERLAY_ID;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-label', 'Photo viewer');

    overlay.innerHTML = `
        <div id="vpl-stage">
            <img id="vpl-image" draggable="false">
        </div>

        <!--<div id="vpl-hint">
            Колесо — масштаб · Перетаскивание — перемещение · Esc — закрыть
        </div>-->

        <button id="vpl-close" title="Закрыть (Esc)">×</button>

        <div id="vpl-toolbar">
            <button id="vpl-fit">Fit</button>
            <button id="vpl-100">100%</button>
            <span id="vpl-scale">100%</span>
        </div>
    `;

    document.body.appendChild(overlay);

    const stage = overlay.querySelector('#vpl-stage');
    const image = overlay.querySelector('#vpl-image');
    const scaleLabel = overlay.querySelector('#vpl-scale');

    let scale = 1;
    let x = 0;
    let y = 0;
    let fitScale = 1;

    let dragging = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let dragOriginX = 0;
    let dragOriginY = 0;

    let previousOverflow = '';
    let previousFocus = null;

    const MIN_SCALE = 0.05;
    const MAX_SCALE = 20;
    const ZOOM_FACTOR = 1.15;

    function updateTransform() {
        image.style.transform =
            `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) scale(${scale})`;

        scaleLabel.textContent = `${Math.round(scale * 100)}%`;
    }

    function fitImage() {
        if (!image.naturalWidth || !image.naturalHeight) return;

        const rect = stage.getBoundingClientRect();

        const availableWidth = rect.width * 0.96;
        const availableHeight = rect.height * 0.94;

        fitScale = Math.min(
            availableWidth / image.naturalWidth,
            availableHeight / image.naturalHeight
        );

        scale = fitScale;
        x = 0;
        y = 0;

        updateTransform();
    }

    function actualSize() {
        scale = 1;
        x = 0;
        y = 0;
        updateTransform();
    }

    function zoomAt(clientX, clientY, factor) {
        const rect = stage.getBoundingClientRect();

        const cursorX = clientX - rect.left - rect.width / 2;
        const cursorY = clientY - rect.top - rect.height / 2;

        const newScale = Math.max(
            MIN_SCALE,
            Math.min(MAX_SCALE, scale * factor)
        );

        if (newScale === scale) return;

        // Координаты точки изображения под курсором
        // до изменения масштаба.
        const imageX = (cursorX - x) / scale;
        const imageY = (cursorY - y) / scale;

        // Сохраняем эту точку под курсором.
        x = cursorX - imageX * newScale;
        y = cursorY - imageY * newScale;

        scale = newScale;
        updateTransform();
    }

    function closeViewer() {
        overlay.classList.remove('vpl-open');
        document.body.style.overflow = previousOverflow;

        image.removeAttribute('src');

        dragging = false;
        stage.classList.remove('vpl-dragging');

        if (previousFocus && previousFocus.isConnected) {
            previousFocus.focus({ preventScroll: true });
        }
    }

    function openViewer(sourceImage) {
        const src = sourceImage.currentSrc || sourceImage.src;
        if (!src) return;

        previousFocus = document.activeElement;
        previousOverflow = document.body.style.overflow;

        image.onload = () => {
            fitImage();
        };

        image.onerror = () => {
            console.warn('[VPL] Не удалось загрузить изображение:', src);
        };

        image.src = src;

        overlay.classList.add('vpl-open');
        document.body.style.overflow = 'hidden';

        if (image.complete && image.naturalWidth) {
            fitImage();
        }
    }

    // Перехватываем клик по фотографии до обработчиков сайта.
    // Обычный клик сразу открывает наш просмотрщик.
    document.addEventListener('click', event => {
        if (event.button !== 0) return;
        if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;

        const target = event.target;
        if (!(target instanceof Element)) return;

        // Обычная одиночная фотография.
        let photo = target.closest('.photo-image-container img.link');

        // Фотография внутри карусели.
        if (!photo) {
            const galleryItem = target.closest('gallery-item');

            if (galleryItem) {
                photo = galleryItem.querySelector('img.g-image-item');
            }
        }

        if (!photo || overlay.contains(photo)) return;

        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();

        openViewer(photo);
    }, true);

    // Масштабирование относительно положения курсора.
    stage.addEventListener('wheel', event => {
        if (!overlay.classList.contains('vpl-open')) return;

        event.preventDefault();

        const factor = event.deltaY < 0
            ? ZOOM_FACTOR
            : 1 / ZOOM_FACTOR;

        zoomAt(event.clientX, event.clientY, factor);
    }, { passive: false });

    // Перетаскивание фотографии.
    stage.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        if (event.target.closest('button')) return;

        dragging = true;

        dragStartX = event.clientX;
        dragStartY = event.clientY;
        dragOriginX = x;
        dragOriginY = y;

        stage.classList.add('vpl-dragging');
        stage.setPointerCapture(event.pointerId);
    });

    stage.addEventListener('pointermove', event => {
        if (!dragging) return;

        x = dragOriginX + event.clientX - dragStartX;
        y = dragOriginY + event.clientY - dragStartY;

        updateTransform();
    });

    function stopDragging() {
        dragging = false;
        stage.classList.remove('vpl-dragging');
    }

    stage.addEventListener('pointerup', stopDragging);
    stage.addEventListener('pointercancel', stopDragging);
    stage.addEventListener('lostpointercapture', stopDragging);

    // Кнопки управления.
    overlay.querySelector('#vpl-fit').addEventListener('click', fitImage);
    overlay.querySelector('#vpl-100').addEventListener('click', actualSize);
    overlay.querySelector('#vpl-close').addEventListener('click', closeViewer);

    // Закрытие по Esc.
    document.addEventListener('keydown', event => {
        if (!overlay.classList.contains('vpl-open')) return;

        if (event.key === 'Escape') {
            event.preventDefault();
            closeViewer();
        }
    });

    // Пересчитываем Fit при изменении размеров окна.
    window.addEventListener('resize', () => {
        if (overlay.classList.contains('vpl-open')) {
            fitImage();
        }
    });

    console.log('[VPL] Vernissage Photo Lightbox 2.0.0 loaded');
})();
