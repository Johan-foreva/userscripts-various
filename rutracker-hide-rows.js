// ==UserScript==
// @name         RuTracker — Hide rows
// @namespace    https://rutracker.org/
// @version      1.1
// @description  Добавляет кнопку скрытия строк в таблицах выдачи поиска по RuTracker
// @match        https://rutracker.org/*
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const table = document.querySelector('#tor-tbl');
    if (!table) return;

    const tbody = table.querySelector('tbody');
    const headerRow = table.querySelector('thead tr');

    if (!tbody || !headerRow) return;

    const BUTTON_WIDTH = 24;

    // Запоминаем исходную ширину таблицы и каждого столбца
    const firstRow = tbody.querySelector('tr');
    if (!firstRow) return;

    const originalWidths = Array.from(firstRow.cells, cell =>
        cell.getBoundingClientRect().width
    );

    const originalTableWidth = table.getBoundingClientRect().width;

    // Выделяем место под новую колонку внутри исходной ширины
    const availableWidth = originalTableWidth - BUTTON_WIDTH;
    const scale = availableWidth / originalWidths.reduce((a, b) => a + b, 0);

    // Создаём colgroup с пересчитанными ширинами
    const colgroup = document.createElement('colgroup');

    const buttonCol = document.createElement('col');
    buttonCol.style.width = `${BUTTON_WIDTH}px`;
    colgroup.appendChild(buttonCol);

    originalWidths.forEach(width => {
        const col = document.createElement('col');
        col.style.width = `${width * scale}px`;
        colgroup.appendChild(col);
    });

    table.insertBefore(colgroup, table.firstChild);

    // Сохраняем исходную ширину таблицы
    table.style.tableLayout = 'fixed';
    table.style.width = `${originalTableWidth}px`;

    // Добавляем пустой заголовок
    const headerCell = document.createElement('th');
    headerCell.className = 'hide-row-header';
    headerCell.style.width = `${BUTTON_WIDTH}px`;
    headerRow.insertBefore(headerCell, headerRow.firstChild);

    // Корректируем colspan подвала
    table.querySelectorAll('tfoot td[colspan]').forEach(cell => {
        cell.colSpan += 1;
    });

    // Стили кнопки
    const style = document.createElement('style');
    style.textContent = `
        #tor-tbl .hide-row-header,
        #tor-tbl td.hide-row-cell {
            width: ${BUTTON_WIDTH}px;
            min-width: ${BUTTON_WIDTH}px;
            max-width: ${BUTTON_WIDTH}px;
            box-sizing: border-box;
            padding: 1px 2px;
            text-align: center;
        }

        #tor-tbl .hide-row-btn {
            cursor: pointer;
            opacity: 0.45;
            user-select: none;
        }

        #tor-tbl .hide-row-btn:hover {
            opacity: 1;
        }
    `;
    document.head.appendChild(style);

    function addHideButtons() {
        tbody.querySelectorAll('tr').forEach(row => {
            if (row.querySelector('.hide-row-cell')) return;

            const cell = document.createElement('td');
            cell.className = 'row1 hide-row-cell';

            const button = document.createElement('span');
            button.className = 'hide-row-btn';
            button.textContent = '❌';
            button.title = 'Скрыть строку';

            cell.appendChild(button);
            row.insertBefore(cell, row.firstChild);
        });
    }

    document.addEventListener('click', event => {
        const button = event.target.closest('.hide-row-btn');
        if (!button) return;

        const row = button.closest('tr');
        if (row) row.style.display = 'none';
    });

    addHideButtons();

    new MutationObserver(addHideButtons).observe(tbody, {
        childList: true
    });
})();
