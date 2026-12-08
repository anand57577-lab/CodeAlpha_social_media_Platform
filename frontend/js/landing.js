"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const menuToggle = document.getElementById("menuToggle");
  const navLinks = document.getElementById("navLinks");
  const yearElement = document.getElementById("year");

  const heroVisual = document.querySelector(".hero-visual");
  const orbImage = document.querySelector(".aura-orb-image");

  // Automatically update the footer year.
  if (yearElement) {
    yearElement.textContent = new Date().getFullYear();
  }

  // ---------------------------------------
  // Mobile navigation
  // ---------------------------------------

  if (menuToggle && navLinks) {
    const closeMenu = () => {
      navLinks.classList.remove("is-open");

      menuToggle.setAttribute("aria-expanded", "false");
      menuToggle.setAttribute("aria-label", "Open navigation menu");
    };

    menuToggle.addEventListener("click", () => {
      const isExpanded =
        menuToggle.getAttribute("aria-expanded") === "true";

      const nextState = !isExpanded;

      menuToggle.setAttribute("aria-expanded", String(nextState));

      menuToggle.setAttribute(
        "aria-label",
        nextState ? "Close navigation menu" : "Open navigation menu"
      );

      navLinks.classList.toggle("is-open", nextState);
    });

    // Close the menu when a navigation link is selected.
    navLinks.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", closeMenu);
    });

    // Close the menu when clicking outside.
    document.addEventListener("click", (event) => {
      if (
        navLinks.classList.contains("is-open") &&
        !navLinks.contains(event.target) &&
        !menuToggle.contains(event.target)
      ) {
        closeMenu();
      }
    });

    // Close the menu when switching to desktop.
    window.addEventListener("resize", () => {
      if (window.innerWidth > 760) {
        closeMenu();
      }
    });
  }

  // ---------------------------------------
  // Smooth scrolling
  // ---------------------------------------

  const reduceMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;

  document.querySelectorAll('a[href^="#"]').forEach((link) => {
    link.addEventListener("click", (event) => {
      const targetId = link.getAttribute("href");

      if (!targetId || targetId === "#") {
        return;
      }

      const target = document.querySelector(targetId);

      if (target) {
        event.preventDefault();

        target.scrollIntoView({
          behavior: reduceMotion ? "auto" : "smooth",
          block: "start",
        });
      }
    });
  });

  // ---------------------------------------
  // Interactive Aura 3D orb
  // ---------------------------------------

  const supportsPointerMovement = window.matchMedia(
    "(hover: hover) and (pointer: fine)"
  ).matches;

  if (
    heroVisual &&
    orbImage &&
    supportsPointerMovement &&
    !reduceMotion
  ) {
    let animationFrame = null;

    const resetOrb = () => {
      if (animationFrame) {
        cancelAnimationFrame(animationFrame);
        animationFrame = null;
      }

      orbImage.style.transform = "";
    };

    heroVisual.addEventListener("pointermove", (event) => {
      const rect = heroVisual.getBoundingClientRect();

      const x = (event.clientX - rect.left) / rect.width;
      const y = (event.clientY - rect.top) / rect.height;

      const rotateY = (x - 0.5) * 12;
      const rotateX = (0.5 - y) * 12;

      if (animationFrame) {
        cancelAnimationFrame(animationFrame);
      }

      animationFrame = requestAnimationFrame(() => {
        orbImage.style.transform = `
          translate3d(0, -10px, 0)
          rotateX(${rotateX}deg)
          rotateY(${rotateY}deg)
        `;

        animationFrame = null;
      });
    });

    heroVisual.addEventListener("pointerleave", resetOrb);
  }
});