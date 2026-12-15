/* Halaman publik E-IDI: hanya membaca data yang telah dipublikasikan. */
(function () {
  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g,
    (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  const $ = (selector) => document.querySelector(selector);
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let data = { aspek: [], tren: [], indikator: [] };

  // Bilah progres scroll (rAF-throttled + GPU transform scaleX tanpa layout reflow)
  let maxScroll = 0;
  function updateMaxScroll() {
    maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  }
  if (!document.getElementById('scrollProgressBar')) {
    const pBar = document.createElement('div');
    pBar.id = 'scrollProgressBar';
    document.body.prepend(pBar);
    let scrollTicking = false;
    function syncProgressBar() {
      scrollTicking = false;
      const sTop = window.scrollY || document.documentElement.scrollTop;
      const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, sTop / maxScroll)) : 0;
      pBar.style.transform = `scaleX(${ratio})`;
    }
    updateMaxScroll();
    window.addEventListener('resize', () => {
      updateMaxScroll();
      syncProgressBar();
    }, { passive: true });
    window.addEventListener('scroll', () => {
      if (scrollTicking) return;
      scrollTicking = true;
      requestAnimationFrame(syncProgressBar);
    }, { passive: true });
  }

  // Animasi angka dinamis (counter-up ringan)
  function animateCounter(element, target, duration = 650, decimals = 2, suffix = '%') {
    if (!element || isNaN(target)) return;
    if (reduceMotion) {
      element.textContent = Number(target).toFixed(decimals) + suffix;
      return;
    }
    const startTime = performance.now();
    const startValue = 0;
    function step(now) {
      const progress = Math.min((now - startTime) / duration, 1);
      const ease = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
      const val = startValue + (target - startValue) * ease;
      element.textContent = val.toFixed(decimals) + suffix;
      if (progress < 1) {
        requestAnimationFrame(step);
      } else {
        element.textContent = Number(target).toFixed(decimals) + suffix;
      }
    }
    requestAnimationFrame(step);
  }

  function kategori(skor) {
    if (skor >= 80) return { nama: 'Baik', badge: 'bg-emerald-100 text-emerald-800 border-emerald-300', teks: 'text-emerald-600', bar: 'idi-status-good-bar', pill: 'bg-emerald-50 text-emerald-600' };
    if (skor < 60) return { nama: 'Kurang', badge: 'bg-red-100 text-red-800 border-red-300', teks: 'text-red-600', bar: 'bg-red-500', pill: 'bg-red-50 text-red-600' };
    return { nama: 'Sedang', badge: 'idi-status-medium', teks: 'idi-status-medium-text', bar: 'idi-status-medium-bar', pill: 'idi-status-medium' };
  }

  function renderSummary() {
    $('#tahunAnggaran').textContent = data.tahun
      ? 'Tahun kajian ' + data.tahun + (data.periodeData ? ' · Data utama ' + data.periodeData : '')
      : '';

    if (typeof data.skorTotal === 'number') {
      const scoreCategory = kategori(data.skorTotal);
      animateCounter($('#skorTotal'), data.skorTotal, 700);
      const categoryLabel = $('#kategoriTotal');
      categoryLabel.textContent = 'Kategori: ' + scoreCategory.nama;
      categoryLabel.className = 'mt-1 inline-block rounded px-2 py-0.5 text-[10px] font-bold ' + scoreCategory.pill;
    }

    $('#kartuAspek').innerHTML = data.aspek.map((aspect) => {
      const scoreCategory = kategori(aspect.skor);
      const targetPercent = Math.min(100, Math.max(0, aspect.skor));
      return `<article class="flex flex-col justify-between rounded-2xl border border-amber-200/80 bg-white p-6 shadow-sm transition-shadow hover:shadow-md">
        <div>
          <div class="mb-3 flex items-start justify-between">
            <span class="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700">${esc(aspect.romawi)}</span>
            <div class="rounded-xl bg-amber-50 p-2 text-amber-600"><i class="fa-solid ${esc(aspect.ikon)} text-lg" aria-hidden="true"></i></div>
          </div>
          <h2 class="text-base font-bold">${esc(aspect.judul)}</h2>
          <p class="mt-1 text-xs text-amber-900/70">${esc(aspect.deskripsi)}</p>
        </div>
        <div class="mt-5 flex items-end justify-between border-t border-amber-100 pt-4">
          <div><span class="aspect-score-val text-2xl font-black" data-target="${aspect.skor}">${reduceMotion ? Number(aspect.skor).toFixed(2) + '%' : '0.00%'}</span><span class="ml-2 text-xs font-bold ${scoreCategory.teks}">${scoreCategory.nama}</span></div>
          <div class="h-2 w-24 rounded-full bg-amber-100 overflow-hidden"><div class="idi-bar-fill h-2 rounded-full ${scoreCategory.bar}" style="width:${reduceMotion ? targetPercent + '%' : '0%'}" data-target-width="${targetPercent}%"></div></div>
        </div>
      </article>`;
    }).join('');

    // Jalankan animasi counter & progress bar aspek
    if (!reduceMotion) {
      document.querySelectorAll('.aspect-score-val').forEach((el) => {
        const target = parseFloat(el.dataset.target);
        if (!isNaN(target)) animateCounter(el, target, 650);
      });
      requestAnimationFrame(() => {
        document.querySelectorAll('.idi-bar-fill').forEach((bar) => {
          bar.style.width = bar.dataset.targetWidth;
        });
      });
    }

    if (data.tren.length) {
      $('#trenJudul').textContent = `Tren Perkembangan IDI (${data.tren[0].tahun} - ${data.tren[data.tren.length - 1].tahun})`;
    }
    const trendBadge = $('#trenBadge');
    if (data.sumberTren) trendBadge.innerHTML = '<i class="fa-solid fa-circle-check mr-1"></i> ' + esc(data.sumberTren);
    else trendBadge.remove();
  }

  function renderCharts() {
    if (typeof Chart === 'undefined') return;
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    Chart.defaults.color = '#123047';
    const serif = { family: 'Bitter, Georgia, serif' };
    const chartAnim = reduceMotion ? { duration: 0 } : { duration: 600, easing: 'easeOutQuart' };

    new Chart($('#radarChart'), {
      type: 'radar',
      data: {
        labels: data.aspek.map((aspect) => aspect.singkat || aspect.judul),
        datasets: [{
          data: data.aspek.map((aspect) => aspect.skor),
          backgroundColor: 'rgba(37, 99, 235, 0.2)', borderColor: '#1d4ed8', borderWidth: 2.5,
          pointBackgroundColor: '#1d4ed8', pointBorderColor: '#fff', pointRadius: 5, pointHoverRadius: 7
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        animation: chartAnim,
        scales: { r: { min: 50, max: 100, ticks: { stepSize: 10, display: false }, grid: { color: '#bfdbfe' }, angleLines: { color: '#bfdbfe' }, pointLabels: { font: { ...serif, size: 11, weight: '700' } } } },
        plugins: { legend: { display: false }, tooltip: { backgroundColor: '#123047', padding: 10, cornerRadius: 8, displayColors: false, callbacks: { label: (context) => ' Skor Capaian: ' + context.parsed.r + '%' } } }
      }
    });

    new Chart($('#lineChart'), {
      type: 'line',
      data: {
        labels: data.tren.map((item) => String(item.tahun)),
        datasets: [{
          data: data.tren.map((item) => item.nilai),
          borderColor: '#059669', backgroundColor: 'rgba(5, 150, 105, 0.15)', borderWidth: 3, fill: true,
          pointBackgroundColor: '#059669', pointBorderColor: '#fff', pointBorderWidth: 2, pointRadius: 5, pointHoverRadius: 7, tension: 0.2
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        animation: chartAnim,
        scales: { y: { min: 60, max: 100, ticks: { stepSize: 10, font: { size: 10 } }, grid: { color: '#dbeafe' }, border: { display: false } }, x: { grid: { display: false }, ticks: { font: { size: 11, weight: '600' } } } },
        plugins: { legend: { display: false }, tooltip: { backgroundColor: '#123047', padding: 10, cornerRadius: 8, displayColors: false, callbacks: { label: (context) => ' IDI: ' + context.parsed.y + '%' } } }
      }
    });
  }

  function renderTable() {
    const aspect = $('#filterAspek').value;
    const query = $('#searchInput').value.trim().toLowerCase();
    const rows = data.indikator
      .filter((item) => (aspect === 'all' || item.aspek === aspect) && (item.indikator + ' ' + item.catatan).toLowerCase().includes(query))
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));

    $('#tabelKosong').classList.toggle('hidden', rows.length > 0);
    $('#indicatorTableBody').innerHTML = rows.map((item) => {
      const scoreCategory = kategori(item.skor);
      const verifyBadge = item.dokumen
        ? '<span class="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-300 bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800"><i class="fa-solid fa-circle-check" aria-hidden="true"></i>Terverifikasi</span>'
        : '<span class="inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold idi-status-medium"><i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i>Belum terverifikasi</span>';
      const documentLink = item.dokumen
        ? `<a href="${esc(item.dokumen)}" target="_blank" rel="noopener noreferrer" class="flex items-center gap-1.5 text-xs font-semibold text-amber-800 hover:text-amber-950"><i class="fa-regular ${/\.pdf$/i.test(item.dokumen) ? 'fa-file-pdf text-red-600' : 'fa-file-image text-amber-700'} text-sm" aria-hidden="true"></i>${esc(item.dokumenNama || 'Lihat dokumen')}</a>`
        : '<span class="text-xs text-amber-900/50">Belum ada data pendukung</span>';
      const documentCell = `<div class="flex flex-wrap items-center justify-between gap-2">${documentLink}${verifyBadge}</div>`;
      return `<tr class="transition-colors hover:bg-amber-50/50">
        <td class="px-6 py-4 align-top font-semibold">${esc(item.aspek)}</td>
        <td class="px-6 py-4 align-top"><span class="font-bold">${esc(item.indikator)}</span><p class="mt-1 text-[11px] text-amber-900/70">${esc(item.catatan || 'Tidak ada catatan tambahan.')}</p></td>
        <td class="px-6 py-4 text-center align-top"><span class="text-base font-black">${Number(item.skor).toFixed(2)}</span></td>
        <td class="px-6 py-4 text-center align-top"><span class="inline-block rounded-full border px-2.5 py-1 text-[10px] font-bold ${scoreCategory.badge}">${scoreCategory.nama}</span></td>
        <td class="px-6 py-4 align-top">${documentCell}</td>
      </tr>`;
    }).join('');
  }

  let searchTimer;
  $('#filterAspek').addEventListener('change', () => {
    renderTable();
    updateMaxScroll();
  });
  $('#searchInput').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      renderTable();
      updateMaxScroll();
    }, 120);
  });
  $('#btnPrint').addEventListener('click', () => window.print());

  const navPrintBtn = $('#navPrintBtn');
  if (navPrintBtn) navPrintBtn.addEventListener('click', () => window.print());

  const navSearchBtn = $('#navSearchBtn');
  if (navSearchBtn) {
    navSearchBtn.addEventListener('click', () => {
      const target = $('#indikator');
      const input = $('#searchInput');
      if (target) target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
      if (input) setTimeout(() => input.focus({ preventScroll: true }), reduceMotion ? 0 : 250);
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

  const trackedIds = ['beranda', 'kartuAspek', 'grafik', 'indikator'];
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

  (async function init() {
    try {
      const prefetched = window.__idiDataPromise ? await window.__idiDataPromise : null;
      if (prefetched) {
        data = prefetched;
      } else {
        const response = await fetch('/api/idi');
        if (!response.ok) throw new Error('Data IDI belum bisa dimuat.');
        data = await response.json();
      }
      renderSummary();
      renderCharts();
      renderTable();
      updateMaxScroll();
    } catch (error) {
      $('#tabelKosong').textContent = error.message || 'Data IDI belum bisa dimuat. Muat ulang halaman ini beberapa saat lagi.';
      $('#tabelKosong').classList.remove('hidden');
    }
  })();
})();
