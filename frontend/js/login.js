// Login page logic
document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('login-form');
  const roleInput = document.getElementById('login-role');
  const roleButtons = document.querySelectorAll('[data-role-btn]');
  const emailInput = document.getElementById('login-email');
  const passwordInput = document.getElementById('login-password');
  const emailError = document.getElementById('login-email-error');
  const passwordError = document.getElementById('login-password-error');
  const formAlert = document.getElementById('login-form-alert');
  const submitBtn = document.getElementById('login-submit-btn');
  const togglePwdBtn = document.getElementById('toggle-password-btn');
  const mockBox = document.getElementById('mock-credentials-box');
  const fillStudentBtn = document.getElementById('fill-student-btn');
  const fillManagerBtn = document.getElementById('fill-manager-btn');

  if (new URLSearchParams(window.location.search).get('session') === 'expired') {
    formAlert.textContent = 'Your login session expired. Please sign in again to continue.';
    formAlert.classList.remove('hidden');
  }

  function setRole(role) {
    roleInput.value = role;
    roleButtons.forEach((btn) => {
      const isSelected = btn.getAttribute('data-role-btn') === role;
      btn.setAttribute('aria-pressed', String(isSelected));
      const dot = btn.querySelector('.status-dot');

      if (isSelected) {
        btn.classList.remove('border-borderline', 'bg-white', 'text-[#6B665E]', 'hover:bg-canvas');
        btn.classList.add('border-primary', 'bg-[#FDF5EC]', 'text-ink');
        if (dot) {
          dot.classList.remove('text-[#9A948B]');
          dot.classList.add('text-primary');
        }
      } else {
        btn.classList.remove('border-primary', 'bg-[#FDF5EC]', 'text-ink');
        btn.classList.add('border-borderline', 'bg-white', 'text-[#6B665E]', 'hover:bg-canvas');
        if (dot) {
          dot.classList.remove('text-primary');
          dot.classList.add('text-[#9A948B]');
        }
      }
    });

    emailInput.placeholder =
      role === 'manager' ? 'manager@canteen.com' : 'student@canteen.com';
  }

  function clearErrors() {
    emailError.textContent = '';
    passwordError.textContent = '';
    emailInput.classList.remove('input-error');
    passwordInput.classList.remove('input-error');
    formAlert.textContent = '';
    formAlert.classList.add('hidden');
  }

  function validateForm() {
    clearErrors();
    let isValid = true;

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (!email) {
      emailError.textContent = 'Email address is required.';
      emailInput.classList.add('input-error');
      isValid = false;
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      emailError.textContent = 'Enter a valid email address.';
      emailInput.classList.add('input-error');
      isValid = false;
    }

    if (!password) {
      passwordError.textContent = 'Password is required.';
      passwordInput.classList.add('input-error');
      isValid = false;
    }

    return isValid;
  }

  roleButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      setRole(btn.getAttribute('data-role-btn'));
      clearErrors();
    });
  });

  if (togglePwdBtn) {
    togglePwdBtn.addEventListener('click', () => {
      const showing = passwordInput.type === 'text';
      passwordInput.type = showing ? 'password' : 'text';
      togglePwdBtn.textContent = showing ? 'Show' : 'Hide';
    });
  }

  if (typeof USE_MOCK !== 'undefined' && USE_MOCK && mockBox) {
    mockBox.classList.remove('hidden');

    if (fillStudentBtn) {
      fillStudentBtn.addEventListener('click', () => {
        setRole('student');
        emailInput.value = 'student@canteen.com';
        passwordInput.value = 'student123';
        clearErrors();
      });
    }

    if (fillManagerBtn) {
      fillManagerBtn.addEventListener('click', () => {
        setRole('manager');
        emailInput.value = 'manager@canteen.com';
        passwordInput.value = 'manager123';
        clearErrors();
      });
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!validateForm()) return;

    const email = emailInput.value.trim();
    const password = passwordInput.value;
    const role = roleInput.value;

    submitBtn.disabled = true;
    submitBtn.textContent = 'Signing in...';

    try {
      const result = await api.login(email, password, role);
      saveAuthSession(result.token, result.user);
      showToast(`Welcome back, ${result.user.name}!`, 'success');

      const destination =
        result.user.role === 'manager'
          ? 'manager/dashboard.html'
          : 'student/menu.html';

      window.setTimeout(() => {
        window.location.href = destination;
      }, 350);
    } catch (error) {
      const message = error.message || 'Sign in failed. Please check your credentials.';
      formAlert.textContent = message;
      formAlert.classList.remove('hidden');
      showToast(message, 'error');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Sign In';
    }
  });
});
