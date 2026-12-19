/* ==========================================================================
   Silver Cloud — storefront interactions
   Catalog filtering, quick view, bespoke studio, bag, wishlist, checkout.
   ========================================================================== */
(function () {
  "use strict";
  document.documentElement.classList.add("js");

  const D = window.SC_DATA;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const money = (n) => "$" + Math.round(n).toLocaleString("en-US");
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const byId = (id) => D.products.find((p) => p.id === id);
  const imgFor = (p) => "assets/images/" + p.id + ".svg";
  const metalName = (k) => (D.metals[k] ? D.metals[k].name : k);
  const catName = (k) => (D.categories.find((c) => c.id === k) || {}).name || k;

  /* ---------------- persistence ---------------- */
  const store = {
    get(key, fallback) { try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage unavailable */ } }
  };
  const state = {
    bag: store.get("sc_bag", []),
    wishlist: store.get("sc_wishlist", []),
    filters: { category: "all", occasions: [], metals: [], price: "all", q: "", badge: null },
    sort: "featured"
  };
  const saveBag = () => { store.set("sc_bag", state.bag); renderCounts(); };
  const saveWish = () => { store.set("sc_wishlist", state.wishlist); renderCounts(); };

  /* ---------------- toast ---------------- */
  let toastTimer;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("is-visible"), 2600);
  }

  /* ---------------- overlay helpers ---------------- */
  let lastFocus = null;
  function lockScroll(on) { document.body.classList.toggle("is-locked", on); }
  function openModal(modal) {
    lastFocus = document.activeElement;
    modal.hidden = false;
    lockScroll(true);
    const focusable = modal.querySelector("input, button:not([data-close]), select");
    setTimeout(() => (modal.querySelector(".modal__close") || focusable) && modal.querySelector(".modal__close").focus(), 30);
  }
  function closeModal(modal) {
    modal.hidden = true;
    if (!$$(".modal").some((m) => !m.hidden) && !$(".drawer.is-open")) lockScroll(false);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  $$(".modal").forEach((m) => m.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) closeModal(m); }));

  function openDrawer(drawer) {
    lastFocus = document.activeElement;
    $$(".drawer").forEach((d) => { d.classList.remove("is-open"); d.setAttribute("aria-hidden", "true"); });
    $("#drawerBackdrop").hidden = false;
    drawer.classList.add("is-open");
    drawer.setAttribute("aria-hidden", "false");
    lockScroll(true);
  }
  function closeDrawers() {
    $$(".drawer").forEach((d) => { d.classList.remove("is-open"); d.setAttribute("aria-hidden", "true"); });
    $("#drawerBackdrop").hidden = true;
    $("#mobileNav").classList.remove("is-open");
    $("#mobileNav").setAttribute("aria-hidden", "true");
    $("#menuToggle").setAttribute("aria-expanded", "false");
    if (!$$(".modal").some((m) => !m.hidden)) lockScroll(false);
  }
  $("#drawerBackdrop").addEventListener("click", closeDrawers);
  $$("[data-close-drawer]").forEach((b) => b.addEventListener("click", closeDrawers));
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const openM = $$(".modal").filter((m) => !m.hidden).pop();
    if (openM) closeModal(openM);
    else closeDrawers();
    closeSearch();
  });

  /* ---------------- header ---------------- */
  const header = $("#header");
  window.addEventListener("scroll", () => header.classList.toggle("is-scrolled", window.scrollY > 10), { passive: true });

  const mobileNav = $("#mobileNav");
  $("#menuToggle").addEventListener("click", () => {
    $("#drawerBackdrop").hidden = false;
    mobileNav.classList.add("is-open");
    mobileNav.setAttribute("aria-hidden", "false");
    $("#menuToggle").setAttribute("aria-expanded", "true");
    lockScroll(true);
  });
  $("#menuClose").addEventListener("click", closeDrawers);
  $$("#mobileNav a").forEach((a) => a.addEventListener("click", () => closeDrawers()));

  // Search
  const searchPanel = $("#searchPanel");
  const searchInput = $("#searchInput");
  function openSearch() {
    searchPanel.hidden = false;
    $("#searchToggle").setAttribute("aria-expanded", "true");
    searchInput.value = state.filters.q;
    setTimeout(() => searchInput.focus(), 30);
  }
  function closeSearch() { searchPanel.hidden = true; $("#searchToggle").setAttribute("aria-expanded", "false"); }
  $("#searchToggle").addEventListener("click", () => (searchPanel.hidden ? openSearch() : closeSearch()));
  $("#searchClose").addEventListener("click", closeSearch);
  searchInput.addEventListener("input", () => {
    state.filters.q = searchInput.value.trim();
    renderCatalog();
  });
  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { closeSearch(); $("#collection").scrollIntoView(); }
  });
  $$("[data-search-hint]").forEach((b) => b.addEventListener("click", () => {
    searchInput.value = b.dataset.searchHint;
    state.filters.q = b.dataset.searchHint;
    renderCatalog();
    $("#collection").scrollIntoView();
  }));

  $("#bagToggle").addEventListener("click", () => { renderBag(); openDrawer($("#bagDrawer")); });
  $("#wishlistToggle").addEventListener("click", () => { renderWishlist(); openDrawer($("#wishlistDrawer")); });

  // Concierge
  $$("[data-open='concierge']").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); openModal($("#conciergeModal")); }));

  // Nav / footer links that apply filters
  document.addEventListener("click", (e) => {
    const link = e.target.closest("[data-filter-category], [data-filter-metal], [data-filter-occasion], [data-filter-badge]");
    if (!link || link.closest(".card")) return;
    const f = state.filters;
    f.category = "all"; f.occasions = []; f.metals = []; f.price = "all"; f.q = ""; f.badge = null;
    if (link.dataset.filterCategory) f.category = link.dataset.filterCategory;
    if (link.dataset.filterMetal) f.metals = [link.dataset.filterMetal];
    if (link.dataset.filterOccasion) f.occasions = [link.dataset.filterOccasion];
    if (link.dataset.filterBadge) f.badge = link.dataset.filterBadge;
    if (f.metals.length || f.badge) { $("#filterPanel").hidden = false; $("#filterToggle").setAttribute("aria-expanded", "true"); }
    renderCatalog();
  });

  /* ---------------- occasions ---------------- */
  function renderOccasions() {
    $("#occasionStrip").innerHTML = D.occasions.map((o, i) =>
      '<button class="occasion-card" data-occasion="' + o.id + '" aria-pressed="false">' +
      '<img src="assets/images/occasion-' + o.id + '.svg" alt="" loading="lazy" width="800" height="800" />' +
      '<span class="occasion-card__body"><span>0' + (i + 1) + '</span><strong>' + esc(o.name) + '</strong><small>' + esc(o.note) + '</small></span>' +
      '</button>').join("");
    $("#megaOccasions").innerHTML = '<p class="mega__title">Shop by Occasion</p>' + D.occasions.map((o) =>
      '<a href="#collection" data-filter-occasion="' + o.id + '">' + esc(o.name) + '</a>').join("");
    $$(".occasion-card").forEach((c) => c.addEventListener("click", () => {
      const id = c.dataset.occasion;
      const f = state.filters;
      const active = f.occasions.length === 1 && f.occasions[0] === id;
      f.occasions = active ? [] : [id];
      f.category = "all"; f.badge = null;
      renderCatalog();
      $("#collection").scrollIntoView();
    }));
  }

  /* ---------------- filters UI ---------------- */
  const PRICE_BANDS = [
    { id: "all", name: "Any price" },
    { id: "u3", name: "Under $3,000", test: (p) => p.price < 3000 },
    { id: "3to6", name: "$3,000 – $6,000", test: (p) => p.price >= 3000 && p.price <= 6000 },
    { id: "6to12", name: "$6,000 – $12,000", test: (p) => p.price > 6000 && p.price <= 12000 },
    { id: "o12", name: "$12,000+", test: (p) => p.price > 12000 }
  ];
  function swatchStyle(k) { const s = D.metals[k].swatch; return 'style="--s1:' + s[0] + ';--s2:' + s[1] + ';--s3:' + s[2] + '"'; }

  function buildFilterControls() {
    $("#categoryChips").innerHTML = D.categories.map((c) => '<button class="chip" data-cat="' + c.id + '">' + esc(c.name) + '</button>').join("");
    $$("#categoryChips .chip").forEach((b) => b.addEventListener("click", () => { state.filters.category = b.dataset.cat; state.filters.badge = null; renderCatalog(); }));
    $("#occasionFilters").innerHTML = D.occasions.map((o) => '<button class="opt-pill" data-occ="' + o.id + '">' + esc(o.name) + '</button>').join("");
    $("#metalFilters").innerHTML = Object.keys(D.metals).map((k) => '<button class="opt-pill" data-metal="' + k + '"><i class="swatch" ' + swatchStyle(k) + '></i>' + esc(metalName(k)) + '</button>').join("");
    $("#priceFilters").innerHTML = PRICE_BANDS.map((b) => '<button class="opt-pill" data-price="' + b.id + '">' + esc(b.name) + '</button>').join("");
    $$("#occasionFilters .opt-pill").forEach((b) => b.addEventListener("click", () => toggleIn("occasions", b.dataset.occ)));
    $$("#metalFilters .opt-pill").forEach((b) => b.addEventListener("click", () => toggleIn("metals", b.dataset.metal)));
    $$("#priceFilters .opt-pill").forEach((b) => b.addEventListener("click", () => { state.filters.price = b.dataset.price; renderCatalog(); }));
    $("#filterToggle").addEventListener("click", () => {
      const p = $("#filterPanel");
      p.hidden = !p.hidden;
      $("#filterToggle").setAttribute("aria-expanded", String(!p.hidden));
    });
    $("#sortSelect").addEventListener("change", (e) => { state.sort = e.target.value; renderCatalog(); });
    $("#clearFilters").addEventListener("click", resetFilters);
    $("#emptyClear").addEventListener("click", resetFilters);
  }
  function toggleIn(key, value) {
    const arr = state.filters[key];
    const i = arr.indexOf(value);
    if (i >= 0) arr.splice(i, 1); else arr.push(value);
    renderCatalog();
  }
  function resetFilters() {
    state.filters = { category: "all", occasions: [], metals: [], price: "all", q: "", badge: null };
    searchInput.value = "";
    renderCatalog();
  }

  function filtered() {
    const f = state.filters;
    let list = D.products.filter((p) => {
      if (f.category === "high-jewelry") { if (p.category !== "high-jewelry" && p.price < 9000) return false; }
      else if (f.category !== "all" && p.category !== f.category && !(p.type + "s" === f.category)) return false;
      if (f.occasions.length && !f.occasions.some((o) => p.occasions.includes(o))) return false;
      if (f.metals.length && !f.metals.includes(p.metal)) return false;
      if (f.badge && p.badge !== f.badge) return false;
      const band = PRICE_BANDS.find((b) => b.id === f.price);
      if (band && band.test && !band.test(p)) return false;
      if (f.q) {
        const hay = [p.name, p.desc, p.specs, p.stone, metalName(p.metal), catName(p.category), p.badge, p.occasions.join(" ")].join(" ").toLowerCase();
        if (!f.q.toLowerCase().split(/\s+/).every((w) => hay.includes(w))) return false;
      }
      return true;
    });
    const sorters = {
      featured: (a, b) => a.featured - b.featured,
      "price-asc": (a, b) => a.price - b.price,
      "price-desc": (a, b) => b.price - a.price,
      newest: (a, b) => b.added.localeCompare(a.added)
    };
    return list.sort(sorters[state.sort] || sorters.featured);
  }

  function renderCatalog() {
    const f = state.filters;
    const list = filtered();
    $("#productGrid").innerHTML = list.map((p) => {
      const wished = state.wishlist.includes(p.id);
      return '<article class="card" data-id="' + p.id + '">' +
        '<div class="card__media">' +
        '<img src="' + imgFor(p) + '" alt="' + esc(p.name) + ' — ' + esc(p.specs) + '" loading="lazy" width="800" height="800" />' +
        '<span class="badge">' + esc(p.badge) + '</span>' +
        '<button class="icon-btn card__wish' + (wished ? " is-wished" : "") + '" data-wish="' + p.id + '" aria-pressed="' + wished + '" aria-label="' + (wished ? "Remove from" : "Save to") + ' wishlist: ' + esc(p.name) + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.4 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10Z"/></svg></button>' +
        '<button class="card__quick" data-quick="' + p.id + '">Quick View</button>' +
        '</div>' +
        '<div class="card__body">' +
        '<span class="card__cat">' + esc(catName(p.category)) + '</span>' +
        '<h3 class="card__name"><button data-quick="' + p.id + '">' + esc(p.name) + '</button></h3>' +
        '<p class="card__specs">' + esc(p.specs) + '</p>' +
        '<div class="card__foot"><span class="card__price">' + money(p.price) + '</span><span class="card__metal"><i class="swatch" ' + swatchStyle(p.metal) + '></i>' + esc(metalName(p.metal)) + '</span></div>' +
        '</div></article>';
    }).join("");
    $("#emptyState").hidden = list.length > 0;
    $("#productGrid").hidden = list.length === 0;
    $("#resultsCount").textContent = list.length + (list.length === 1 ? " piece" : " pieces") + (f.q ? ' for “' + f.q + '”' : "");

    // sync controls
    $$("#categoryChips .chip").forEach((b) => b.classList.toggle("is-active", b.dataset.cat === f.category));
    $$("#occasionFilters .opt-pill").forEach((b) => b.classList.toggle("is-active", f.occasions.includes(b.dataset.occ)));
    $$("#metalFilters .opt-pill").forEach((b) => b.classList.toggle("is-active", f.metals.includes(b.dataset.metal)));
    $$("#priceFilters .opt-pill").forEach((b) => b.classList.toggle("is-active", b.dataset.price === f.price));
    $$(".occasion-card").forEach((c) => {
      const on = f.occasions.includes(c.dataset.occasion);
      c.classList.toggle("is-active", on);
      c.setAttribute("aria-pressed", String(on));
    });
    const activeCount = f.occasions.length + f.metals.length + (f.price !== "all" ? 1 : 0) + (f.badge ? 1 : 0);
    const pill = $("#activeFilterCount");
    pill.hidden = activeCount === 0;
    pill.textContent = activeCount;

    const tags = [];
    if (f.category !== "all") tags.push(["category", catName(f.category)]);
    f.occasions.forEach((o) => tags.push(["occ:" + o, (D.occasions.find((x) => x.id === o) || {}).name]));
    f.metals.forEach((m) => tags.push(["metal:" + m, metalName(m)]));
    if (f.price !== "all") tags.push(["price", (PRICE_BANDS.find((b) => b.id === f.price) || {}).name]);
    if (f.badge) tags.push(["badge", f.badge]);
    if (f.q) tags.push(["q", '“' + f.q + '”']);
    $("#activeTags").innerHTML = tags.map(([k, label]) => '<span class="tag">' + esc(label) + '<button data-remove-tag="' + k + '" aria-label="Remove filter ' + esc(label) + '">×</button></span>').join("") +
      (tags.length ? '<button class="link-btn" data-remove-tag="all">Clear</button>' : "");
  }

  $("#activeTags").addEventListener("click", (e) => {
    const b = e.target.closest("[data-remove-tag]");
    if (!b) return;
    const k = b.dataset.removeTag;
    const f = state.filters;
    if (k === "all") return resetFilters();
    if (k === "category") f.category = "all";
    else if (k.startsWith("occ:")) f.occasions = f.occasions.filter((o) => o !== k.slice(4));
    else if (k.startsWith("metal:")) f.metals = f.metals.filter((m) => m !== k.slice(6));
    else if (k === "price") f.price = "all";
    else if (k === "badge") f.badge = null;
    else if (k === "q") { f.q = ""; searchInput.value = ""; }
    renderCatalog();
  });

  $("#productGrid").addEventListener("click", (e) => {
    const q = e.target.closest("[data-quick]");
    if (q) return openQuickView(q.dataset.quick);
    const w = e.target.closest("[data-wish]");
    if (w) { toggleWish(w.dataset.wish); }
    const media = e.target.closest(".card__media img");
    if (media) openQuickView(media.closest(".card").dataset.id);
  });

  /* ---------------- wishlist ---------------- */
  function toggleWish(id) {
    const i = state.wishlist.indexOf(id);
    if (i >= 0) { state.wishlist.splice(i, 1); toast("Removed from your wishlist"); }
    else { state.wishlist.push(id); toast("Saved to your wishlist"); }
    saveWish();
    renderCatalog();
    renderWishlist();
    syncQvWish();
  }

  /* ---------------- bag ---------------- */
  function addToBag(item) {
    const key = [item.id, item.metal || "", item.size || "", item.engraving || "", item.custom ? JSON.stringify(item.custom) : ""].join("|");
    const existing = state.bag.find((b) => b.key === key);
    if (existing) existing.qty += item.qty || 1;
    else state.bag.push(Object.assign({ qty: 1 }, item, { key }));
    saveBag();
    renderBag();
  }
  const bagSubtotal = () => state.bag.reduce((s, b) => s + b.price * b.qty, 0);
  const bagQty = () => state.bag.reduce((s, b) => s + b.qty, 0);

  function renderCounts() {
    const bc = $("#bagCount"), wc = $("#wishlistCount");
    bc.hidden = bagQty() === 0; bc.textContent = bagQty();
    wc.hidden = state.wishlist.length === 0; wc.textContent = state.wishlist.length;
    $("#bagToggle").setAttribute("aria-label", "Open shopping bag, " + bagQty() + " items");
    $("#wishlistToggle").setAttribute("aria-label", "Open wishlist, " + state.wishlist.length + " items");
  }

  function lineImage(b) { return b.image || (byId(b.id) ? imgFor(byId(b.id)) : "assets/images/lunaria-solitaire.svg"); }

  function renderBag() {
    const body = $("#bagItems");
    $("#bagHeadCount").textContent = bagQty() ? "(" + bagQty() + ")" : "";
    if (!state.bag.length) {
      body.innerHTML = '<div class="drawer-empty"><p class="eyebrow">Your bag is empty</p><h3>Begin your collection</h3><p>Explore the maison or design a one-of-one piece in the Custom Studio.</p><button class="btn btn--dark" data-close-drawer>Continue Browsing</button></div>';
      $("#bagFoot").hidden = true;
    } else {
      $("#bagFoot").hidden = false;
      body.innerHTML = state.bag.map((b) =>
        '<div class="line" data-key="' + esc(b.key) + '">' +
        '<img src="' + lineImage(b) + '" alt="" />' +
        '<div class="line__info"><span class="line__name">' + esc(b.name) + '</span>' +
        '<span class="line__meta">' + esc([b.metal ? metalName(b.metal) : "", b.size || "", b.detail || ""].filter(Boolean).join(" · ")) + '</span>' +
        (b.engraving ? '<span class="line__engrave">Engraved: “' + esc(b.engraving) + '”</span>' : "") +
        '<div class="line__row"><div class="qty qty--sm"><button data-qty="-1" aria-label="Decrease quantity">−</button><span>' + b.qty + '</span><button data-qty="1" aria-label="Increase quantity">+</button></div>' +
        '<span class="line__price">' + money(b.price * b.qty) + '</span></div>' +
        '<button class="line__remove" data-remove>Remove</button>' +
        '</div></div>').join("");
      $("#bagSubtotal").textContent = money(bagSubtotal());
    }
  }
  $("#bagItems").addEventListener("click", (e) => {
    if (e.target.closest("[data-close-drawer]")) return closeDrawers();
    const line = e.target.closest(".line");
    if (!line) return;
    const item = state.bag.find((b) => b.key === line.dataset.key);
    if (!item) return;
    const q = e.target.closest("[data-qty]");
    if (q) { item.qty += Number(q.dataset.qty); if (item.qty <= 0) state.bag = state.bag.filter((b) => b !== item); }
    if (e.target.closest("[data-remove]")) state.bag = state.bag.filter((b) => b !== item);
    saveBag(); renderBag();
  });

  function renderWishlist() {
    const body = $("#wishlistItems");
    $("#wishHeadCount").textContent = state.wishlist.length ? "(" + state.wishlist.length + ")" : "";
    const items = state.wishlist.map(byId).filter(Boolean);
    if (!items.length) {
      body.innerHTML = '<div class="drawer-empty"><p class="eyebrow">Your wishlist is empty</p><h3>Save the pieces you love</h3><p>Tap the heart on any creation to keep it here.</p></div>';
      return;
    }
    body.innerHTML = items.map((p) =>
      '<div class="line" data-id="' + p.id + '"><img src="' + imgFor(p) + '" alt="" />' +
      '<div class="line__info"><span class="line__name">' + esc(p.name) + '</span><span class="line__meta">' + esc(metalName(p.metal)) + ' · ' + esc(p.stone) + '</span>' +
      '<div class="line__row"><button class="btn btn--dark btn--sm" data-wish-view>View &amp; Add</button><span class="line__price">' + money(p.price) + '</span></div>' +
      '<button class="line__remove" data-wish-remove>Remove</button></div></div>').join("");
  }
  $("#wishlistItems").addEventListener("click", (e) => {
    const line = e.target.closest(".line");
    if (!line) return;
    if (e.target.closest("[data-wish-remove]")) toggleWish(line.dataset.id);
    if (e.target.closest("[data-wish-view]")) { closeDrawers(); openQuickView(line.dataset.id); }
  });

  /* ---------------- quick view ---------------- */
  const RING_SIZES = ["4", "4.5", "5", "5.5", "6", "6.5", "7", "7.5", "8"];
  const CHAIN_LENGTHS = ['16" choker', '18" princess', '20" matinee', '24" opera'];
  const WRIST_SIZES = ["Small · 15 cm", "Medium · 17 cm", "Large · 19 cm"];
  const qv = { product: null, metal: null, size: "", engraving: "", qty: 1 };

  function qvPrice() {
    const p = qv.product;
    return Math.max(950, p.price + (D.metals[qv.metal].add - D.metals[p.metal].add));
  }
  function syncQvWish() {
    if (!qv.product) return;
    const on = state.wishlist.includes(qv.product.id);
    $("#qvWish").setAttribute("aria-pressed", String(on));
    $("#qvWish").classList.toggle("is-wished", on);
  }
  function updateQvPrice() { $("#qvPrice").textContent = money(qvPrice()); }

  function openQuickView(id) {
    const p = byId(id);
    if (!p) return;
    Object.assign(qv, { product: p, metal: p.metal, size: "", engraving: "", qty: 1 });
    $("#qvImage").src = imgFor(p);
    $("#qvImage").alt = p.name + " — " + p.specs;
    $("#qvBadge").textContent = p.badge;
    $("#qvCategory").textContent = catName(p.category) + " · " + p.occasions.map((o) => (D.occasions.find((x) => x.id === o) || {}).name).join(" · ");
    $("#qvTitle").textContent = p.name;
    $("#qvDesc").textContent = p.desc;
    $("#qvSpecs").innerHTML = [["Stone", p.stone], ["Carat / Size", p.carat], ["Weight", p.weight]].map(([k, v]) => "<div><dt>" + k + "</dt><dd>" + esc(v) + "</dd></div>").join("");
    $("#qvMetals").innerHTML = Object.keys(D.metals).map((k) => '<button class="swatch-btn' + (k === p.metal ? " is-active" : "") + '" data-metal="' + k + '" aria-pressed="' + (k === p.metal) + '"><i class="swatch" ' + swatchStyle(k) + '></i>' + esc(metalName(k)) + '</button>').join("");
    const sizeWrap = $("#qvSizeWrap");
    const sizes = p.sizes === "ring" ? RING_SIZES : p.sizes === "chain" ? CHAIN_LENGTHS : p.sizes === "wrist" ? WRIST_SIZES : null;
    sizeWrap.hidden = !sizes;
    if (sizes) {
      $("#qvSizeLabel").textContent = p.sizes === "ring" ? "Ring size (US)" : p.sizes === "chain" ? "Chain length" : "Wrist size";
      $("#qvSize").innerHTML = sizes.map((s, i) => '<option' + ((p.sizes === "ring" ? s === "6" : i === 1) ? " selected" : "") + '>' + esc(p.sizes === "ring" ? "US " + s : s) + '</option>').join("");
      qv.size = $("#qvSize").value;
    }
    $("#qvEngrave").value = "";
    $("#qvEngraveCount").textContent = "0";
    updateEngravePreview();
    $("#qvQty").textContent = "1";
    updateQvPrice();
    syncQvWish();
    openModal($("#quickView"));
  }
  function updateEngravePreview() {
    const box = $("#qvEngravePreview");
    box.classList.toggle("is-empty", !qv.engraving);
    $("em", box).textContent = qv.engraving || "Nothing engraved yet";
  }
  $("#qvMetals").addEventListener("click", (e) => {
    const b = e.target.closest("[data-metal]");
    if (!b) return;
    qv.metal = b.dataset.metal;
    $$("#qvMetals .swatch-btn").forEach((x) => { x.classList.toggle("is-active", x === b); x.setAttribute("aria-pressed", String(x === b)); });
    updateQvPrice();
  });
  $("#qvSize").addEventListener("change", (e) => { qv.size = e.target.value; });
  $("#qvEngrave").addEventListener("input", (e) => {
    qv.engraving = e.target.value.trim();
    $("#qvEngraveCount").textContent = e.target.value.length;
    updateEngravePreview();
  });
  $("#qvMinus").addEventListener("click", () => { qv.qty = Math.max(1, qv.qty - 1); $("#qvQty").textContent = qv.qty; });
  $("#qvPlus").addEventListener("click", () => { qv.qty = Math.min(9, qv.qty + 1); $("#qvQty").textContent = qv.qty; });
  $("#qvWish").addEventListener("click", () => qv.product && toggleWish(qv.product.id));
  $("#qvAdd").addEventListener("click", () => {
    const p = qv.product;
    addToBag({ id: p.id, name: p.name, price: qvPrice(), metal: qv.metal, size: p.sizes ? qv.size : "", engraving: qv.engraving, qty: qv.qty, image: imgFor(p) });
    closeModal($("#quickView"));
    toast(p.name + " added to your bag");
    renderBag();
    openDrawer($("#bagDrawer"));
  });

  /* ---------------- bespoke studio ---------------- */
  const SILHOUETTES = {
    ring: { name: "Solitaire Ring", base: 2400, days: [14, 21], icon: '<svg viewBox="0 0 40 40"><circle cx="20" cy="25" r="11"/><path d="M14 12 17 6h6l3 6-6 5Z"/></svg>' },
    pendant: { name: "Halo Pendant", base: 2900, days: [14, 21], icon: '<svg viewBox="0 0 40 40"><path d="M8 4c0 12 5 16 12 16s12-4 12-16"/><circle cx="20" cy="27" r="7"/><circle cx="20" cy="27" r="3.5"/></svg>' },
    cuff: { name: "Celestial Cuff", base: 3400, days: [21, 28], icon: '<svg viewBox="0 0 40 40"><path d="M11 33C3 22 10 7 20 7s17 15 9 26"/><path d="M11 33c2-2 3-4 3-6M29 33c-2-2-3-4-3-6"/></svg>' },
    earrings: { name: "Drop Earrings", base: 3800, days: [21, 28], icon: '<svg viewBox="0 0 40 40"><path d="M12 5c3 0 3 5 0 6v4M28 5c3 0 3 5 0 6v4"/><path d="M12 16c-5 6-5 14 0 18 5-4 5-12 0-18ZM28 16c-5 6-5 14 0 18 5-4 5-12 0-18Z"/></svg>' }
  };
  const STUDIO_METALS = { platinum: 1800, white: 1200, champagne: 1300, sterling: 0 };
  const STUDIO_GEMS = { moonstone: 600, diamond: 4200, sapphire: 2600, pearl: 900, emerald: 3800 };
  const FINISHES = { polished: { name: "Mirror Polished", add: 0 }, brushed: { name: "Satin Brushed", add: 120 }, pave: { name: "Diamond Pavé", add: 1450 } };
  const studio = { silhouette: "ring", metal: "platinum", gem: "moonstone", finish: "polished", inscription: "" };

  function studioPrice() {
    return SILHOUETTES[studio.silhouette].base + STUDIO_METALS[studio.metal] + STUDIO_GEMS[studio.gem] + FINISHES[studio.finish].add + (studio.inscription ? 0 : 0);
  }
  function buildStudio() {
    $("[data-option='silhouette']").innerHTML = Object.keys(SILHOUETTES).map((k) => '<button class="option" data-val="' + k + '"><span class="option__icon">' + SILHOUETTES[k].icon + '</span><span class="option__name">' + SILHOUETTES[k].name + '</span><span class="option__price">from ' + money(SILHOUETTES[k].base) + '</span></button>').join("");
    $("[data-option='metal']").innerHTML = Object.keys(D.metals).map((k) => '<button class="option" data-val="' + k + '"><span class="option__swatch" ' + swatchStyle(k).replace('style="', 'style="background:linear-gradient(135deg,var(--s1),var(--s2) 55%,var(--s3));') + '></span><span class="option__name">' + esc(metalName(k)) + '</span><span class="option__price">' + (STUDIO_METALS[k] ? "+ " + money(STUDIO_METALS[k]) : "Included") + '</span></button>').join("");
    $("[data-option='gem']").innerHTML = Object.keys(D.gems).map((k) => '<button class="option" data-val="' + k + '"><span class="option__swatch" style="background:radial-gradient(circle at 35% 30%, #fff, ' + D.gems[k].color + ' 55%, rgba(0,0,0,.35))"></span><span class="option__name">' + esc(D.gems[k].name) + '</span><span class="option__price">+ ' + money(STUDIO_GEMS[k]) + '</span></button>').join("");
    $("[data-option='finish']").innerHTML = Object.keys(FINISHES).map((k) => '<button class="option" data-val="' + k + '"><span class="option__name">' + FINISHES[k].name + '</span><span class="option__price">' + (FINISHES[k].add ? "+ " + money(FINISHES[k].add) : "Included") + '</span></button>').join("");
    $$("#studioSteps [data-option]").forEach((group) => group.addEventListener("click", (e) => {
      const b = e.target.closest(".option");
      if (!b) return;
      studio[group.dataset.option] = b.dataset.val;
      renderStudio();
    }));
    $("#studioInscription").addEventListener("input", (e) => {
      studio.inscription = e.target.value.trim();
      $("#studioInscriptionCount").textContent = e.target.value.length;
      renderStudio(true);
    });
    $("#studioAdd").addEventListener("click", () => {
      const s = SILHOUETTES[studio.silhouette];
      const imageData = window.SCArt.render(studio.silhouette, studio.metal, studio.gem);
      addToBag({
        id: "bespoke-" + Date.now(),
        custom: Object.assign({}, studio),
        name: "Bespoke " + s.name,
        price: studioPrice(),
        metal: studio.metal,
        detail: D.gems[studio.gem].name + " · " + FINISHES[studio.finish].name,
        engraving: studio.inscription,
        image: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(imageData)
      });
      toast("Your bespoke creation has been added to your bag");
      renderBag();
      openDrawer($("#bagDrawer"));
    });
  }
  function renderStudio(keepPreview) {
    $$("#studioSteps [data-option]").forEach((group) => $$(".option", group).forEach((b) => {
      const on = studio[group.dataset.option] === b.dataset.val;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", String(on));
    }));
    const s = SILHOUETTES[studio.silhouette];
    $("[data-value-for='silhouette']").textContent = s.name;
    $("[data-value-for='metal']").textContent = metalName(studio.metal);
    $("[data-value-for='gem']").textContent = D.gems[studio.gem].name;
    $("[data-value-for='finish']").textContent = FINISHES[studio.finish].name;
    $("[data-value-for='inscription']").textContent = studio.inscription ? "“" + studio.inscription + "”" : "Optional";
    $("#studioName").textContent = "The " + s.name;
    $("#studioSpec").textContent = metalName(studio.metal) + " · " + D.gems[studio.gem].name + " · " + FINISHES[studio.finish].name;
    const eng = $("#studioEngrave");
    eng.hidden = !studio.inscription;
    eng.textContent = studio.inscription ? "Inscribed: “" + studio.inscription + "”" : "";
    $("#studioPrice").textContent = money(studioPrice());
    const extra = (studio.gem === "diamond" || studio.gem === "emerald" ? 7 : 0) + (studio.finish === "pave" ? 5 : 0);
    $("#studioTimeline").textContent = (s.days[0] + extra) + "–" + (s.days[1] + extra) + " days";
    if (!keepPreview) {
      const stage = $("#studioStage");
      stage.classList.add("is-changing");
      stage.innerHTML = window.SCArt.render(studio.silhouette, studio.metal, studio.gem, { label: "Bespoke " + s.name + " in " + metalName(studio.metal) + " with " + D.gems[studio.gem].name });
      requestAnimationFrame(() => stage.classList.remove("is-changing"));
    }
  }

  /* ---------------- registry ---------------- */
  $("#registryForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const form = e.target;
    const name = form.name.value.trim();
    const email = form.email.value.trim();
    const msg = $("#registryMsg");
    form.name.closest(".field").classList.toggle("is-invalid", !name);
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    form.email.closest(".field").classList.toggle("is-invalid", !emailOk);
    if (!name || !emailOk) { msg.textContent = "Please share your name and a valid email address."; return; }
    msg.textContent = "";
    form.hidden = true;
    $("#registrySuccess").hidden = false;
    $("#registrySuccessText").textContent = "Thank you, " + name + ". Your invitation is on its way to " + email + "." + (form.appointment.checked ? " Your concierge will contact you to arrange a private appointment." : "");
  });

  /* ---------------- checkout ---------------- */
  const checkout = { step: 1, date: null, method: "vault" };
  const DELIVERY_FEES = { vault: 0, salon: 0, whiteglove: 250 };
  const METHOD_NAMES = { vault: "Armored Vault Delivery", salon: "Salon Collection", whiteglove: "White-Glove Presentation" };

  const localISO = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  function buildDates() {
    const days = [];
    const start = new Date();
    start.setDate(start.getDate() + 1);
    for (let i = 0; i < 7; i++) { const d = new Date(start); d.setDate(start.getDate() + i); days.push(d); }
    checkout.date = localISO(days[0]);
    $("#datePicker").innerHTML = days.map((d, i) => {
      const iso = localISO(d);
      return '<button type="button" class="date-btn' + (i === 0 ? " is-active" : "") + '" role="radio" aria-checked="' + (i === 0) + '" data-date="' + iso + '">' +
        '<small>' + d.toLocaleDateString("en-US", { weekday: "short" }) + '</small><strong>' + d.getDate() + '</strong><em>' + (i === 0 ? "Next day" : d.toLocaleDateString("en-US", { month: "short" })) + '</em></button>';
    }).join("");
  }
  $("#datePicker").addEventListener("click", (e) => {
    const b = e.target.closest("[data-date]");
    if (!b) return;
    checkout.date = b.dataset.date;
    $$("#datePicker .date-btn").forEach((x) => { x.classList.toggle("is-active", x === b); x.setAttribute("aria-checked", String(x === b)); });
  });
  const prettyDate = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

  function deliveryFee() {
    const m = $("#checkoutForm").elements.method.value;
    return DELIVERY_FEES[m] || 0;
  }
  function renderCheckoutSummary() {
    $("#checkoutItems").innerHTML = state.bag.map((b) =>
      '<div class="line"><img src="' + lineImage(b) + '" alt="" /><div class="line__info"><span class="line__name">' + esc(b.name) + (b.qty > 1 ? " × " + b.qty : "") + '</span>' +
      '<span class="line__meta">' + esc([b.metal ? metalName(b.metal) : "", b.size || ""].filter(Boolean).join(" · ")) + '</span>' +
      '<div class="line__row"><span></span><span class="line__price">' + money(b.price * b.qty) + '</span></div></div></div>').join("");
    const fee = deliveryFee();
    $("#coSubtotal").textContent = money(bagSubtotal());
    $("#coDelivery").textContent = fee ? money(fee) : "Complimentary";
    $("#coTotal").textContent = money(bagSubtotal() + fee);
  }
  function gotoStep(n) {
    checkout.step = n;
    $$("#checkoutForm .cstep").forEach((fs) => { fs.hidden = Number(fs.dataset.cstep) !== n; });
    $$("#checkoutSteps li").forEach((li) => {
      const s = Number(li.dataset.cstep);
      li.classList.toggle("is-active", s === n);
      li.classList.toggle("is-done", s < n);
    });
    if (n === 3) renderReview();
  }
  function validateDelivery() {
    const form = $("#checkoutForm");
    let ok = true;
    ["firstName", "lastName", "email", "address", "city", "postcode"].forEach((n) => {
      const input = form.elements[n];
      const valid = n === "email" ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value.trim()) : input.value.trim().length > 0;
      input.closest(".field").classList.toggle("is-invalid", !valid);
      if (!valid) ok = false;
    });
    $("[data-error-for='1']").textContent = ok ? "" : "Please complete your delivery details, including a valid email.";
    return ok;
  }
  function renderReview() {
    const f = $("#checkoutForm").elements;
    const gift = f.isGift.checked;
    $("#reviewDetails").innerHTML =
      "<div><span>Deliver to</span><p>" + esc(f.firstName.value + " " + f.lastName.value) + "<br />" + esc(f.address.value) + ", " + esc(f.city.value) + " " + esc(f.postcode.value) + "</p></div>" +
      "<div><span>Method &amp; date</span><p>" + METHOD_NAMES[f.method.value] + " · " + prettyDate(checkout.date) + "</p></div>" +
      "<div><span>Gift note</span><p>" + (gift ? (f.giftMessage.value.trim() ? "“" + esc(f.giftMessage.value.trim()) + "”" : "Handwritten velvet note included") : "No gift note") + "</p></div>" +
      "<div><span>Contact</span><p>" + esc(f.email.value) + "</p></div>";
  }

  $("#checkoutBtn").addEventListener("click", () => {
    if (!state.bag.length) return;
    closeDrawers();
    $("#checkoutForm").hidden = false;
    $("#orderConfirm").hidden = true;
    $(".checkout__steps").hidden = false;
    buildDates();
    gotoStep(1);
    renderCheckoutSummary();
    openModal($("#checkoutModal"));
  });
  $("#checkoutForm").addEventListener("change", (e) => { if (e.target.name === "method") renderCheckoutSummary(); });
  $$("#checkoutForm [data-next]").forEach((b) => b.addEventListener("click", () => {
    const next = Number(b.dataset.next);
    if (next === 2 && !validateDelivery()) return;
    gotoStep(next);
  }));
  $$("#checkoutForm [data-back]").forEach((b) => b.addEventListener("click", () => gotoStep(Number(b.dataset.back))));
  $("#isGift").addEventListener("change", (e) => { $("#giftFields").hidden = !e.target.checked; });
  function updateNote() {
    const f = $("#checkoutForm").elements;
    $("#giftCount").textContent = f.giftMessage.value.length;
    $(".note-preview__to").textContent = f.recipient.value.trim() ? "For " + f.recipient.value.trim() : "For someone extraordinary";
    const em = $(".note-preview em");
    em.textContent = f.giftMessage.value.trim() || "Your handwritten message will appear here.";
  }
  $("#giftMessage").addEventListener("input", updateNote);
  $("#checkoutForm").elements.recipient.addEventListener("input", updateNote);

  $("#checkoutForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const form = e.target;
    if (!form.elements.terms.checked) { $("[data-error-for='3']").textContent = "Please confirm you understand this is a demonstration checkout."; return; }
    $("[data-error-for='3']").textContent = "";
    const f = form.elements;
    const orderNo = "SC-" + new Date().getFullYear() + "-" + String(Math.floor(100000 + Math.random() * 900000));
    $("#confirmName").textContent = f.firstName.value.trim();
    $("#confirmOrder").textContent = orderNo;
    $("#confirmEmail").textContent = f.email.value.trim();
    $("#confirmMeta").innerHTML = "<div><dt>Delivery</dt><dd>" + prettyDate(checkout.date) + "</dd></div><div><dt>Method</dt><dd>" + METHOD_NAMES[f.method.value] + "</dd></div><div><dt>Total</dt><dd>" + money(bagSubtotal() + deliveryFee()) + "</dd></div>";
    form.hidden = true;
    $(".checkout__steps").hidden = true;
    $("#orderConfirm").hidden = false;
    state.bag = [];
    saveBag();
    renderBag();
  });

  /* ---------------- scroll reveal ---------------- */
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add("is-visible"); io.unobserve(en.target); } }), { threshold: 0.12 });
    $$(".lookbook__item, .lookbook__quote, .pillar, .quote").forEach((el) => { el.classList.add("reveal-scroll"); io.observe(el); });
  }

  /* ---------------- init ---------------- */
  renderOccasions();
  buildFilterControls();
  renderCatalog();
  buildStudio();
  renderStudio();
  renderBag();
  renderWishlist();
  renderCounts();
  updateNote();
})();
