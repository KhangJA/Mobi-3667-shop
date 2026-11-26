(() => {
  const form = document.getElementById('recovery-form');
  const message = document.getElementById('recovery-message');
  const button = form.querySelector('button');
  const mode = form.dataset.mode;
  const token = new URLSearchParams(location.hash.slice(1)).get('token') || '';
  if (mode === 'reset') {
    history.replaceState(null, '', location.pathname + location.search);
    if (!/^[a-f0-9]{64}$/.test(token)) {
      message.textContent = 'Liên kết không hợp lệ. Vui lòng yêu cầu liên kết mới.';
      button.disabled = true;
    }
  }
  const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
  const base = window.MOBI_API_BASE_URL || (isLocal && location.port !== '5000'
    ? `${location.protocol}//${location.hostname}:5000/api/v1` : `${location.origin}/api/v1`);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    message.textContent = '';
    let body;
    if (mode === 'reset') {
      const password = form.elements.password.value;
      if (password !== form.elements.confirm.value) {
        message.textContent = 'Hai mật khẩu chưa khớp.';
        return;
      }
      if (new TextEncoder().encode(password).length > 72) {
        message.textContent = 'Mật khẩu quá dài. Vui lòng dùng tối đa 72 byte UTF-8.';
        return;
      }
      body = { token, newPassword: password };
    } else body = { email: form.elements.email.value.trim() };
    button.disabled = true;
    try {
      const res = await fetch(`${base}/auth/${mode === 'reset' ? 'reset-password' : 'forgot-password'}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Không thể xử lý yêu cầu. Vui lòng thử lại.');
      message.textContent = data.message;
      if (mode === 'reset') {
        localStorage.removeItem('mobi_token');
        localStorage.removeItem('mobi_user');
        localStorage.setItem('mobi_logged_out', 'true');
        message.textContent += ' Vui lòng quay lại đăng nhập bằng mật khẩu mới.';
        form.hidden = true;
      }
    } catch (error) {
      message.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
})();
