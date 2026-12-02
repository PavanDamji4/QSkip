// Registration page logic
document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('register-form');
  const nameInput = document.getElementById('reg-name');
  const emailInput = document.getElementById('reg-email');
  const phoneInput = document.getElementById('reg-phone');
  const passwordInput = document.getElementById('reg-password');
  const confirmPasswordInput = document.getElementById('reg-confirm-password');

  const nameError = document.getElementById('reg-name-error');
  const emailError = document.getElementById('reg-email-error');
  const phoneError = document.getElementById('reg-phone-error');
  const passwordError = document.getElementById('reg-password-error');
  const confirmPasswordError = document.getElementById('reg-confirm-password-error');
  const formAlert = document.getElementById('register-form-alert');
  const submitBtn = document.getElementById('register-submit-btn');

  const fields = [
    { input: nameInput, error: nameError },
    { input: emailInput, error: emailError },
    { input: phoneInput, error: phoneError },
    { input: passwordInput, error: passwordError },
    { input: confirmPasswordInput, error: confirmPasswordError },
  ];

  function clearErrors() {
    fields.forEach(({ input, error }) => {
      input.classList.remove('input-error');
      error.textContent = '';
    });
    formAlert.textContent = '';
    formAlert.classList.add('hidden');
  }

  function setFieldError(input, errorEl, message) {
    input.classList.add('input-error');
    errorEl.textContent = message;
  }

  function normalizePhone(rawPhone) {
    return String(rawPhone || '').replace(/[\s\-()]/g, '');
  }

  function validateForm() {
    clearErrors();
    let isValid = true;

    const name = nameInput.value.trim();
    const email = emailInput.value.trim();
    const phone = normalizePhone(phoneInput.value);
    const password = passwordInput.value;
    const confirmPassword = confirmPasswordInput.value;

    if (!name) {
      setFieldError(nameInput, nameError, 'Full name is required.');
      isValid = false;
    } else if (name.length < 2) {
      setFieldError(nameInput, nameError, 'Name must be at least 2 characters.');
      isValid = false;
    }

    if (!email) {
      setFieldError(emailInput, emailError, 'Email address is required.');
      isValid = false;
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFieldError(emailInput, emailError, 'Enter a valid email address.');
      isValid = false;
    }

    if (!phone) {
      setFieldError(phoneInput, phoneError, 'Phone number is required.');
      isValid = false;
    } else if (!/^\d{10}$/.test(phone)) {
      setFieldError(phoneInput, phoneError, 'Enter a valid 10-digit phone number.');
      isValid = false;
    }

    if (!password) {
      setFieldError(passwordInput, passwordError, 'Password is required.');
      isValid = false;
    } else if (password.length < 6) {
      setFieldError(passwordInput, passwordError, 'Password must be at least 6 characters.');
      isValid = false;
    }

    if (!confirmPassword) {
      setFieldError(confirmPasswordInput, confirmPasswordError, 'Please confirm your password.');
      isValid = false;
    } else if (password !== confirmPassword) {
      setFieldError(confirmPasswordInput, confirmPasswordError, 'Passwords do not match.');
      isValid = false;
    }

    return isValid;
  }

  fields.forEach(({ input, error }) => {
    input.addEventListener('input', () => {
      input.classList.remove('input-error');
      error.textContent = '';
      formAlert.classList.add('hidden');
    });
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!validateForm()) return;

    submitBtn.disabled = true;
    submitBtn.textContent = 'Creating account...';

    try {
      await api.register({
        name: nameInput.value.trim(),
        email: emailInput.value.trim(),
        phone: normalizePhone(phoneInput.value),
        password: passwordInput.value,
      });

      showToast('Account created! You can now sign in.', 'success');
      window.setTimeout(() => {
        window.location.href = 'login.html';
      }, 700);
    } catch (error) {
      const message = error.message || 'Registration failed. Please try again.';
      formAlert.textContent = message;
      formAlert.classList.remove('hidden');
      showToast(message, 'error');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Create Student Account';
    }
  });
});
