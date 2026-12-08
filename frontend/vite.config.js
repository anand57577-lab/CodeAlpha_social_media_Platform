import { defineConfig } from "vite";
import { resolve } from "path";

export default defineConfig({
  server: {
    port: 5500,
    strictPort: false,
  },
  preview: {
    port: 5500,
  },
  build: {
    outDir: "dist",
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        login: resolve(__dirname, "login.html"),
        register: resolve(__dirname, "register.html"),
        verifyEmail: resolve(__dirname, "verify-email.html"),
        forgotPassword: resolve(__dirname, "forgot-password.html"),
        resetPassword: resolve(__dirname, "reset-password.html"),
        home: resolve(__dirname, "home.html"),
        explore: resolve(__dirname, "explore.html"),
        messages: resolve(__dirname, "messages.html"),
        notifications: resolve(__dirname, "notifications.html"),
        profile: resolve(__dirname, "profile.html"),
        post: resolve(__dirname, "post.html"),
        adminLogin: resolve(__dirname, "admin-login.html"),
        admin: resolve(__dirname, "admin.html"),
        terms: resolve(__dirname, "terms.html"),
        privacy: resolve(__dirname, "privacy.html"),
      },
    },
  },
});
