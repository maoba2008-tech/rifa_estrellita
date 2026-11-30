(() => {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const pad = (n) => String(n).padStart(2, '0');
  const money = (n) =>
    new Intl.NumberFormat('es-CR', { style: 'currency', currency: 'CRC', maximumFractionDigits: 0 }).format(n);

  const els = {
    boot: $('#boot'), login: $('#login'), panel: $('#panel'), logout: $('#logout'),
    loginForm: $('#loginForm'), user: $('#user'), password: $('#password'), loginError: $('#loginError'), loginBtn: $('#loginBtn'),
    stats: $('#stats'), grid: $('#grid'), rows: $('#rows'), emptyList: $('#emptyList'), search: $('#search'),
    tabGridBtn: $('#tabGridBtn'), tabListBtn: $('#tabListBtn'), tabGrid: $('#tabGrid'), tabList: $('#tabList'),
    edit: $('#edit'), editForm: $('#editForm'), editTitle: $('#editTitle'), soldFields: $('#soldFields'),
    paid: $('#paid'), buyerName: $('#buyerName'), phone: $('#phone'), releaseWarning: $('#releaseWarning'),
    editError: $('#editError'), saveBtn: $('#saveBtn'), cancelBtn: $('#cancelBtn'), toast: $('#toast'),
  };

  let items = [];
  let price = 0;
  let editing = null;
  let toastTimer;

  /* ---------- Red ---------- */
  async function api(path, { method = 'GET', body, silent401 = false } = {}) {
    const res = await fetch(path, {
      method,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
      cache: 'no-store',
    });
    let data = null;
    try { data = await res.json(); } catch { /* sin cuerpo */ }
    if (res.status === 401 && !silent401) {
      showLogin();
      throw Object.assign(new Error('Sesión vencida'), { status: 401 });
    }
    if (!res.ok) throw Object.assign(new Error((data && data.error) || 'Error inesperado'), { status: res.status });
    return data;
  }

  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove('is-on'), 2400);
  }

  /* ---------- Vistas ---------- */
  function showLogin(message) {
    els.boot.hidden = true;
    els.panel.hidden = true;
    els.logout.hidden = true;
    els.login.hidden = false;
    if (els.edit.open) els.edit.close();
    els.loginError.textContent = message || '';
    els.password.value = '';
    (els.user.value ? els.password : els.user).focus();
  }

  async function showPanel() {
    const [cfg, data] = await Promise.all([
      fetch('/api/config').then((r) => r.json()).catch(() => ({})),
      api('/api/admin/numbers'),
    ]);
    price = Number(cfg.price) || 0;
    items = data.numbers;
    els.boot.hidden = true;
    els.login.hidden = true;
    els.panel.hidden = false;
    els.logout.hidden = false;
    render();
  }

  /* ---------- Pintado ---------- */
  function stateOf(it) {
    return !it.sold ? 'free' : it.paid ? 'paid' : 'owed';
  }

  function render() {
    renderStats();
    renderGrid();
    renderRows();
  }

  function renderStats() {
    const soldN = items.filter((i) => i.sold).length;
    const paidN = items.filter((i) => i.sold && i.paid).length;
    const cells = [
      ['Disponibles', items.length - soldN],
      ['Vendidos', soldN],
      ['Pagados', paidN],
      ['Por cobrar', soldN - paidN],
    ];
    els.stats.replaceChildren(
      ...cells.map(([label, value]) => {
        const box = document.createElement('div');
        box.className = 'stat';
        const dt = document.createElement('dt');
        dt.textContent = label;
        const dd = document.createElement('dd');
        dd.textContent = value;
        box.append(dt, dd);
        return box;
      })
    );
    if (price > 0) {
      const p = document.createElement('p');
      p.className = 'stats__money';
      p.textContent = 'Recaudado: ' + money(paidN * price) + ' · Por cobrar: ' + money((soldN - paidN) * price);
      els.stats.append(p);
    }
  }

  const LABEL = { free: 'disponible', owed: 'vendido, sin pagar', paid: 'vendido y pagado' };

  function renderGrid() {
    if (!els.grid.children.length) {
      const frag = document.createDocumentFragment();
      items.forEach((it) => {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cell';
        btn.dataset.n = it.number;
        btn.append(pad(it.number));
        const mark = document.createElement('span');
        mark.className = 'cell__mark';
        mark.setAttribute('aria-hidden', 'true');
        btn.append(mark);
        li.append(btn);
        frag.append(li);
      });
      els.grid.append(frag);
    }
    els.grid.querySelectorAll('.cell').forEach((btn) => {
      const it = items[Number(btn.dataset.n)];
      const st = stateOf(it);
      btn.classList.toggle('cell--owed', st === 'owed');
      btn.classList.toggle('cell--paid', st === 'paid');
      btn.querySelector('.cell__mark').textContent = st === 'paid' ? '✓' : st === 'owed' ? '!' : '';
      const who = it.sold && it.buyerName ? ', ' + it.buyerName : '';
      btn.setAttribute('aria-label', 'Número ' + pad(it.number) + ', ' + LABEL[st] + who);
    });
  }

  function renderRows() {
    const q = els.search.value.trim().toLowerCase();
    const sold = items.filter((i) => i.sold);
    const shown = sold.filter(
      (i) => !q || pad(i.number).includes(q) || i.buyerName.toLowerCase().includes(q) || i.phone.toLowerCase().includes(q)
    );
    els.emptyList.hidden = sold.length > 0;
    els.emptyList.textContent = sold.length
      ? ''
      : 'Todavía no hay números vendidos. Toca un número en la cuadrícula para registrar una venta.';
    els.rows.replaceChildren(
      ...shown.map((it) => {
        const tr = document.createElement('tr');
        const cell = (content, first) => {
          const td = document.createElement('td');
          const b = document.createElement('button');
          b.type = 'button';
          b.dataset.n = it.number;
          if (typeof content === 'string') b.textContent = content;
          else b.append(content);
          td.append(b);
          return td;
        };
        const pill = document.createElement('span');
        pill.className = 'pill ' + (it.paid ? 'pill--paid' : 'pill--owed');
        pill.textContent = it.paid ? 'Pagó' : 'Debe';
        tr.append(cell(pad(it.number)), cell(it.buyerName || 'Sin nombre'), cell(it.phone || '—'), cell(pill));
        return tr;
      })
    );
    if (sold.length && !shown.length) {
      els.emptyList.hidden = false;
      els.emptyList.textContent = 'Ningún número coincide con la búsqueda.';
    }
  }

  /* ---------- Pestañas ---------- */
  function selectTab(which) {
    const grid = which === 'grid';
    els.tabGridBtn.setAttribute('aria-selected', grid);
    els.tabListBtn.setAttribute('aria-selected', !grid);
    els.tabGridBtn.tabIndex = grid ? 0 : -1;
    els.tabListBtn.tabIndex = grid ? -1 : 0;
    els.tabGrid.hidden = !grid;
    els.tabList.hidden = grid;
  }
  els.tabGridBtn.addEventListener('click', () => selectTab('grid'));
  els.tabListBtn.addEventListener('click', () => selectTab('list'));
  [els.tabGridBtn, els.tabListBtn].forEach((tab) =>
    tab.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const next = tab === els.tabGridBtn ? els.tabListBtn : els.tabGridBtn;
        next.click();
        next.focus();
      }
    })
  );
  els.search.addEventListener('input', renderRows);

  /* ---------- Edición de un número ---------- */
  function soldChoice() {
    return els.editForm.elements.sold.value === 'yes';
  }

  function syncEditForm() {
    const isSold = soldChoice();
    els.soldFields.hidden = !isSold;
    const it = items[editing];
    const hasData = it.sold || it.paid || it.buyerName || it.phone;
    els.releaseWarning.hidden = isSold || !hasData;
  }

  function openEdit(n) {
    editing = n;
    const it = items[n];
    els.editTitle.textContent = 'Número ' + pad(n);
    els.editForm.elements.sold.value = it.sold ? 'yes' : 'no';
    els.paid.checked = !!it.paid;
    els.buyerName.value = it.buyerName || '';
    els.phone.value = it.phone || '';
    els.editError.textContent = '';
    els.saveBtn.disabled = false;
    els.saveBtn.textContent = 'Guardar cambios';
    syncEditForm();
    els.edit.showModal();
  }

  els.grid.addEventListener('click', (e) => {
    const btn = e.target.closest('.cell');
    if (btn) openEdit(Number(btn.dataset.n));
  });
  els.rows.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-n]');
    if (btn) openEdit(Number(btn.dataset.n));
  });
  els.editForm.addEventListener('change', syncEditForm);
  els.cancelBtn.addEventListener('click', () => els.edit.close());
  els.edit.addEventListener('click', (e) => { if (e.target === els.edit) els.edit.close(); });

  els.editForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const isSold = soldChoice();
    els.saveBtn.disabled = true;
    els.saveBtn.textContent = 'Guardando…';
    els.editError.textContent = '';
    try {
      const res = await api('/api/admin/numbers/' + editing, {
        method: 'PUT',
        body: {
          sold: isSold,
          paid: isSold && els.paid.checked,
          buyerName: els.buyerName.value,
          phone: els.phone.value,
        },
      });
      items[editing] = res.number;
      render();
      els.edit.close();
      toast('Número ' + pad(editing) + ' guardado');
    } catch (err) {
      if (err.status === 401) return;
      els.editError.textContent = err.message || 'No se pudo guardar. Inténtalo de nuevo.';
      els.saveBtn.disabled = false;
      els.saveBtn.textContent = 'Guardar cambios';
    }
  });

  /* ---------- Acceso ---------- */
  els.loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.loginError.textContent = '';
    if (!els.user.value.trim() || !els.password.value) {
      els.loginError.textContent = 'Escribe tu usuario y tu contraseña.';
      return;
    }
    els.loginBtn.disabled = true;
    els.loginBtn.textContent = 'Entrando…';
    try {
      await api('/api/admin/login', {
        method: 'POST', silent401: true,
        body: { user: els.user.value.trim(), password: els.password.value },
      });
      els.password.value = '';
      await showPanel();
    } catch (err) {
      els.loginError.textContent = err.message || 'No se pudo entrar.';
    } finally {
      els.loginBtn.disabled = false;
      els.loginBtn.textContent = 'Entrar';
    }
  });

  els.logout.addEventListener('click', async () => {
    try { await api('/api/admin/logout', { method: 'POST', silent401: true }); } catch { /* da igual */ }
    items = [];
    els.grid.replaceChildren();
    showLogin();
  });

  /* ---------- Arranque ---------- */
  (async () => {
    try {
      const s = await api('/api/admin/session', { silent401: true });
      if (s.authenticated) await showPanel();
      else showLogin();
    } catch (err) {
      if (err.status !== 401) {
        els.boot.textContent = 'No se pudo conectar con el servidor. Recarga la página.';
      }
    }
  })();
})();
