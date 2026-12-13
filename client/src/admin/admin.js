(function () {
  'use strict';

  if (!App.mount('platform')) return;
  // الصفحة للمدير العام فقط؛ الخادم يرفض أي طلب آخر على أي حال.
  if (!App.user || App.user.role !== 'super_admin') {
    location.replace('/dashboard.html');
    return;
  }

  var statsNode = document.getElementById('stats');
  var bodyNode = document.getElementById('institutionsBody');
  var countNode = document.getElementById('institutionCount');
  var form = document.getElementById('createForm');

  function statCard(label, value, icon, hint) {
    return (
      '<div class="stat ok"><div class="stat-head"><div>' +
      '<span>' + App.escape(label) + '</span>' +
      '<strong>' + App.escape(String(value)) + '</strong>' +
      '<small>' + App.escape(hint || '') + '</small>' +
      '</div><span class="stat-ico">' + App.icon(icon) + '</span></div></div>'
    );
  }

  function renderStats(stats) {
    if (!statsNode) return;
    var i = stats.institutions || {};
    var u = stats.users || {};
    var b = stats.borrowing || {};
    var r = stats.requests || {};
    statsNode.innerHTML = [
      statCard(App.t('المؤسسات'), i.total || 0, 'home'),
      statCard(App.t('مؤسسات نشطة'), i.active || 0, 'shield'),
      statCard(App.t('مؤسسات متوقفة'), i.disabled || 0, 'trash'),
      statCard(App.t('النسخ التجريبية'), i.trial || 0, 'flask'),
      statCard(App.t('الأساتذة'), u.teachers || 0, 'users'),
      statCard(App.t('رؤساء المخابر'), u.lab_managers || 0, 'users'),
      statCard(App.t('طلبات الإعارة'), b.total || 0, 'repeat'),
      statCard(App.t('طلبات الوسائل'), r.total || 0, 'boxes')
    ].join('');
  }

  function statusBadge(row) {
    return row.disabled_at
      ? '<span class="badge danger">' + App.escape(App.t('متوقفة')) + '</span>'
      : '<span class="badge ok">' + App.escape(App.t('نشطة')) + '</span>';
  }

  function actionButton(row) {
    if (row.disabled_at) {
      return '<button class="btn btn-sm" type="button" data-enable="' + App.escape(row.id) + '">' + App.escape(App.t('تفعيل')) + '</button>';
    }
    return '<button class="btn btn-sm btn-danger" type="button" data-disable="' + App.escape(row.id) + '">' + App.escape(App.t('تعطيل')) + '</button>';
  }

  function renderInstitutions(rows) {
    if (countNode) countNode.textContent = String(rows.length);
    if (!bodyNode) return;
    if (!rows.length) {
      bodyNode.innerHTML = '<tr><td colspan="5" class="empty">' + App.escape(App.t('لا توجد مؤسسات')) + '</td></tr>';
      return;
    }
    bodyNode.innerHTML = rows
      .map(function (row) {
        return (
          '<tr data-institution="' + App.escape(row.id) + '">' +
          '<td>' + App.escape(row.name) + '</td>' +
          '<td dir="ltr">' + App.escape(row.slug) + '</td>' +
          '<td>' + App.escape(App.t({ trial: 'تجريبية', basic: 'أساسية', pro: 'احترافية' }[row.plan] || row.plan)) + '</td>' +
          '<td>' + statusBadge(row) + '</td>' +
          '<td>' + actionButton(row) + '</td>' +
          '</tr>'
        );
      })
      .join('');
  }

  function loadAll() {
    return Promise.all([App.api('/admin/stats'), App.api('/admin/institutions')])
      .then(function (results) {
        renderStats(results[0] && results[0].stats);
        renderInstitutions((results[1] && results[1].institutions) || []);
      })
      .catch(function (error) {
        App.toast(error.message, 'error');
      });
  }

  if (bodyNode) {
    bodyNode.addEventListener('click', function (event) {
      var button = event.target.closest('button');
      if (!button) return;
      var disableId = button.getAttribute('data-disable');
      var enableId = button.getAttribute('data-enable');
      var id = disableId || enableId;
      if (!id) return;
      var path = '/admin/institutions/' + encodeURIComponent(id) + (disableId ? '/disable' : '/enable');
      button.disabled = true;
      App.api(path, { method: 'POST' })
        .then(function () {
          App.toast(App.t(disableId ? 'تم تعطيل المؤسسة' : 'تم تفعيل المؤسسة'), 'ok');
          return loadAll();
        })
        .catch(function (error) {
          button.disabled = false;
          App.toast(error.message, 'error');
        });
    });
  }

  if (form) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var data = {
        name: form.elements.name.value.trim(),
        slug: form.elements.slug.value.trim().toLowerCase(),
        plan: form.elements.plan.value
      };
      var username = form.elements.admin_username.value.trim();
      var password = form.elements.admin_password.value;
      if (username) data.admin_username = username;
      if (username && password) data.admin_password = password;

      var submit = form.querySelector('button[type="submit"]');
      if (submit) submit.disabled = true;
      App.api('/admin/institutions', { method: 'POST', body: data })
        .then(function () {
          form.reset();
          App.toast(App.t('تم إنشاء المؤسسة'), 'ok');
          return loadAll();
        })
        .catch(function (error) {
          App.toast(error.message, 'error');
        })
        .then(function () {
          if (submit) submit.disabled = false;
        });
    });
  }

  loadAll();
})();
