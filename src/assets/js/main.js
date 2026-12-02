(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Header: solid on scroll + progress bar ---------- */
  const header = $("[data-header]");
  const progress = $("[data-progress]");
  const toggle = $("[data-menu-toggle]");
  const menu = $("[data-menu]");
  let menuOpen = false;

  const onScroll = () => {
    const y = window.scrollY;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    header.classList.toggle("is-solid", y > 24 || menuOpen);
    progress.style.width = (max > 0 ? Math.min(100, (y / max) * 100) : 0) + "%";
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  onScroll();

  /* ---------- Mobile menu ---------- */
  const setMenu = (open) => {
    if (open === menuOpen) return;
    menuOpen = open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? toggle.dataset.labelClose : toggle.dataset.labelOpen);
    document.body.classList.toggle("is-locked", open);
    if (open) {
      menu.hidden = false;
      requestAnimationFrame(() => menu.classList.add("is-open"));
      $("a", menu).focus({ preventScroll: true });
    } else {
      menu.classList.remove("is-open");
      setTimeout(() => { if (!menuOpen) menu.hidden = true; }, reduceMotion ? 0 : 250);
    }
    onScroll();
  };
  toggle.addEventListener("click", () => setMenu(!menuOpen));
  $$("a", menu).forEach((a) => a.addEventListener("click", () => setMenu(false)));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && menuOpen) { setMenu(false); toggle.focus(); }
  });
  // Same breakpoint as the full-menu media query in main.css.
  window.matchMedia("(min-width: 960px)").addEventListener("change", (e) => { if (e.matches) setMenu(false); });

  /* ---------- Work filters (FLIP transition) ---------- */
  const grid = $("[data-grid]");
  const cards = grid ? $$(".card", grid) : []; // the Work section can be switched off in the CMS
  const filterButtons = $$("[data-filter]");
  let filterTimer;

  const applyFilter = (value) => {
    filterButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.filter === value)));
    const matches = (card) => value === "all" || card.dataset.category === value;

    if (reduceMotion) {
      cards.forEach((card) => { card.hidden = !matches(card); });
      return;
    }
    clearTimeout(filterTimer);
    const leaving = cards.filter((c) => !c.hidden && !matches(c));
    leaving.forEach((c) => { c.classList.add("is-animating", "is-hiding"); });

    filterTimer = setTimeout(() => {
      const before = new Map(cards.filter((c) => !c.hidden).map((c) => [c, c.getBoundingClientRect()]));
      const entering = [];
      cards.forEach((card) => {
        const show = matches(card);
        if (show && card.hidden) entering.push(card);
        card.hidden = !show;
        card.classList.remove("is-animating", "is-hiding");
      });
      // Slide staying cards from their old position to the new one.
      cards.forEach((card) => {
        const old = before.get(card);
        if (!old || card.hidden) return;
        const now = card.getBoundingClientRect();
        const dx = old.left - now.left, dy = old.top - now.top;
        if (!dx && !dy) return;
        card.style.transform = `translate(${dx}px, ${dy}px)`;
      });
      entering.forEach((card) => card.classList.add("is-entering"));
      grid.offsetWidth; // flush styles before animating
      requestAnimationFrame(() => {
        cards.forEach((card) => {
          if (card.hidden) return;
          card.classList.add("is-animating");
          card.classList.remove("is-entering");
          card.style.transform = "";
        });
        filterTimer = setTimeout(() => cards.forEach((c) => c.classList.remove("is-animating")), 480);
      });
    }, leaving.length ? 260 : 0);
  };
  filterButtons.forEach((b) => b.addEventListener("click", () => applyFilter(b.dataset.filter)));

  /* ---------- Lightbox ---------- */
  const lb = $("[data-lightbox]");
  const lbImg = $("[data-lb-img]", lb);
  const lbStage = $("[data-lb-stage]", lb);
  const lbCounter = $("[data-lb-counter]", lb);
  const lbCaption = $("[data-lb-caption]", lb);
  const lbPrev = $("[data-lb-prev]", lb);
  const lbNext = $("[data-lb-next]", lb);
  const lbClose = $("[data-lb-close]", lb);
  const preloaded = new Set();
  let gallery = [], index = 0, lastFocus = null, lbOpen = false;

  const preload = (item) => {
    if (!item || preloaded.has(item.src)) return;
    preloaded.add(item.src);
    const img = new Image();
    img.sizes = "100vw";
    img.srcset = item.srcset;
    img.src = item.src;
  };

  const show = (i) => {
    const n = gallery.length;
    index = (i + n) % n;
    const item = gallery[index];
    lbStage.classList.add("is-busy");
    lbImg.classList.add("is-loading");
    lbImg.onload = () => { lbImg.classList.remove("is-loading"); lbStage.classList.remove("is-busy"); };
    lbImg.removeAttribute("srcset");
    lbImg.alt = item.alt;
    lbImg.width = item.w;
    lbImg.height = item.h;
    lbImg.sizes = "100vw";
    lbImg.srcset = item.srcset;
    lbImg.src = item.src;
    if (lbImg.complete && lbImg.naturalWidth) lbImg.onload();
    lbCounter.textContent = `${index + 1} / ${n}`;
    const single = n < 2;
    lbPrev.hidden = single;
    lbNext.hidden = single;
    lbCounter.hidden = single;
    if (!single) { preload(gallery[(index + 1) % n]); preload(gallery[(index - 1 + n) % n]); }
  };

  const openLightbox = (card) => {
    gallery = JSON.parse(card.dataset.gallery || "[]");
    if (!gallery.length) return;
    lastFocus = document.activeElement;
    lbCaption.textContent = card.dataset.title || "";
    lb.hidden = false;
    lbOpen = true;
    document.body.classList.add("is-locked");
    show(0);
    requestAnimationFrame(() => lb.classList.add("is-open"));
    lbClose.focus({ preventScroll: true });
  };

  const closeLightbox = () => {
    if (!lbOpen) return;
    lbOpen = false;
    lb.classList.remove("is-open");
    document.body.classList.remove("is-locked");
    setTimeout(() => {
      if (lbOpen) return;
      lb.hidden = true;
      lbImg.removeAttribute("src");
      lbImg.removeAttribute("srcset");
      lbImg.style.transform = "";
    }, reduceMotion ? 0 : 250);
    if (lastFocus) lastFocus.focus({ preventScroll: true });
  };

  $$(".card__hit").forEach((btn) => btn.addEventListener("click", () => openLightbox(btn.closest(".card"))));
  lbPrev.addEventListener("click", () => show(index - 1));
  lbNext.addEventListener("click", () => show(index + 1));
  lbClose.addEventListener("click", closeLightbox);
  // Click outside the image closes.
  lb.addEventListener("click", (e) => {
    if (e.target === lb || e.target === lbStage) closeLightbox();
  });
  document.addEventListener("keydown", (e) => {
    if (!lbOpen) return;
    if (e.key === "Escape") closeLightbox();
    else if (e.key === "ArrowLeft" && gallery.length > 1) show(index - 1);
    else if (e.key === "ArrowRight" && gallery.length > 1) show(index + 1);
    else if (e.key === "Tab") {
      const focusable = $$("button:not([hidden])", lb);
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  // Touch: swipe left/right to navigate, swipe down to close.
  let touch = null;
  lbStage.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 1) { touch = null; return; }
    touch = { x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, dy: 0, axis: null };
  }, { passive: true });
  lbStage.addEventListener("touchmove", (e) => {
    if (!touch) return;
    touch.dx = e.touches[0].clientX - touch.x;
    touch.dy = e.touches[0].clientY - touch.y;
    if (!touch.axis && Math.hypot(touch.dx, touch.dy) > 8) touch.axis = Math.abs(touch.dx) > Math.abs(touch.dy) ? "x" : "y";
    lb.classList.add("is-dragging");
    if (touch.axis === "x" && gallery.length > 1) lbImg.style.transform = `translateX(${touch.dx}px)`;
    else if (touch.axis === "y" && touch.dy > 0) {
      lbImg.style.transform = `translateY(${touch.dy}px) scale(${1 - Math.min(touch.dy / 1500, 0.15)})`;
      lb.style.opacity = String(1 - Math.min(touch.dy / 600, 0.5));
    }
  }, { passive: true });
  const endTouch = () => {
    if (!touch) return;
    lb.classList.remove("is-dragging");
    lb.style.opacity = "";
    const { dx, dy, axis } = touch;
    touch = null;
    lbImg.style.transform = "";
    if (axis === "x" && Math.abs(dx) > 50 && gallery.length > 1) show(index + (dx < 0 ? 1 : -1));
    else if (axis === "y" && dy > 90) closeLightbox();
  };
  lbStage.addEventListener("touchend", endTouch);
  lbStage.addEventListener("touchcancel", endTouch);

  /* ---------- Hero slideshow ---------- */
  // The first photo is in the HTML. The others are preloaded after page load, then each new photo
  // is painted onto a canvas tile by tile (a pixel-grid dissolve) over the current one, and swapped in.
  const heroMedia = $("[data-hero-slides]");
  if (heroMedia) {
    // Resolves true once the photo is downloaded and decoded (false if it fails), so a transition
    // never waits mid-way. Every slide gets one, including the server-rendered first photo.
    const whenReady = (img) => (img ? img.decode().then(() => true, () => false) : Promise.resolve(false));
    const first = $(".hero__slide", heroMedia);
    first.ready = whenReady($("img", first));
    const slides = [first];
    const extra = JSON.parse(heroMedia.dataset.slides || "[]");
    const delay = Math.max(2, Number(heroMedia.dataset.interval) || 5) * 1000;
    const DURATION = 1000; // whole transition
    const TILE_FADE = 260; // each tile's own fade within it
    let active = first; // tracked by element, so removing a broken slide can't shift it
    let timer = 0;
    let running = false;
    let heroVisible = true;
    let canvas = null;

    const makeSlide = (data) => {
      const wrap = document.createElement("div");
      wrap.className = "hero__slide";
      const img = new Image();
      img.className = "hero__img";
      img.alt = data.alt;
      img.decoding = "async";
      img.setAttribute("fetchpriority", "low");
      img.sizes = "100vw";
      img.srcset = data.srcset;
      img.src = data.src;
      wrap.append(img);
      heroMedia.append(wrap);
      wrap.ready = whenReady(img);
      return wrap;
    };

    // Same crop as object-fit: cover; object-position: center.
    const coverRect = (img, w, h) => {
      const iw = img.naturalWidth, ih = img.naturalHeight;
      const scale = Math.max(w / iw, h / ih);
      const sw = w / scale, sh = h / scale;
      return [(iw - sw) / 2, (ih - sh) / 2, sw, sh];
    };

    const dissolve = (img) => new Promise((resolve) => {
      if (!canvas) {
        canvas = document.createElement("canvas");
        canvas.className = "hero__canvas";
        canvas.setAttribute("aria-hidden", "true");
        heroMedia.append(canvas);
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = heroMedia.clientWidth, h = heroMedia.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Larger, fewer tiles on small screens; a multiple of the site's 44px grid on wide ones.
      const size = w < 640 ? 66 : 88;
      const cols = Math.ceil(w / size), rows = Math.ceil(h / size);
      const [sx, sy, sw, sh] = coverRect(img, w, h);
      const kx = sw / w, ky = sh / h;
      const tiles = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          // Random order with a slight left-to-right drift, so it reads as a sweep of pixels.
          const start = (Math.random() * 0.75 + (c / cols) * 0.25) * (DURATION - TILE_FADE);
          tiles.push({ x: c * size, y: r * size, start, done: false });
        }
      }
      const accent = getComputedStyle(document.documentElement).getPropertyValue("--primary").trim() || "#d4ff3a";
      let t0 = 0;
      let left = tiles.length;
      const frame = (now) => {
        if (!t0) t0 = now;
        const t = now - t0;
        for (const tile of tiles) {
          if (tile.done || t < tile.start) continue;
          const a = Math.min(1, (t - tile.start) / TILE_FADE);
          // Only the tiles that are still changing are redrawn.
          ctx.clearRect(tile.x, tile.y, size, size);
          ctx.globalAlpha = a;
          ctx.drawImage(img, sx + tile.x * kx, sy + tile.y * ky, size * kx, size * ky, tile.x, tile.y, size, size);
          if (a < 1) {
            ctx.globalAlpha = (1 - a) * 0.55;
            ctx.strokeStyle = accent;
            ctx.lineWidth = 1;
            ctx.strokeRect(tile.x + 0.5, tile.y + 0.5, size - 1, size - 1);
          } else {
            tile.done = true;
            left--;
          }
        }
        ctx.globalAlpha = 1;
        if (left > 0) requestAnimationFrame(frame);
        else resolve();
      };
      requestAnimationFrame(frame);
    });

    // The next slide after the active one that loaded; broken ones are dropped from the rotation.
    const nextReady = async () => {
      while (slides.length > 1) {
        const candidate = slides[(slides.indexOf(active) + 1) % slides.length];
        if (await candidate.ready) return candidate;
        slides.splice(slides.indexOf(candidate), 1);
        candidate.remove();
      }
      return null;
    };

    // Exactly one slide is marked active at any time.
    const activate = (to) => {
      slides.forEach((slide) => slide.classList.toggle("is-active", slide === to));
      active = to;
    };

    const show = async (to) => {
      if (reduceMotion) {
        heroMedia.classList.add("is-fading");
        activate(to);
        await new Promise((r) => setTimeout(r, 1600));
      } else {
        heroMedia.classList.remove("is-fading");
        canvas && (canvas.hidden = false);
        await dissolve($("img", to));
        activate(to);
        // Clear the canvas once the new layer has painted underneath it.
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
        canvas.hidden = true;
      }
    };

    const schedule = () => {
      clearTimeout(timer);
      if (document.hidden || !heroVisible) return;
      timer = setTimeout(async () => {
        if (running || document.hidden || !heroVisible) return;
        running = true;
        let next = null;
        try {
          next = await nextReady();
          if (next) await show(next);
        } finally {
          running = false;
        }
        if (next) schedule(); // nothing left to rotate to: stop
      }, delay);
    };

    const start = () => {
      extra.forEach((data) => slides.push(makeSlide(data)));
      // Pause while the tab is hidden or the hero is scrolled out of view.
      document.addEventListener("visibilitychange", schedule);
      new IntersectionObserver(([entry]) => {
        heroVisible = entry.isIntersecting;
        schedule();
      }).observe(heroMedia);
    };
    // Other photos load only after the page has finished, so they never compete with the first one.
    const idle = () => (window.requestIdleCallback ? requestIdleCallback(start, { timeout: 2000 }) : setTimeout(start, 200));
    if (document.readyState === "complete") idle();
    else window.addEventListener("load", idle, { once: true });
  }

  /* ---------- Quote form (emailed by /api/quote) ---------- */
  const form = $("[data-quote-form]");
  // The quote section can be switched off in the CMS.
  if (form) {
    const success = $("[data-quote-success]");
    const fileInput = $("[data-upload-input]", form);
    const uploadText = $("[data-upload-text]", form);
    const errorBox = $("[data-form-error]", form);
    const submit = $("[data-submit]", form);
    const submitText = $("[data-submit-text]", form);
    const MAX_FILES = 5;
    const MAX_BYTES = 4 * 1024 * 1024; // Vercel functions accept at most 4.5 MB per request

    const updateUploadText = () => {
      const n = fileInput.files.length;
      uploadText.textContent = !n ? form.dataset.msgDefault
        : n === 1 ? form.dataset.msgOne
        : form.dataset.msgMany.replace("{count}", n);
    };
    fileInput.addEventListener("change", updateUploadText);

    // Downscale large photos in the browser so uploads stay under the size limit.
    const shrink = (file) => new Promise((resolve) => {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 900 * 1024) return resolve(file);
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.naturalWidth * scale);
        canvas.height = Math.round(img.naturalHeight * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob((blob) => {
          if (!blob || blob.size >= file.size) return resolve(file);
          resolve(new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }));
        }, "image/jpeg", 0.85);
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
      img.src = url;
    });

    const showSuccess = (name) => {
      const text = $("[data-success-text]", success);
      const first = (name || "").trim().split(/\s+/)[0];
      const template = text.dataset.template;
      // Without a name, drop "{name}" plus any comma/space before it: "Thanks {name}." → "Thanks."
      text.textContent = first ? template.replace("{name}", first) : template.replace(/[,\s]*\{name\}/, "").replace(/\s+([.!?,])/, "$1");
      form.hidden = true;
      success.hidden = false;
      success.focus({ preventScroll: true });
    };

    const setSending = (on) => {
      submit.disabled = on;
      submit.classList.toggle("is-sending", on);
      if (!submitText.dataset.idle) submitText.dataset.idle = submitText.textContent;
      submitText.textContent = on ? submitText.dataset.sending : submitText.dataset.idle;
    };

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      errorBox.hidden = true;
      // Plain-text summary of the multi-select so the notification email reads cleanly.
      $("[data-need-summary]", form).value = $$("[data-need-group] input:checked", form).map((i) => i.value).join(", ");
      const data = new FormData(form);
      const files = [...fileInput.files].slice(0, MAX_FILES);
      for (let i = 1; i <= MAX_FILES; i++) data.delete(`photo_${i}`);
      setSending(true);
      try {
        const prepared = await Promise.all(files.map(shrink));
        if (prepared.reduce((sum, f) => sum + f.size, 0) > MAX_BYTES) {
          throw new Error(form.dataset.msgTooLarge);
        }
        prepared.forEach((file, i) => data.append(`photo_${i + 1}`, file, file.name));
        const res = await fetch(form.action, { method: "POST", body: data, headers: { Accept: "application/json" } });
        if (!res.ok) throw new Error();
        const name = data.get("name");
        form.reset();
        updateUploadText();
        showSuccess(name);
      } catch (err) {
        errorBox.textContent = (err && err.message) || errorBox.dataset.message;
        errorBox.hidden = false;
      } finally {
        setSending(false);
      }
    });
    errorBox.dataset.message = $("[data-quote]").dataset.error || "";

    $("[data-quote-again]").addEventListener("click", () => {
      success.hidden = true;
      form.hidden = false;
      $("input[name=name]", form).focus();
    });

    // Fallback when the form was submitted without JavaScript.
    if (new URLSearchParams(location.search).has("sent")) {
      showSuccess("");
      history.replaceState(null, "", location.pathname + "#quote");
    }
  }
})();
