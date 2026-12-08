"use strict";

import {
  API_BASE_URL,
  apiFetch,
  setAuthSession,
  getToken,
  getStoredUser,
} from "./api.js";

document.addEventListener("DOMContentLoaded", async () => {
  const getElement = (id) => document.getElementById(id);

  const setError = (input, errorElement, message) => {
    if (input) {
      input.setAttribute("aria-invalid", message ? "true" : "false");
    }
    if (errorElement) {
      errorElement.textContent = message;
    }
  };

  const clearErrors = (form) => {
    form.querySelectorAll(".field-error").forEach((element) => {
      element.textContent = "";
    });
    form.querySelectorAll("input").forEach((input) => {
      input.removeAttribute("aria-invalid");
    });
  };

  const setFormMessage = (element, message, state = "") => {
    if (!element) return;
    element.textContent = message;
    if (state) {
      element.dataset.state = state;
    } else {
      delete element.dataset.state;
    }
  };

  const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  const setButtonLoading = (btn, loading, loadingText, defaultHtml) => {
    if (!btn) return;
    btn.disabled = loading;
    if (loading) {
      btn.dataset.originalHtml = btn.innerHTML;
      btn.textContent = loadingText;
    } else if (btn.dataset.originalHtml || defaultHtml) {
      btn.innerHTML = defaultHtml || btn.dataset.originalHtml;
    }
  };

  // Password visibility toggles
  document.querySelectorAll("[data-password-toggle]").forEach((button) => {
    button.addEventListener("click", () => {
      const inputId = button.dataset.passwordToggle;
      const passwordInput = getElement(inputId);
      if (!passwordInput) return;

      const isPassword = passwordInput.type === "password";
      passwordInput.type = isPassword ? "text" : "password";
      button.setAttribute(
        "aria-label",
        isPassword ? "Hide password" : "Show password"
      );
    });
  });

  // Google OAuth redirect & callback exchange
  const params = new URLSearchParams(window.location.search);
  const oauthCode = params.get("oauth_code");
  const oauthError = params.get("oauth_error");
  const loginMessage = getElement("loginMessage");

  if (oauthError && loginMessage) {
    setFormMessage(loginMessage, oauthError, "error");
    window.history.replaceState({}, "", window.location.pathname);
  }

  if (oauthCode) {
    if (loginMessage) {
      setFormMessage(loginMessage, "Completing Google sign-in...", "success");
    }
    try {
      const res = await apiFetch("/auth/google/exchange", {
        method: "POST",
        body: JSON.stringify({ code: oauthCode }),
      });
      setAuthSession(res.token, res.user, true);
      window.location.href = "home.html";
      return;
    } catch (err) {
      if (loginMessage) {
        setFormMessage(
          loginMessage,
          err.message || "Google sign-in failed.",
          "error"
        );
      }
      window.history.replaceState({}, "", window.location.pathname);
    }
  }

  document.querySelectorAll("[data-google-auth]").forEach((button) => {
    button.addEventListener("click", () => {
      window.location.href = `${API_BASE_URL}/auth/google`;
    });
  });

  // Redirect already authenticated users on login/register pages
  if (
    (getElement("loginForm") || getElement("registerForm")) &&
    getToken() &&
    !oauthCode
  ) {
    const existing = getStoredUser();
    if (existing && existing.role !== "ADMIN") {
      try {
        await apiFetch("/auth/me");
        window.location.href = "home.html";
        return;
      } catch {
        // Ignore expired token
      }
    }
  }

  // ---------------------------------------
  // Login form
  // ---------------------------------------
  const loginForm = getElement("loginForm");
  if (loginForm) {
    const emailInput = getElement("loginEmail");
    const passwordInput = getElement("loginPassword");
    const rememberMeInput = getElement("rememberMe");
    const emailError = getElement("loginEmailError");
    const passwordError = getElement("loginPasswordError");
    const submitBtn = loginForm.querySelector(".auth-submit");

    loginForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearErrors(loginForm);
      setFormMessage(loginMessage, "");

      let isValid = true;
      const email = emailInput.value.trim();
      const password = passwordInput.value;

      if (!email) {
        setError(emailInput, emailError, "Please enter your email address.");
        isValid = false;
      } else if (!isValidEmail(email)) {
        setError(emailInput, emailError, "Enter a valid email address.");
        isValid = false;
      }

      if (!password) {
        setError(passwordInput, passwordError, "Please enter your password.");
        isValid = false;
      }

      if (!isValid) {
        setFormMessage(
          loginMessage,
          "Please correct the highlighted fields.",
          "error"
        );
        return;
      }

      setButtonLoading(submitBtn, true, "Signing in...");
      try {
        const res = await apiFetch("/auth/login", {
          method: "POST",
          body: JSON.stringify({
            email,
            password,
            rememberMe: Boolean(rememberMeInput?.checked ?? true),
          }),
        });

        setAuthSession(
          res.token,
          res.user,
          Boolean(rememberMeInput?.checked ?? true)
        );
        setFormMessage(loginMessage, "Welcome back! Redirecting...", "success");
        window.location.href =
          res.user?.role === "ADMIN" ? "admin.html" : "home.html";
      } catch (err) {
        if (err.code === "EMAIL_NOT_VERIFIED") {
          const targetEmail = err.data?.email || email;
          setFormMessage(
            loginMessage,
            "Your email is not verified yet. Redirecting to verification...",
            "error"
          );
          setTimeout(() => {
            window.location.href = `verify-email.html?email=${encodeURIComponent(
              targetEmail
            )}`;
          }, 1100);
          return;
        }
        setFormMessage(loginMessage, err.message, "error");
      } finally {
        setButtonLoading(submitBtn, false);
      }
    });
  }

  // ---------------------------------------
  // Registration form
  // ---------------------------------------
  const registerForm = getElement("registerForm");
  if (registerForm) {
    const fullNameInput = getElement("fullName");
    const usernameInput = getElement("username");
    const emailInput = getElement("registerEmail");
    const passwordInput = getElement("registerPassword");
    const confirmPasswordInput = getElement("confirmPassword");
    const acceptTermsInput = getElement("acceptTerms");
    const profilePictureInput = getElement("profilePicture");

    const fullNameError = getElement("fullNameError");
    const usernameError = getElement("usernameError");
    const emailError = getElement("registerEmailError");
    const passwordError = getElement("registerPasswordError");
    const confirmPasswordError = getElement("confirmPasswordError");
    const termsError = getElement("termsError");
    const message = getElement("registerMessage");
    const submitBtn = registerForm.querySelector(".auth-submit");

    registerForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearErrors(registerForm);
      setFormMessage(message, "");

      let isValid = true;
      const fullName = fullNameInput.value.trim();
      const username = usernameInput.value.trim().toLowerCase();
      const email = emailInput.value.trim().toLowerCase();
      const password = passwordInput.value;
      const confirmPassword = confirmPasswordInput.value;

      if (fullName.length < 2) {
        setError(fullNameInput, fullNameError, "Enter your full name.");
        isValid = false;
      }

      if (!/^[a-zA-Z0-9_]{3,30}$/.test(username)) {
        setError(
          usernameInput,
          usernameError,
          "Use 3–30 letters, numbers, or underscores."
        );
        isValid = false;
      }

      if (!email) {
        setError(emailInput, emailError, "Please enter your email address.");
        isValid = false;
      } else if (!isValidEmail(email)) {
        setError(emailInput, emailError, "Enter a valid email address.");
        isValid = false;
      }

      if (password.length < 8) {
        setError(
          passwordInput,
          passwordError,
          "Password must contain at least 8 characters."
        );
        isValid = false;
      }

      if (!confirmPassword) {
        setError(
          confirmPasswordInput,
          confirmPasswordError,
          "Please confirm your password."
        );
        isValid = false;
      } else if (password !== confirmPassword) {
        setError(
          confirmPasswordInput,
          confirmPasswordError,
          "Passwords do not match."
        );
        isValid = false;
      }

      if (!acceptTermsInput.checked) {
        if (termsError) {
          termsError.textContent = "Please accept the terms to continue.";
        }
        isValid = false;
      }

      if (!isValid) {
        setFormMessage(
          message,
          "Please correct the highlighted fields.",
          "error"
        );
        return;
      }

      setButtonLoading(submitBtn, true, "Creating account...");
      try {
        let body;
        const avatarFile = profilePictureInput?.files?.[0];
        if (avatarFile) {
          const fd = new FormData();
          fd.append("fullName", fullName);
          fd.append("username", username);
          fd.append("email", email);
          fd.append("password", password);
          fd.append("profilePicture", avatarFile);
          body = fd;
        } else {
          body = JSON.stringify({ fullName, username, email, password });
        }

        const res = await apiFetch("/auth/register", {
          method: "POST",
          body,
        });

        setFormMessage(
          message,
          res.message || "Account created! Redirecting to email verification...",
          "success"
        );

        setTimeout(() => {
          window.location.href = `verify-email.html?email=${encodeURIComponent(
            email
          )}&sent=${res.emailSent ? "1" : "0"}${
            res.emailReason ? `&reason=${encodeURIComponent(res.emailReason)}` : ""
          }`;
        }, 900);
      } catch (err) {
        setFormMessage(message, err.message, "error");
      } finally {
        setButtonLoading(submitBtn, false);
      }
    });
  }

  // Profile picture preview
  const profilePictureInput = getElement("profilePicture");
  const profilePreview = getElement("profilePreview");
  let currentPreviewUrl = null;

  if (profilePictureInput && profilePreview) {
    profilePictureInput.addEventListener("change", () => {
      const file = profilePictureInput.files[0];
      if (!file) return;

      const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
      if (!allowedTypes.includes(file.type)) {
        profilePictureInput.value = "";
        setFormMessage(
          getElement("registerMessage"),
          "Choose a JPG, PNG, or WebP image.",
          "error"
        );
        return;
      }

      if (file.size > 5 * 1024 * 1024) {
        profilePictureInput.value = "";
        setFormMessage(
          getElement("registerMessage"),
          "Choose an image smaller than 5 MB.",
          "error"
        );
        return;
      }

      if (currentPreviewUrl) URL.revokeObjectURL(currentPreviewUrl);
      currentPreviewUrl = URL.createObjectURL(file);

      const image = document.createElement("img");
      image.src = currentPreviewUrl;
      image.alt = "Selected profile picture";
      profilePreview.replaceChildren(image);
      setFormMessage(getElement("registerMessage"), "");
    });
  }

  // ---------------------------------------
  // Email verification page
  // ---------------------------------------
  const verifyForm = getElement("verifyEmailForm");
  if (verifyForm) {
    const emailInput = getElement("verifyEmail");
    const otpInput = getElement("verifyOtp");
    const message = getElement("verifyMessage");
    const resendBtn = getElement("resendVerificationBtn");
    const submitBtn = verifyForm.querySelector(".auth-submit");

    const prefillEmail = params.get("email");
    const tokenParam = params.get("token");
    const sentParam = params.get("sent");
    const reasonParam = params.get("reason");

    if (prefillEmail && emailInput) {
      emailInput.value = prefillEmail;
    }

    if (sentParam === "0" && message) {
      setFormMessage(
        message,
        reasonParam === "EMAIL_SEND_FAILED"
          ? "Account created, but sending the verification email failed. Click Resend verification code to try again."
          : "Account created, but email delivery is not configured yet on the server. Configure SMTP in backend/.env and click Resend.",
        "error"
      );
    }

    if (tokenParam) {
      setFormMessage(message, "Verifying your email link...", "success");
      try {
        const res = await apiFetch("/auth/verify-email", {
          method: "POST",
          body: JSON.stringify({ token: tokenParam }),
        });
        if (res.token && res.user) {
          setAuthSession(res.token, res.user, true);
          setFormMessage(message, "Email verified! Entering Aura...", "success");
          setTimeout(() => {
            window.location.href = "home.html";
          }, 700);
          return;
        }
        setFormMessage(message, res.message, "success");
      } catch (err) {
        setFormMessage(message, err.message, "error");
      }
    }

    verifyForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      clearErrors(verifyForm);
      const email = emailInput.value.trim();
      const otp = otpInput.value.trim();

      if (!isValidEmail(email)) {
        setError(
          emailInput,
          getElement("verifyEmailError"),
          "Enter a valid email address."
        );
        return;
      }
      if (!/^\d{6}$/.test(otp)) {
        setError(
          otpInput,
          getElement("verifyOtpError"),
          "Enter the 6-digit verification code."
        );
        return;
      }

      setButtonLoading(submitBtn, true, "Verifying...");
      try {
        const res = await apiFetch("/auth/verify-email", {
          method: "POST",
          body: JSON.stringify({ email, otp }),
        });
        if (res.token && res.user) {
          setAuthSession(res.token, res.user, true);
          setFormMessage(message, "Email verified! Redirecting...", "success");
          window.location.href = "home.html";
          return;
        }
        setFormMessage(message, res.message, "success");
        setTimeout(() => {
          window.location.href = "login.html";
        }, 1000);
      } catch (err) {
        setFormMessage(message, err.message, "error");
      } finally {
        setButtonLoading(submitBtn, false);
      }
    });

    if (resendBtn) {
      let cooldown = 0;
      resendBtn.addEventListener("click", async () => {
        if (cooldown > 0) return;
        const email = emailInput.value.trim();
        if (!isValidEmail(email)) {
          setFormMessage(message, "Enter your email address first.", "error");
          return;
        }

        resendBtn.disabled = true;
        try {
          const res = await apiFetch("/auth/resend-verification", {
            method: "POST",
            body: JSON.stringify({ email }),
          });
          setFormMessage(message, res.message, "success");
          cooldown = 60;
          const timer = setInterval(() => {
            cooldown -= 1;
            if (cooldown <= 0) {
              clearInterval(timer);
              resendBtn.disabled = false;
              resendBtn.textContent = "Resend verification code";
            } else {
              resendBtn.textContent = `Resend code (${cooldown}s)`;
            }
          }, 1000);
        } catch (err) {
          setFormMessage(message, err.message, "error");
          resendBtn.disabled = false;
        }
      });
    }
  }

  // ---------------------------------------
  // Forgot password page
  // ---------------------------------------
  const forgotForm = getElement("forgotPasswordForm");
  if (forgotForm) {
    const emailInput = getElement("forgotEmail");
    const emailError = getElement("forgotEmailError");
    const message = getElement("forgotMessage");
    const submitBtn = forgotForm.querySelector(".auth-submit");

    forgotForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      clearErrors(forgotForm);
      const email = emailInput.value.trim();

      if (!isValidEmail(email)) {
        setError(emailInput, emailError, "Enter a valid email address.");
        return;
      }

      setButtonLoading(submitBtn, true, "Sending link...");
      try {
        const res = await apiFetch("/auth/forgot-password", {
          method: "POST",
          body: JSON.stringify({ email }),
        });
        setFormMessage(message, res.message, "success");
      } catch (err) {
        setFormMessage(message, err.message, "error");
      } finally {
        setButtonLoading(submitBtn, false);
      }
    });
  }

  // ---------------------------------------
  // Reset password page
  // ---------------------------------------
  const resetForm = getElement("resetPasswordForm");
  if (resetForm) {
    const passInput = getElement("newPassword");
    const confirmInput = getElement("confirmNewPassword");
    const passError = getElement("newPasswordError");
    const confirmError = getElement("confirmNewPasswordError");
    const message = getElement("resetMessage");
    const submitBtn = resetForm.querySelector(".auth-submit");
    const resetToken = params.get("token");

    if (!resetToken && message) {
      setFormMessage(
        message,
        "Missing password reset token. Request a new link from Forgot Password.",
        "error"
      );
    }

    resetForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      clearErrors(resetForm);

      const password = passInput.value;
      const confirm = confirmInput.value;
      if (password.length < 8) {
        setError(
          passInput,
          passError,
          "Password must contain at least 8 characters."
        );
        return;
      }
      if (password !== confirm) {
        setError(confirmInput, confirmError, "Passwords do not match.");
        return;
      }

      setButtonLoading(submitBtn, true, "Updating password...");
      try {
        const res = await apiFetch("/auth/reset-password", {
          method: "POST",
          body: JSON.stringify({ token: resetToken, password }),
        });
        setFormMessage(message, res.message, "success");
        setTimeout(() => {
          window.location.href = "login.html";
        }, 1200);
      } catch (err) {
        setFormMessage(message, err.message, "error");
      } finally {
        setButtonLoading(submitBtn, false);
      }
    });
  }

  // ---------------------------------------
  // Admin login page
  // ---------------------------------------
  const adminLoginForm = getElement("adminLoginForm");
  if (adminLoginForm) {
    const emailInput = getElement("adminEmail");
    const passwordInput = getElement("adminPassword");
    const message = getElement("adminLoginMessage");
    const submitBtn = adminLoginForm.querySelector(".auth-submit");

    adminLoginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      clearErrors(adminLoginForm);
      const email = emailInput.value.trim();
      const password = passwordInput.value;

      if (!isValidEmail(email) || !password) {
        setFormMessage(
          message,
          "Enter your administrator email and password.",
          "error"
        );
        return;
      }

      setButtonLoading(submitBtn, true, "Authenticating...");
      try {
        const res = await apiFetch("/auth/admin/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        setAuthSession(res.token, res.user, false);
        setFormMessage(message, "Admin verified. Loading dashboard...", "success");
        window.location.href = "admin.html";
      } catch (err) {
        setFormMessage(message, err.message, "error");
      } finally {
        setButtonLoading(submitBtn, false);
      }
    });
  }
});
