/* ============================================
   FLOORING HUB - Main JavaScript
   Scroll reveals, gallery, estimate form
   ============================================ */

document.addEventListener('DOMContentLoaded', function () {

  var prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- Scroll Animations (IntersectionObserver) ----
  // Stagger children in grids automatically
  function applyStagger(container) {
    var children = container.querySelectorAll('.fade-up, .fade-right, .scale-in');
    children.forEach(function (child, i) {
      var delay = Math.min(i, 8) * 0.08;
      child.style.transitionDelay = delay + 's';
    });
  }

  // Observe grids for staggering
  document.querySelectorAll('.services-grid, .testimonial-grid, .exclusives-grid').forEach(function (grid) {
    applyStagger(grid);
  });

  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    });
  }, {
    threshold: 0.12,
    rootMargin: '0px 0px -30px 0px'
  });

  document.querySelectorAll('.fade-up, .fade-right, .scale-in, .section-label').forEach(function (el) {
    observer.observe(el);
  });

  // ---- Nav and mobile sticky CTA ----
  var nav = document.getElementById('nav');
  var mobileCta = document.getElementById('mobileCta');

  window.addEventListener('scroll', function () {
    var scrollY = window.pageYOffset || document.documentElement.scrollTop;
    var showCta = mobileCta && scrollY > window.innerHeight * 0.6;
    // Forced toggles leave the class attribute alone between crossings.
    nav.classList.toggle('scrolled', scrollY > 80);
    if (mobileCta) mobileCta.classList.toggle('visible', showCta);
  }, { passive: true });

  // The bar offers the estimate form, so it steps aside while the form is on screen.
  var leadFormWrap = document.querySelector('.lead-form-wrap');
  if (mobileCta && leadFormWrap) {
    new IntersectionObserver(function (entries) {
      mobileCta.classList.toggle('at-form', entries[entries.length - 1].isIntersecting);
    }).observe(leadFormWrap);
  }

  // ---- Hero feature image crossfade rotator ----
  var heroImages = document.querySelectorAll('.hero-feature-img');
  if (heroImages.length > 1 && !prefersReducedMotion) {
    var hydrateDeferredHeroSlides = function () {
      heroImages.forEach(function (img) {
        if (!img.getAttribute('src') && img.dataset.src) {
          if (img.dataset.srcset) img.setAttribute('srcset', img.dataset.srcset);
          img.setAttribute('src', img.dataset.src);
        }
      });
    };
    window.addEventListener('load', hydrateDeferredHeroSlides, { once: true });
    var heroIdx = 0;
    setInterval(function () {
      if (document.hidden) return;
      hydrateDeferredHeroSlides();
      heroImages[heroIdx].classList.remove('is-active');
      heroIdx = (heroIdx + 1) % heroImages.length;
      heroImages[heroIdx].classList.add('is-active');
    }, 5500);
  }

  // ---- Haptic feedback (mobile vibration) ----
  function haptic(style) {
    if (!navigator.vibrate) return;
    switch (style) {
      case 'light': navigator.vibrate(10); break;
      case 'medium': navigator.vibrate(20); break;
      case 'heavy': navigator.vibrate([15, 30, 15]); break;
      default: navigator.vibrate(10);
    }
  }

  function trackEvent(name, data) {
    if (typeof window.va === 'function') {
      window.va('event', { name: name, data: data || {} });
    }
  }

  function setButtonState(button, enabled, label) {
    if (!button) return;
    button.disabled = !enabled;
    if (typeof label === 'string') {
      button.textContent = label;
    }
  }

  function populateUtmFields() {
    var params = new URLSearchParams(window.location.search);
    var utmFields = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
    utmFields.forEach(function (key) {
      var field = document.getElementById(key);
      var val = params.get(key);
      if (field && val) {
        field.value = val;
      }
    });
    var pageField = document.getElementById('leadPage');
    if (pageField) {
      pageField.value = window.location.pathname;
    }
    var serviceField = document.getElementById('service');
    var requestedService = params.get('service');
    if (serviceField && requestedService) {
      var targetVal = requestedService.toLowerCase();
      for (var i = 0; i < serviceField.options.length; i++) {
        if (serviceField.options[i].value.toLowerCase() === targetVal) {
          serviceField.value = serviceField.options[i].value;
          break;
        }
      }
    }
  }

  function showFormState(formStatus, message, isError) {
    if (!formStatus) return;
    formStatus.textContent = message || '';
    formStatus.classList.toggle('is-error', isError === true);
    formStatus.classList.toggle('is-success', isError === false);
    if (message === '') {
      formStatus.classList.remove('is-error', 'is-success');
    }
  }

  function setFieldError(field, isError, message) {
    var key = field.getAttribute('id');
    if (!key) return;
    var group = field.closest('.form-group');
    if (!group) return;
    var errorId = key + '-error';

    var errorEl = group.querySelector('.field-error');
    if (!errorEl && isError) {
      errorEl = document.createElement('span');
      errorEl.className = 'field-error';
      errorEl.id = errorId;
      group.appendChild(errorEl);
    }

    if (errorEl) {
      errorEl.id = errorId;
      if (isError) {
        errorEl.textContent = message;
        field.setAttribute('aria-describedby', errorId);
      } else {
        errorEl.textContent = '';
        field.removeAttribute('aria-describedby');
      }
    }

    field.classList.toggle('is-invalid', Boolean(isError));
    field.setAttribute('aria-invalid', isError ? 'true' : 'false');
  }

  function validateLeadForm(form) {
    var firstName = form.querySelector('#firstName');
    var lastName = form.querySelector('#lastName');
    var email = form.querySelector('#email');
    var phone = form.querySelector('#phone');
    var service = form.querySelector('#service');
    var details = form.querySelector('#details');
    var fields = {
      firstName: firstName,
      lastName: lastName,
      email: email,
      phone: phone,
      service: service,
      details: details
    };
    var api = window.LeadFormValidate;
    var result = api
      ? api.validateLeadFields({
          firstName: firstName ? firstName.value : '',
          lastName: lastName ? lastName.value : '',
          email: email ? email.value : '',
          phone: phone ? phone.value : '',
          service: service ? service.value : '',
          details: details ? details.value : ''
        })
      : { ok: false, errors: { firstName: 'This field is required.' } };

    Object.keys(fields).forEach(function (key) {
      if (fields[key]) setFieldError(fields[key], false);
    });

    Object.keys(result.errors).forEach(function (key) {
      if (fields[key]) setFieldError(fields[key], true, result.errors[key]);
    });

    return !result.ok;
  }

  function focusFirstInvalidField(form) {
    var field = form.querySelector('[aria-invalid="true"]');
    if (!field) return;
    var target = field.closest('.form-group') || field;
    var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Center the field (and its label/hint) so the fixed nav never covers it on small screens.
    target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
    try {
      field.focus({ preventScroll: true });
    } catch (error) {
      field.focus();
    }
  }

  function submitLeadForm(event) {
    event.preventDefault();
    var form = event.target;
    var formStatus = document.getElementById('leadFormStatus');
    var submitBtn = form.querySelector('.form-submit');
    var buttonId = form.querySelector('button[data-cta]') ? form.querySelector('button[data-cta]').getAttribute('data-cta') : 'lead-submit';

    trackEvent('lead_submit_attempt', { location: 'quote' });

    if (validateLeadForm(form)) {
      showFormState(formStatus, 'Please fix the highlighted fields and try again.', true);
      focusFirstInvalidField(form);
      trackEvent('lead_validation_error', { location: 'quote' });
      return;
    }

    var honeypotField = form.querySelector('#leadHoneypot');
    var hp = honeypotField ? honeypotField.value : '';
    if (hp) {
      showFormState(formStatus, 'Submission blocked.', true);
      trackEvent('lead_bot_blocked', { location: 'quote' });
      return;
    }

    var originalBtnLabel = submitBtn ? submitBtn.textContent : '';
    setButtonState(submitBtn, false, 'Submitting...');

    showFormState(formStatus, 'Submitting your request...');
    var buttonField = document.getElementById('leadButton');
    if (buttonField) {
      buttonField.value = buttonId;
    }

    var formData = new FormData(form);
    var payload = {};
    formData.forEach(function (value, key) {
      payload[key] = (value || '').toString().trim();
    });

    var leadRequestDone = false;
    setTimeout(function () {
      if (leadRequestDone) return;
      showFormState(formStatus, 'Still sending your request. This can take up to a minute, please keep this page open.');
    }, 6000);

    fetch('/api/lead', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    })
      .then(function (response) {
        return response.text().then(function (rawText) {
          var parsed;
          try {
            parsed = rawText ? JSON.parse(rawText) : {};
          } catch (error) {
            parsed = { message: rawText || 'Invalid server response.' };
          }
          return { ok: response.ok, status: response.status, data: parsed };
        });
      })
      .then(function (result) {
        if (result.data && result.data.duplicate) {
          showFormState(formStatus, 'You already submitted this request recently. Tom will reach out shortly.', false);
          trackEvent('lead_duplicate', { location: 'quote' });
          return;
        }

        if (!result.ok || !result.data || result.data.ok !== true) {
          throw new Error((result.data && result.data.message) || ('Unable to submit your request. Please try again. (' + result.status + ')'));
        }

        trackEvent('Estimate Submit', { location: 'quote' });
        showFormState(formStatus, 'Thanks! Your request was sent successfully.', false);
        form.reset();
        populateUtmFields();
        setTimeout(function () {
          window.location.assign('thank-you.html');
        }, 900);
      })
      .catch(function (error) {
        var phoneDisplay = (window.FLOORING_HUB_CONFIG && window.FLOORING_HUB_CONFIG.phoneDisplay) || '(330) 573-0370';
        var formatError = window.LeadFormValidate && window.LeadFormValidate.formatLeadDeliveryError;
        var deliveryMessage = formatError
          ? formatError(error.message, phoneDisplay)
          : (error.message || 'Network issue. Please try again in a moment.');
        showFormState(formStatus, deliveryMessage, true);
        trackEvent('lead_submit_error', { location: 'quote' });
      })
      .finally(function () {
        leadRequestDone = true;
        setButtonState(submitBtn, true, originalBtnLabel || 'Request Free Estimate');
      });
  }

  function initPlaceholderLinks() {
    document.querySelectorAll('[data-cta]').forEach(function (el) {
      if (el.tagName === 'A' && el.getAttribute('href') === '#') {
        el.addEventListener('click', function (event) {
          event.preventDefault();
        });
      }
    });
  }

  // Haptics on all buttons, CTAs, and interactive elements
  document.querySelectorAll('.btn, .btn-primary, .btn-ghost, .btn-outline, .nav-cta, .mobile-cta-btn, .form-submit, .faq-question, .nav-toggle').forEach(function (el) {
    el.addEventListener('touchstart', function () { haptic('light'); }, { passive: true });
  });

  var leadForm = document.getElementById('leadForm');
  if (leadForm) {
    populateUtmFields();
    leadForm.addEventListener('submit', submitLeadForm);
    leadForm.addEventListener('submit', function () { haptic('medium'); });
  }

  initPlaceholderLinks();

  // ---- Mobile nav toggle ----
  var toggle = document.getElementById('navToggle');
  var links = document.getElementById('navLinks');
  var navA11y = window.FLOORING_HUB_NAV_A11Y;

  if (toggle && links && navA11y) {
    navA11y.applyNavOpen(toggle, links, false);

    toggle.addEventListener('click', function () {
      navA11y.applyNavOpen(toggle, links, !links.classList.contains('open'));
    });

    links.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () {
        navA11y.applyNavOpen(toggle, links, false);
      });
    });

    document.addEventListener('keydown', function (event) {
      if (navA11y.shouldCloseNavOnKey(event.key) && links.classList.contains('open')) {
        navA11y.applyNavOpen(toggle, links, false);
        toggle.focus();
      }
    });
  }

  // ---- FAQ Accordion ----
  document.querySelectorAll('.faq-question').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var item = btn.parentElement;
      var isOpen = item.classList.contains('open');

      document.querySelectorAll('.faq-item').forEach(function (faq) {
        faq.classList.remove('open');
        faq.querySelector('.faq-question').setAttribute('aria-expanded', 'false');
      });

      if (!isOpen) {
        item.classList.add('open');
        btn.setAttribute('aria-expanded', 'true');
      }
    });
  });

  // ---- Smooth scroll for anchor links ----
  document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
    if (anchor.classList.contains('skip-link')) return;
    anchor.addEventListener('click', function (e) {
      var targetId = this.getAttribute('href');
      if (targetId === '#') return;
      var target = document.querySelector(targetId);
      if (target) {
        e.preventDefault();
        var offset = nav.offsetHeight + 20;
        var top = target.getBoundingClientRect().top + window.pageYOffset - offset;
        window.scrollTo({ top: top, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
      }
    });
  });

  // ---- Before / After comparison slider ----
  var baSlider = document.querySelector('[data-ba]');
  if (baSlider) {
    var baHandle = baSlider.querySelector('.ba-handle');
    var baBefore = baSlider.querySelector('.ba-before img, .ba-before');
    var baBeforeImg = baSlider.querySelector('.ba-before');
    var baAfterImg = baSlider.querySelector('.ba-after');
    var baCaption = document.querySelector('[data-ba-caption]');
    var baTabs = document.querySelectorAll('[data-ba-tab]');
    var baDragging = false;
    var baRafPending = false;
    var baNextPct = 50;

    function setBaPos(pct) {
      pct = Math.max(0, Math.min(100, pct));
      baSlider.style.setProperty('--ba-pos', pct + '%');
      if (baHandle) baHandle.setAttribute('aria-valuenow', Math.round(pct));
    }

    function scheduleBaPos(pct) {
      baNextPct = pct;
      if (baRafPending) return;
      baRafPending = true;
      requestAnimationFrame(function () {
        baRafPending = false;
        setBaPos(baNextPct);
      });
    }

    function pointFromEvent(e) {
      var rect = baSlider.getBoundingClientRect();
      var clientX = e.touches ? e.touches[0].clientX : e.clientX;
      return ((clientX - rect.left) / rect.width) * 100;
    }

    function onMove(e) {
      if (!baDragging) return;
      e.preventDefault();
      scheduleBaPos(pointFromEvent(e));
    }

    function onDown(e) {
      baDragging = true;
      scheduleBaPos(pointFromEvent(e));
      document.body.style.cursor = 'ew-resize';
    }

    function onUp() {
      baDragging = false;
      document.body.style.cursor = '';
    }

    baSlider.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);

    // Keyboard support on the handle
    if (baHandle) {
      baHandle.addEventListener('keydown', function (e) {
        var current = parseFloat(getComputedStyle(baSlider).getPropertyValue('--ba-pos')) || 50;
        if (e.key === 'ArrowLeft') { setBaPos(current - 4); e.preventDefault(); }
        if (e.key === 'ArrowRight') { setBaPos(current + 4); e.preventDefault(); }
        if (e.key === 'Home') { setBaPos(0); e.preventDefault(); }
        if (e.key === 'End') { setBaPos(100); e.preventDefault(); }
      });
    }

    // Tab switching
    baTabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        baTabs.forEach(function (t) { t.classList.remove('is-active'); });
        tab.classList.add('is-active');
        var before = tab.getAttribute('data-before');
        var after = tab.getAttribute('data-after');
        var caption = tab.getAttribute('data-caption');
        if (baBeforeImg) baBeforeImg.src = before;
        if (baAfterImg) baAfterImg.src = after;
        if (baCaption) baCaption.textContent = caption;
        setBaPos(50);
      });
    });

    // Initial nudge hint on first viewport entry
    if (!prefersReducedMotion) {
      var baObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            setBaPos(60);
            setTimeout(function () { setBaPos(40); }, 550);
            setTimeout(function () { setBaPos(50); }, 1100);
            baObserver.unobserve(entry.target);
          }
        });
      }, { threshold: 0.5 });
      baObserver.observe(baSlider);
    }
  }

  // ---- Gallery filter pills + empty state ----
  var galleryFilterApi = window.FlooringHubGalleryFilter;
  var galleryPills = document.querySelectorAll('.g-pill');
  var galleryTiles = document.querySelectorAll('.g-tile');
  var galleryEmpty = document.getElementById('galleryEmpty');
  var galleryReset = document.querySelector('.gallery-empty-reset');

  function applySiteGalleryFilter(filter) {
    if (!galleryFilterApi) {
      return;
    }
    var result = galleryFilterApi.applyGalleryFilter(galleryTiles, filter);
    galleryFilterApi.syncGalleryEmptyState(galleryEmpty, result);
    galleryFilterApi.setActiveFilterControl(galleryPills, filter);
  }

  if (galleryFilterApi && galleryPills.length && galleryTiles.length) {
    galleryPills.forEach(function (pill) {
      pill.addEventListener('click', function () {
        applySiteGalleryFilter(pill.getAttribute('data-filter'));
      });
    });
  }

  if (galleryReset) {
    galleryReset.addEventListener('click', function () {
      applySiteGalleryFilter('all');
    });
  }

  // ---- Photo viewer: click or tap a project photo to see all of it ----
  function initPhotoViewer(tiles) {
    if (!tiles.length || typeof window.HTMLDialogElement !== 'function') return;

    var viewer = document.createElement('dialog');
    viewer.className = 'photo-viewer';
    viewer.setAttribute('aria-label', 'Project photo');
    viewer.innerHTML = '<img alt="" decoding="async">' +
      '<div class="photo-viewer-bar">' +
        '<div aria-live="polite"><p class="photo-viewer-title"></p><p class="photo-viewer-meta"></p></div>' +
        '<div class="photo-viewer-actions">' +
          '<button type="button" data-step="-1">Previous</button>' +
          '<button type="button" data-step="1">Next</button>' +
          '<button type="button" data-close>Close</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(viewer);

    var viewerImg = viewer.querySelector('img');
    var current = null;

    function show(tile) {
      var img = tile.querySelector('img');
      current = tile;
      // The viewer is up to 1100px wide, so let the browser pick from the tile's own sources.
      viewerImg.removeAttribute('srcset');
      viewerImg.width = img.getAttribute('width');
      viewerImg.height = img.getAttribute('height');
      viewerImg.alt = img.alt;
      viewerImg.sizes = '(max-width: 1124px) 100vw, 1100px';
      viewerImg.srcset = img.srcset;
      viewerImg.src = img.getAttribute('src');
      viewer.querySelector('.photo-viewer-title').textContent = tile.querySelector('.g-title').textContent;
      viewer.querySelector('.photo-viewer-meta').textContent = tile.querySelector('.g-meta').textContent;
    }

    function step(by) {
      // Stay inside the filter the visitor picked.
      var shown = Array.prototype.filter.call(tiles, function (tile) { return !tile.hidden; });
      show(shown[(shown.indexOf(current) + by + shown.length) % shown.length]);
    }

    tiles.forEach(function (tile) {
      var open = document.createElement('button');
      open.type = 'button';
      open.className = 'g-open';
      open.setAttribute('aria-label', 'View larger photo: ' + tile.querySelector('.g-title').textContent);
      open.addEventListener('click', function () {
        show(tile);
        viewer.showModal();
      });
      tile.appendChild(open);
    });

    viewer.addEventListener('click', function (event) {
      var button = event.target.closest('button');
      if (event.target === viewer || (button && button.hasAttribute('data-close'))) viewer.close();
      else if (button) step(Number(button.getAttribute('data-step')));
    });
    viewer.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowLeft') step(-1);
      if (event.key === 'ArrowRight') step(1);
    });
  }

  initPhotoViewer(galleryTiles);

  // ---- Active nav link highlighting (IntersectionObserver, zero layout thrash) ----
  var sections = document.querySelectorAll('section[id]');
  if (sections.length && 'IntersectionObserver' in window) {
    var navLinkById = {};
    sections.forEach(function (section) {
      var id = section.getAttribute('id');
      var link = document.querySelector('.nav-links a[href="#' + id + '"]');
      if (id && link) navLinkById[id] = link;
    });
    var activeNavObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var activeId = entry.target.getAttribute('id');
        Object.keys(navLinkById).forEach(function (id) {
          navLinkById[id].style.color = id === activeId ? 'rgba(255,255,255,1)' : '';
        });
      });
    }, { rootMargin: '-25% 0px -60% 0px', threshold: 0 });
    sections.forEach(function (section) {
      if (navLinkById[section.getAttribute('id')]) {
        activeNavObserver.observe(section);
      }
    });
  }

});
