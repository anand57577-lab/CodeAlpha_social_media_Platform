"use strict";

const RAW_API_BASE = import.meta.env.VITE_API_BASE_URL || "";

export const API_BASE_URL = RAW_API_BASE.replace(/\/+$/, "");

if (!API_BASE_URL) {
  console.warn("VITE_API_BASE_URL is not configured in frontend/.env");
}

const TOKEN_KEY = "aura_token";
const USER_KEY = "aura_user";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
}

export function getStoredUser() {
  const raw =
    localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function setAuthSession(token, user, remember = true) {
  clearAuthSession();
  const storage = remember ? localStorage : sessionStorage;
  if (token) storage.setItem(TOKEN_KEY, token);
  if (user) storage.setItem(USER_KEY, JSON.stringify(user));
}

export function updateStoredUser(user) {
  if (!user) return;
  if (localStorage.getItem(TOKEN_KEY)) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } else if (sessionStorage.getItem(TOKEN_KEY)) {
    sessionStorage.setItem(USER_KEY, JSON.stringify(user));
  }
}

export function clearAuthSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(USER_KEY);
}

export async function apiFetch(path, options = {}) {
  const url = `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
  const token = getToken();
  const isFormData = options.body instanceof FormData;

  const headers = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(options.headers || {}),
  };

  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: "include",
  });

  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json()
    : { success: response.ok, message: await response.text() };

  if (!response.ok) {
    const err = new Error(data?.message || `Request failed (${response.status})`);
    err.status = response.status;
    err.code = data?.code;
    err.data = data;
    throw err;
  }

  return data;
}

export function escapeHTML(str = "") {
  return String(str).replace(/[&<>"']/g, (char) => {
    const map = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return map[char];
  });
}

export function optimizeMediaUrl(url, width = 960) {
  if (!url || typeof url !== "string") return url;
  if (
    url.includes("res.cloudinary.com/") &&
    url.includes("/image/upload/") &&
    !url.includes("/image/upload/f_auto")
  ) {
    return url.replace(
      "/image/upload/",
      `/image/upload/f_auto,q_auto,w_${width},c_limit/`
    );
  }
  return url;
}

export function avatarFallbackUrl(user) {
  if (user?.avatarUrl) return optimizeMediaUrl(user.avatarUrl, 200);
  const label = (user?.fullName || user?.username || "A")
    .trim()
    .charAt(0)
    .toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#a78bfa"/><stop offset="100%" stop-color="#67e8f9"/></linearGradient></defs><rect width="80" height="80" rx="40" fill="url(#g)"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#080819" font-family="Manrope,sans-serif" font-size="34" font-weight="800">${label}</text></svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

export function formatTimeAgo(isoString) {
  if (!isoString) return "";
  const diffSec = Math.max(
    1,
    Math.floor((Date.now() - new Date(isoString).getTime()) / 1000)
  );
  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return new Date(isoString).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

let toastTimer;
export function notify(message) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2800);
}

export function getInstantUserOrRedirect(redirectTo = "login.html") {
  const token = getToken();
  if (!token) {
    window.location.href = redirectTo;
    return null;
  }
  return getStoredUser();
}

export async function requireAuthenticatedUser(redirectTo = "login.html") {
  const token = getToken();
  if (!token) {
    window.location.href = redirectTo;
    return null;
  }

  try {
    const res = await apiFetch("/auth/me");
    if (res?.user) {
      updateStoredUser(res.user);
      return res.user;
    }
    clearAuthSession();
    window.location.href = redirectTo;
    return null;
  } catch (err) {
    if (err.status === 401 || err.status === 403) {
      clearAuthSession();
      window.location.href = redirectTo;
      return null;
    }
    return getStoredUser();
  }
}
