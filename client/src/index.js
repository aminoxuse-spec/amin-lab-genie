(function () {
  App.applyLogo();
  if (App.token) location.replace('/dashboard.html');

  var loginForm = document.getElementById('loginForm');
  var changeForm = document.getElementById('firstPasswordChangeForm');
  var button = document.getElementById('submitBtn');

  loginForm.addEventListener('submit', function (event) {
    event.preventDefault();
    button.disabled = true;
    button.textContent = 'جارٍ الدخول…';
    App.api('/auth/login', {
      method: 'POST',
      body: {
        username: document.getElementById('username').value.trim(),
        password: document.getElementById('password').value
      }
    }).then(function (data) {
      App.saveSession(data.token, data.user);
      if (data.user.mustChangePassword) {
        loginForm.hidden = true;
        changeForm.hidden = false;
        document.getElementById('newPassword').focus();
        return;
      }
      location.replace('/dashboard.html');
    }).catch(function (error) {
      App.toast(error.message, 'error');
      button.disabled = false;
      button.textContent = 'دخول';
    });
  });

  changeForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var next = document.getElementById('newPassword').value;
    var confirm = document.getElementById('confirmNewPassword').value;
    if (next.length < 12) {
      App.toast('يجب أن تتكون كلمة المرور الجديدة من 12 حرفاً على الأقل.', 'error');
      return;
    }
    if (next !== confirm) {
      App.toast('كلمتا المرور غير متطابقتين.', 'error');
      return;
    }
    var submit = changeForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    App.api('/auth/password', {
      method: 'PUT',
      body: {
        current_password: document.getElementById('password').value,
        new_password: next
      }
    }).then(function () {
      var user = App.user || {};
      user.mustChangePassword = false;
      App.saveSession(App.token, user);
      location.replace('/dashboard.html');
    }).catch(function (error) {
      App.toast(error.message, 'error');
      submit.disabled = false;
    });
  });

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(function () {});
})();
