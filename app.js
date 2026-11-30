(() => {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const pad = (n) => String(n).padStart(2, '0');
  const fmtPhone = (d) => (d.length === 8 ? d.slice(0, 4) + ' ' + d.slice(4) : d);
  const money = (n) =>
    new Intl.NumberFormat('es-CR', { style: 'currency', currency: 'CRC', maximumFractionDigits: 0 }).format(n);

  const grid = $('#grid');
  const status = $('#status');
  const sheet = $('#sheet');
  const sheetBody = $('#sheetBody');

  let cfg = {
    prize: '50 mil colones', drawDate: '2026-12-13', price: 0,
    sinpeNumber: '64155533', sinpeName: 'Diana Maria Quesada Sandi',
    cause: 'Para tratamiento de Estrellita!', rule: '',
  };
  let sold = new Array(100).fill(false);
  let loaded = false;
  let selected = null;

  async function getJSON(url) {
    const res = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  /* ---------- Textos que dependen de la configuración ---------- */
  function drawParts() {
    const [y, m, d] = cfg.drawDate.split('-').map(Number);
    return { y, m, d, short: pad(d) + '/' + pad(m) };
  }

  function daysLeft() {
    const { y, m, d } = drawParts();
    const now = new Date();
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((Date.UTC(y, m - 1, d) - today) / 864e5);
  }

  function applyConfig() {
    const { short } = drawParts();
    const left = daysLeft();
    $('#drawShort').textContent = short;
    $('#countdown').textContent =
      left > 1 ? 'Faltan ' + left + ' días' : left === 1 ? 'Es mañana' : left === 0 ? 'Es hoy' : 'Sorteo realizado';
    $('#sinpeNumber').textContent = $('#sinpeNumber2').textContent = fmtPhone(cfg.sinpeNumber);
    $('#sinpeName').textContent = $('#sinpeName2').textContent = cfg.sinpeName;
    $('#cause').textContent = cfg.cause;
    $('#prizeLine').textContent = cfg.prize + '! ' + short;
    if (cfg.rule) $('#rule').textContent = cfg.rule;
    $('#priceNote').textContent = cfg.price > 0 ? ' Cada número cuesta ' + money(cfg.price) + '.' : '';
  }

  /* ---------- Cuadrícula ---------- */
  function buildGrid() {
    const frag = document.createDocumentFragment();
    for (let n = 0; n < 100; n++) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cell';
      btn.dataset.n = n;
      btn.textContent = pad(n);
      li.appendChild(btn);
      frag.appendChild(li);
    }
    grid.appendChild(frag);
  }

  function paintGrid() {
    grid.classList.toggle('is-loading', !loaded);
    grid.querySelectorAll('.cell').forEach((btn) => {
      const n = Number(btn.dataset.n);
      const isSold = sold[n];
      btn.classList.toggle('cell--sold', isSold);
      btn.setAttribute('aria-label', 'Número ' + pad(n) + ', ' + (isSold ? 'vendido' : 'disponible'));
    });
    const free = sold.filter((s) => !s).length;
    status.textContent = free === 0 ? 'Se vendieron todos los números.'
      : free === 1 ? 'Queda 1 número disponible de 100.'
      : 'Quedan ' + free + ' números disponibles de 100.';
  }

  async function refresh() {
    try {
      const data = await getJSON('/api/numbers');
      const next = new Array(100).fill(false);
      data.numbers.forEach((x) => { next[x.number] = !!x.sold; });
      const changed = next.some((v, i) => v !== sold[i]);
      sold = next;
      loaded = true;
      paintGrid();
      if (changed && sheet.open && selected !== null) renderSheet(selected);
    } catch {
      if (!loaded) {
        status.textContent = 'No se pudieron cargar los números. ';
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.textContent = 'Reintentar';
        retry.addEventListener('click', () => { status.textContent = 'Cargando números…'; refresh(); });
        status.appendChild(retry);
      }
    }
  }

  /* ---------- Hoja de un número ---------- */
  function el(tag, props, ...kids) {
    const node = document.createElement(tag);
    Object.assign(node, props || {});
    kids.forEach((k) => node.append(k));
    return node;
  }

  function renderSheet(n) {
    sheetBody.replaceChildren();
    const title = el('h2', { className: 'sheet__title', id: 'sheetTitle', textContent: 'Número ' + pad(n) });
    sheetBody.append(title);

    if (sold[n]) {
      sheetBody.append(
        el('p', { className: 'sheet__state', textContent: 'Este número ya se vendió.' }),
        el('p', { textContent: 'Elige otro de la cuadrícula.' })
      );
      const close = el('button', { type: 'button', className: 'btn btn--primary', textContent: 'Elegir otro número' });
      close.addEventListener('click', () => sheet.close());
      sheetBody.append(el('div', { className: 'sheet__actions' }, close));
      return;
    }

    const price = cfg.price > 0 ? ' (' + money(cfg.price) + ')' : '';
    const steps = el('p', {}, 'Haz el SINPE', price, ' al ', el('strong', { textContent: fmtPhone(cfg.sinpeNumber) }), ' a nombre de ' + cfg.sinpeName + '.');
    sheetBody.append(el('p', { className: 'sheet__state', textContent: 'Disponible' }), steps);

    const copy = el('button', { type: 'button', className: 'btn btn--primary', textContent: 'Copiar número SINPE' });
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(cfg.sinpeNumber);
        copy.textContent = '¡Copiado!';
      } catch {
        copy.textContent = 'Cópialo: ' + fmtPhone(cfg.sinpeNumber);
      }
      setTimeout(() => { copy.textContent = 'Copiar número SINPE'; }, 2200);
    });
    const close = el('button', { type: 'button', className: 'btn btn--ghost', textContent: 'Cerrar' });
    close.addEventListener('click', () => sheet.close());
    sheetBody.append(el('div', { className: 'sheet__actions' }, copy, close));
  }

  grid.addEventListener('click', (e) => {
    const btn = e.target.closest('.cell');
    if (!btn) return;
    selected = Number(btn.dataset.n);
    renderSheet(selected);
    sheet.showModal();
  });
  sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });
  sheet.addEventListener('close', () => { selected = null; });

  /* ---------- Arranque ---------- */
  buildGrid();
  applyConfig();
  getJSON('/api/config').then((c) => { cfg = { ...cfg, ...c }; applyConfig(); }).catch(() => {});
  refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
})();
