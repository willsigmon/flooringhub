(() => {
  "use strict";

  function applyNavOpen(toggle, links, open) {
    const isOpen = Boolean(open);
    const state = {
      active: isOpen,
      open: isOpen,
      ariaExpanded: isOpen ? "true" : "false"
    };

    if (toggle && toggle.classList && typeof toggle.classList.toggle === "function") {
      toggle.classList.toggle("active", state.active);
    }
    if (toggle && typeof toggle.setAttribute === "function") {
      toggle.setAttribute("aria-expanded", state.ariaExpanded);
    }
    if (links && links.classList && typeof links.classList.toggle === "function") {
      links.classList.toggle("open", state.open);
    }

    return state;
  }

  function shouldCloseNavOnKey(key) {
    return key === "Escape" || key === "Esc";
  }

  const api = { applyNavOpen, shouldCloseNavOnKey };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }

  if (typeof window !== "undefined") {
    window.FLOORING_HUB_NAV_A11Y = api;
  }

  // Deferred on the public pages. The disclosure must also work if main.js
  // (animations, gallery and form enhancements) is unavailable.
  if (typeof document === "undefined") return;
  const toggle = document.getElementById("navToggle");
  const links = document.getElementById("navLinks");

  if (toggle && links) {
    applyNavOpen(toggle, links, false);

    toggle.addEventListener("click", function () {
      applyNavOpen(toggle, links, !links.classList.contains("open"));
    });

    links.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () {
        applyNavOpen(toggle, links, false);
      });
    });

    // This is a disclosure, not a modal. Do not leave it covering the next tab stop.
    function closeOutsideMenu(event) {
      if (links.classList.contains("open") && !toggle.contains(event.target) && !links.contains(event.target)) {
        applyNavOpen(toggle, links, false);
      }
    }
    document.addEventListener("focusin", closeOutsideMenu);
    document.addEventListener("click", closeOutsideMenu);

    document.addEventListener("keydown", function (event) {
      if (shouldCloseNavOnKey(event.key) && links.classList.contains("open")) {
        applyNavOpen(toggle, links, false);
        toggle.focus();
      }
    });
  }
})();
