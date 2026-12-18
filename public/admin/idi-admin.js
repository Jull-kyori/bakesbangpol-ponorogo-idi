(function () {
  const $ = (selector) => document.querySelector(selector);
  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g,
    (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  const form = $('#idiForm');
  const editForm = $('#editForm');
  let data = { indikator: [] };
  let editingId = null;
  let toastTimer;

  function toast(message, success) {
    const element = $('#toast');
    element.textContent = message;
    element.className = 'fixed right-4 top-4 z-50 max-w-sm rounded-lg px-4 py-3 text-sm font-semibold shadow-lg ' +
      (success ? 'bg-green-100 text-green-900' : 'bg-red-100 text-red-900');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => element.classList.add('hidden'), 4500);
  }

  async function api(url, options) {
    const response = await fetch(url, options);
    if (response.status === 401) {
      location.href = '/admin/login.html?next=%2Fadmin%2F';
      throw new Error('Sesi admin berakhir. Silakan masuk kembali.');
    }
    let result;
    try { result = await response.json(); }
    catch { throw new Error('Respons server tidak valid.'); }
    if (!response.ok) throw new Error(result.error || 'Terjadi kesalahan.');
    return result;
  }

  function kategori(skor) {
    if (skor >= 80) return { text: 'Baik', color: 'bg-emerald-100 text-emerald-800' };
    if (skor < 60) return { text: 'Kurang', color: 'bg-red-100 text-red-800' };
    return { text: 'Sedang', color: 'idi-status-medium' };
  }

  async function loadData() {
    const result = await api('/api/idi');
    data = result;
    $('#stat-tahun').textContent = result.tahun
      ? result.tahun + (result.periodeData ? ' (data utama ' + result.periodeData + ')' : '')
      : '-';
    $('#stat-skor').textContent = typeof result.skorTotal === 'number' ? result.skorTotal.toFixed(2) + '%' : '-';
    $('#stat-jumlah').textContent = result.indikator.length;
    renderTable();
  }

  async function loadInstanceSessions() {
    const result = await api('/api/admin/instansi');
    const configured = result.filter((item) => item.dikonfigurasi);
    const allOpen = configured.length > 0 && configured.every((item) => item.terbuka);
    $('#toggleSemuaSesi').checked = allOpen;
    $('#statusSemuaSesi').textContent = allOpen ? 'Status semua sesi: TERBUKA' : 'Status semua sesi: TERKUNCI / sebagian terkunci';
    $('#instansiMonitoring').innerHTML = result.map((item) => {
      const activity = item.lastActivityAt ? new Date(item.lastActivityAt).toLocaleString('id-ID') : 'Belum ada aktivitas';
      return `<tr><td class="px-4 py-3 font-semibold">${esc(item.nama)}</td><td class="px-4 py-3"><span class="rounded-full px-2.5 py-1 text-xs font-bold ${item.terbuka ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}">${item.terbuka ? 'ON / Terbuka' : 'OFF / Terkunci'}</span></td><td class="px-4 py-3 text-xs text-slate-500">${esc(activity)}</td><td class="px-4 py-3 text-right"><button type="button" data-instance-login="${esc(item.kode)}" ${item.dikonfigurasi ? '' : 'disabled'} class="rounded-lg border border-primary px-3 py-1.5 text-xs font-bold text-primary-dark hover:bg-primary disabled:cursor-not-allowed disabled:opacity-50">Buka login</button></td></tr>`;
    }).join('');
  }

  function renderTable() {
    const aspect = $('#filterAspek').value;
    const query = $('#searchInput').value.trim().toLowerCase();
    const rows = data.indikator.filter((item) =>
      (aspect === 'all' || item.aspek === aspect) &&
      (item.indikator + ' ' + (item.catatan || '')).toLowerCase().includes(query)
    ).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));

    $('#tabelKosong').classList.toggle('hidden', rows.length > 0);
    const tableBody = $('#indicatorTableBody');
    tableBody.innerHTML = rows.map((item) => {
      const scoreCategory = kategori(item.skor);
      const verifyBadge = item.dokumen
        ? '<span class="inline-block shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">Terverifikasi</span>'
        : '<span class="inline-block shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold idi-status-medium">Belum terverifikasi</span>';
      const documentLink = item.dokumen
        ? `<a href="${esc(item.dokumen)}" target="_blank" rel="noopener noreferrer" class="font-semibold text-primary-dark underline">${esc(item.dokumenNama || 'Lihat dokumen')}</a>`
        : '<span class="text-xs text-slate-400">Belum ada data pendukung</span>';
      const documentCell = `<div class="flex flex-wrap items-center justify-between gap-2">${documentLink}${verifyBadge}</div>`;
      return `<tr class="align-top hover:bg-amber-50/60">
        <td class="px-4 py-4 font-medium">${esc(item.aspek)}</td>
        <td class="px-4 py-4"><p class="font-semibold">${esc(item.indikator)}</p><p class="mt-1 whitespace-pre-wrap text-xs text-slate-500">${esc(item.catatan || 'Tidak ada catatan.')}</p></td>
        <td class="px-4 py-4 text-center"><span class="font-bold">${Number(item.skor).toFixed(2)}</span><span class="mt-1 block rounded-full px-2 py-0.5 text-xs font-semibold ${scoreCategory.color}">${scoreCategory.text}</span></td>
        <td class="break-words px-4 py-4">${documentCell}</td>
        <td class="whitespace-nowrap px-4 py-4 text-center">
          <button type="button" data-edit="${esc(item.id)}" class="rounded-lg px-3 py-2 font-semibold text-primary-dark hover:bg-amber-100" aria-label="Edit ${esc(item.indikator)}">Edit</button>
          <button type="button" data-delete="${esc(item.id)}" class="rounded-lg px-3 py-2 font-semibold text-red-700 hover:bg-red-50" aria-label="Hapus ${esc(item.indikator)}">Hapus</button>
        </td>
      </tr>`;
    }).join('');
  }

  function resetForm() {
    editingId = null;
    editForm.reset();
    editForm.classList.add('hidden');
  }

  function beginEdit(id) {
    const item = data.indikator.find((row) => row.id === id);
    if (!item) return;
    editingId = item.id;
    editForm.reset();
    $('#editAspek').value = item.aspek;
    $('#editIndikator').value = item.indikator;
    $('#editSkor').value = item.skor;
    $('#editCatatan').value = item.catatan || '';
    $('#editHapusDokumen').checked = false;
    editForm.classList.remove('hidden');
    editForm.scrollIntoView({ behavior: window.FX && window.FX.reduce ? 'auto' : 'smooth', block: 'start' });
    $('#editAspek').focus({ preventScroll: true });
  }

  $('#indicatorTableBody').addEventListener('click', async (event) => {
    const edit = event.target.closest('[data-edit]');
    const remove = event.target.closest('[data-delete]');
    if (edit) return beginEdit(edit.dataset.edit);
    if (!remove) return;
    const item = data.indikator.find((row) => row.id === remove.dataset.delete);
    if (!item || !confirm(`Hapus indikator "${item.indikator}"? Tindakan ini tidak bisa dibatalkan.`)) return;
    try {
      await api('/api/idi/indikator/' + encodeURIComponent(item.id), { method: 'DELETE' });
      if (editingId === item.id) resetForm();
      await loadData();
      toast('Indikator berhasil dihapus.', true);
    } catch (error) {
      toast(error.message, false);
    }
  });

  async function submitForm(event, targetForm, endpoint, method, successMessage) {
    event.preventDefault();
    const button = targetForm.querySelector('button[type="submit"]') || targetForm.querySelector('button:not([type])');
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    try {
      const result = await api(endpoint, { method, body: new FormData(targetForm) });
      if (method === 'PUT') resetForm(); else targetForm.reset();
      await loadData();
      toast(`${successMessage} "${result.indikator}" berhasil.`, true);
    } catch (error) {
      toast(error.message, false);
    } finally {
      button.disabled = false;
      button.removeAttribute('aria-busy');
      button.textContent = method === 'PUT' ? 'Simpan perubahan' : 'Simpan indikator';
    }
  }

  form.addEventListener('submit', (event) => submitForm(event, form, '/api/idi/indikator', 'POST', 'Indikator baru'));
  editForm.addEventListener('submit', (event) => submitForm(event, editForm, '/api/idi/indikator/' + encodeURIComponent(editingId), 'PUT', 'Perubahan indikator'));

  $('#btnBatal').addEventListener('click', resetForm);
  $('#toggleSemuaSesi').addEventListener('change', async (event) => {
    const terbuka = event.target.checked;
    if (!confirm(terbuka ? 'Buka semua sesi instansi sekarang?' : 'Kunci semua sesi instansi sekarang? Instansi yang sedang mengisi akan langsung terputus.')) { event.target.checked = !terbuka; return; }
    event.target.disabled = true;
    try { await api('/api/admin/instansi/sesi/semua', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ terbuka }) }); await loadInstanceSessions(); toast(terbuka ? 'Semua sesi instansi dibuka.' : 'Semua sesi instansi dikunci.', true); }
    catch (error) { event.target.checked = !terbuka; toast(error.message, false); }
    finally { event.target.disabled = false; }
  });
  $('#instansiMonitoring').addEventListener('click', (event) => {
    const button = event.target.closest('[data-instance-login]');
    if (button) window.open('/instansi/login.html?kode=' + encodeURIComponent(button.dataset.instanceLogin), '_blank', 'noopener');
  });
  let searchTimer;
  $('#filterAspek').addEventListener('change', renderTable);
  $('#searchInput').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(renderTable, 120);
  });

  const navSearchBtn = $('#navSearchBtn');
  if (navSearchBtn) {
    navSearchBtn.addEventListener('click', () => {
      const target = $('#dataIndikator');
      const input = $('#searchInput');
      const reduce = window.FX && window.FX.reduce;
      if (target) target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      if (input) setTimeout(() => input.focus({ preventScroll: true }), reduce ? 0 : 250);
    });
  }

  const navMenuBtn = $('#navMenuBtn');
  const navMobileMenu = $('#navMobileMenu');
  if (navMenuBtn && navMobileMenu) {
    navMenuBtn.addEventListener('click', () => {
      const nextHidden = !navMobileMenu.hidden;
      navMobileMenu.hidden = nextHidden;
      navMenuBtn.setAttribute('aria-expanded', String(!nextHidden));
    });
  }

  const navLinks = Array.from(document.querySelectorAll('.idi-nav-link[data-nav-target]'));
  function setActiveNav(targetId) {
    navLinks.forEach((link) => {
      link.classList.toggle('is-active', link.dataset.navTarget === targetId);
    });
  }
  navLinks.forEach((link) => {
    link.addEventListener('click', () => {
      setActiveNav(link.dataset.navTarget);
      if (navMobileMenu && !navMobileMenu.hidden) {
        navMobileMenu.hidden = true;
        if (navMenuBtn) navMenuBtn.setAttribute('aria-expanded', 'false');
      }
    });
  });

  const trackedIds = ['ringkasan', 'kelolaForm', 'dataIndikator'];
  if ('IntersectionObserver' in window) {
    const navObserver = new IntersectionObserver((entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible.length) setActiveNav(visible[0].target.id);
    }, { rootMargin: '-25% 0px -55% 0px', threshold: 0.05 });

    trackedIds.forEach((id) => {
      const section = document.getElementById(id);
      if (section) navObserver.observe(section);
    });
  }

  $('#logout').addEventListener('click', async () => {
    try {
      await api('/api/logout', { method: 'POST' });
      location.href = '/admin/login.html';
    } catch (error) {
      toast(error.message, false);
    }
  });

  (async function init() {
    try {
      await api('/api/admin/me');
      await Promise.all([loadData(), loadInstanceSessions()]);
    } catch (error) {
      if (!location.pathname.endsWith('/login.html')) toast(error.message, false);
    }
  })();
})();
