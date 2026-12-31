(function exposeAdminSearchSelect(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.AdminSearchSelect = api;
})(typeof globalThis !== "undefined" ? globalThis : window, function createAdminSearchSelect() {
  "use strict";

  const PAGE_SIZE = 20;
  const SEARCH_DEBOUNCE_MS = 250;
  const SCROLL_THRESHOLD_PX = 28;
  const nativeValueDesc = typeof HTMLSelectElement !== "undefined"
    ? Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")
    : null;

  const instanceMap = new WeakMap();
  const remoteFetchers = new Map();
  const dynamicRemoteMatchers = [];
  let activeInstance = null;
  let bodyObserver = null;
  let scanTimer = null;
  let globalListenersBound = false;

  function normalizeVi(value) {
    return String(value ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/đ/g, "d");
  }

  function safeThumb(src) {
    if (typeof src !== "string") return "";
    if (/^data:image\/(?:png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(src) && src.length <= 1000000) return src;
    if (/^(?:\.\/|\/)?assets\/[A-Za-z0-9_/-]+\.(?:png|svg|webp)$/i.test(src)) return "/" + src.replace(/^(?:\.\/|\/)/, "");
    return "";
  }

  function isSyntheticOption(opt) {
    return opt?.value === "__LOAD_MORE__";
  }

  function getRemoteFetcher(select) {
    if (!select) return null;
    if (remoteFetchers.has(select)) return remoteFetchers.get(select);
    if (select.id && remoteFetchers.has(`#${select.id}`)) return remoteFetchers.get(`#${select.id}`);
    for (const [selector, fetcher] of dynamicRemoteMatchers) {
      try {
        if (select.matches?.(selector)) return fetcher;
      } catch { /* ignore invalid selector */ }
    }
    return null;
  }

  function isSelectHidden(select) {
    if (!select) return true;
    if (select.hidden) return true;
    if (select.style?.display === "none") return true;
    return false;
  }

  function bindGlobalListeners() {
    if (globalListenersBound || typeof document === "undefined") return;
    globalListenersBound = true;
    document.addEventListener("pointerdown", (event) => {
      if (!activeInstance) return;
      const t = event.target;
      if (activeInstance.wrap.contains(t) || activeInstance.popover?.contains(t)) return;
      activeInstance.close(false);
    });
    document.addEventListener("keydown", (event) => {
      if (!activeInstance) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        activeInstance.close(true);
      }
    }, true);
    if (typeof window !== "undefined") {
      window.addEventListener("resize", () => {
        if (activeInstance) activeInstance.positionPopover();
      });
    }
  }

  function ensureOption(select, value, label) {
    const strVal = String(value ?? "");
    const existing = [...select.options].find((o) => o.value === strVal);
    if (existing) return existing;
    const opt = document.createElement("option");
    opt.value = strVal;
    opt.textContent = String(label || strVal);
    select.appendChild(opt);
    return opt;
  }

  function createInstance(select) {
    const wrap = document.createElement("span");
    wrap.className = "ss-wrap";
    if (select.id) wrap.dataset.ssFor = select.id;

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "ss-trigger";
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    const ariaLabel = select.getAttribute("aria-label");
    if (ariaLabel) trigger.setAttribute("aria-label", ariaLabel);

    const triggerLabel = document.createElement("span");
    triggerLabel.className = "ss-trigger-label";
    const caret = document.createElement("span");
    caret.className = "ss-caret";
    caret.setAttribute("aria-hidden", "true");
    caret.textContent = "▾";
    trigger.append(triggerLabel, caret);

    // Visually hide native <select> while keeping it in the DOM for forms, IDs & scripts.
    select.classList.add("ss-native");
    select.tabIndex = -1;
    select.dataset.ssEnhanced = "1";
    select.setAttribute("aria-hidden", "true");
    if (select.parentNode) {
      select.parentNode.insertBefore(wrap, select.nextSibling);
    }
    wrap.appendChild(trigger);

    const state = {
      open: false,
      query: "",
      page: 1,
      total: 0,
      hasMore: false,
      loading: false,
      error: "",
      items: [],
      filteredLocal: [],
      activeIndex: -1,
      requestSeq: 0,
      searchTimer: null,
    };

    const inst = {
      select,
      wrap,
      trigger,
      triggerLabel,
      popover: null,
      searchInput: null,
      listEl: null,
      statusEl: null,
      syncFromSelect() {
        wrap.hidden = isSelectHidden(select);
        trigger.disabled = Boolean(select.disabled);
        const selOpt = select.selectedOptions?.[0] || [...select.options].find((o) => o.value === select.value);
        const text = selOpt && !isSyntheticOption(selOpt)
          ? (selOpt.textContent || "").trim()
          : (select.options?.[0] && !isSyntheticOption(select.options[0]) ? (select.options[0].textContent || "").trim() : "— Chọn —");
        triggerLabel.textContent = text || "— Chọn —";
        trigger.title = text || "";
      },
      positionPopover() {
        if (!inst.popover || !state.open) return;
        const rect = trigger.getBoundingClientRect();
        const width = Math.max(220, Math.min(440, Math.max(rect.width, 260)));
        const left = Math.max(8, Math.min(window.innerWidth - width - 8, rect.left));
        const spaceBelow = window.innerHeight - rect.bottom - 10;
        const spaceAbove = rect.top - 10;
        const estHeight = 300;
        inst.popover.style.width = `${Math.round(width)}px`;
        inst.popover.style.left = `${Math.round(left)}px`;
        if (spaceBelow >= 190 || spaceBelow >= spaceAbove) {
          inst.popover.style.top = `${Math.round(rect.bottom + 4)}px`;
          inst.popover.style.bottom = "";
          if (inst.listEl) inst.listEl.style.maxHeight = `${Math.max(120, Math.min(240, spaceBelow - 78))}px`;
        } else {
          inst.popover.style.bottom = `${Math.round(window.innerHeight - rect.top + 4)}px`;
          inst.popover.style.top = "";
          if (inst.listEl) inst.listEl.style.maxHeight = `${Math.max(120, Math.min(240, spaceAbove - 78))}px`;
        }
      },
      buildPopover() {
        const pop = document.createElement("div");
        pop.className = "ss-popover";
        pop.hidden = true;

        const searchBox = document.createElement("div");
        searchBox.className = "ss-search-box";
        const searchInput = document.createElement("input");
        searchInput.type = "search";
        searchInput.className = "ss-search-input";
        searchInput.placeholder = "Tìm kiếm…";
        searchInput.autocomplete = "off";
        searchInput.setAttribute("aria-label", "Tìm kiếm lựa chọn");
        const clearBtn = document.createElement("button");
        clearBtn.type = "button";
        clearBtn.className = "ss-clear-btn";
        clearBtn.setAttribute("aria-label", "Xóa từ khóa tìm kiếm");
        clearBtn.textContent = "×";
        searchBox.append(searchInput, clearBtn);

        const listEl = document.createElement("div");
        listEl.className = "ss-list";
        listEl.setAttribute("role", "listbox");

        const statusEl = document.createElement("div");
        statusEl.className = "ss-status";

        pop.append(searchBox, listEl, statusEl);
        inst.popover = pop;
        inst.searchInput = searchInput;
        inst.listEl = listEl;
        inst.statusEl = statusEl;

        clearBtn.addEventListener("click", () => {
          searchInput.value = "";
          state.query = "";
          void inst.reload({ resetPage: true });
          searchInput.focus();
        });

        searchInput.addEventListener("input", () => {
          clearTimeout(state.searchTimer);
          state.searchTimer = setTimeout(() => {
            state.query = searchInput.value.trim();
            void inst.reload({ resetPage: true });
          }, SEARCH_DEBOUNCE_MS);
        });

        searchInput.addEventListener("keydown", (event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            inst.moveActive(1);
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            inst.moveActive(-1);
          } else if (event.key === "Enter") {
            event.preventDefault();
            const activeItem = state.items[state.activeIndex];
            if (activeItem && !activeItem.disabled) inst.choose(activeItem);
          }
        });

        listEl.addEventListener("scroll", () => {
          if (!state.hasMore || state.loading) return;
          if (listEl.scrollTop + listEl.clientHeight >= listEl.scrollHeight - SCROLL_THRESHOLD_PX) {
            void inst.loadNextPage();
          }
        });
      },
      moveActive(delta) {
        if (!state.items.length || !inst.listEl) return;
        let next = state.activeIndex + delta;
        if (next < 0) next = state.items.length - 1;
        if (next >= state.items.length) next = 0;
        state.activeIndex = next;
        const buttons = inst.listEl.querySelectorAll(".ss-item");
        buttons.forEach((btn, idx) => btn.classList.toggle("is-active", idx === next));
        buttons[next]?.scrollIntoView?.({ block: "nearest" });
      },
      renderItems({ append = false } = {}) {
        if (!inst.listEl || !inst.statusEl) return;
        if (!append) inst.listEl.innerHTML = "";

        if (state.loading && !state.items.length) {
          inst.listEl.innerHTML = '<div class="ss-empty">Đang tải dữ liệu…</div>';
          inst.statusEl.textContent = "Đang tải…";
          return;
        }
        if (state.error && !state.items.length) {
          inst.listEl.innerHTML = "";
          const err = document.createElement("div");
          err.className = "ss-error";
          err.textContent = state.error;
          const retry = document.createElement("button");
          retry.type = "button";
          retry.className = "ss-retry-btn";
          retry.textContent = "Thử lại";
          retry.addEventListener("click", () => { void inst.reload({ resetPage: true }); });
          inst.listEl.append(err);
          inst.statusEl.replaceChildren(document.createTextNode("Lỗi tải dữ liệu"), retry);
          return;
        }
        if (!state.items.length) {
          inst.listEl.innerHTML = '<div class="ss-empty">Không tìm thấy kết quả phù hợp.</div>';
          inst.statusEl.textContent = "0 kết quả";
          return;
        }

        const startIdx = append ? inst.listEl.querySelectorAll(".ss-item").length : 0;
        const currentVal = select.value;
        const frag = document.createDocumentFragment();
        for (let i = startIdx; i < state.items.length; i += 1) {
          const item = state.items[i];
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "ss-item";
          btn.setAttribute("role", "option");
          const isSelected = String(item.value) === String(currentVal);
          if (isSelected) {
            btn.classList.add("is-selected");
            btn.setAttribute("aria-selected", "true");
          } else {
            btn.setAttribute("aria-selected", "false");
          }
          if (i === state.activeIndex) btn.classList.add("is-active");
          btn.disabled = Boolean(item.disabled);

          const thumbUrl = safeThumb(item.thumb);
          if (thumbUrl) {
            if (item.isGridSheet) {
              const t = document.createElement("span");
              t.className = "ss-thumb ss-thumb-sheet";
              const cols = Math.max(1, Number(item.cols) || 4);
              const rows = Math.max(1, Number(item.rows) || 4);
              t.style.backgroundImage = `url('${thumbUrl}')`;
              t.style.backgroundSize = `${cols * 100}% ${rows * 100}%`;
              t.setAttribute("aria-hidden", "true");
              btn.appendChild(t);
            } else {
              const img = document.createElement("img");
              img.className = "ss-thumb";
              img.src = thumbUrl;
              img.alt = "";
              img.loading = "lazy";
              btn.appendChild(img);
            }
          }

          const copy = document.createElement("span");
          copy.className = "ss-item-copy";
          const lbl = document.createElement("span");
          lbl.className = "ss-item-label";
          lbl.textContent = item.label || item.value || "";
          copy.appendChild(lbl);
          if (item.meta) {
            const meta = document.createElement("span");
            meta.className = "ss-item-meta";
            meta.textContent = item.meta;
            copy.appendChild(meta);
          }
          btn.appendChild(copy);
          btn.addEventListener("click", () => inst.choose(item));
          frag.appendChild(btn);
        }
        inst.listEl.appendChild(frag);

        const shown = state.items.length;
        const total = state.total || shown;
        if (state.loading) {
          inst.statusEl.textContent = `Đang tải thêm… (${shown}/${total})`;
        } else if (state.hasMore) {
          inst.statusEl.textContent = `Hiển thị ${shown}/${total} · Cuộn xuống để tải thêm`;
        } else {
          inst.statusEl.textContent = `Đã hiển thị đủ ${shown}/${total}`;
        }
      },
      collectLocalOptions(query) {
        const qNorm = normalizeVi(query);
        const list = [];
        for (const opt of select.options) {
          if (isSyntheticOption(opt)) continue;
          const label = (opt.textContent || "").trim();
          if (qNorm && !normalizeVi(`${label} ${opt.value}`).includes(qNorm)) continue;
          list.push({ value: opt.value, label, disabled: opt.disabled });
        }
        return list;
      },
      async reload({ resetPage = true } = {}) {
        const seq = ++state.requestSeq;
        if (resetPage) {
          state.page = 1;
          state.error = "";
        }
        const fetcher = getRemoteFetcher(select);
        if (fetcher) {
          state.loading = true;
          if (resetPage) state.items = [];
          inst.renderItems({ append: false });
          try {
            const res = await fetcher({ page: 1, limit: PAGE_SIZE, query: state.query, select });
            if (seq !== state.requestSeq) return;
            const fetched = Array.isArray(res?.items) ? res.items : [];
            state.items = fetched;
            state.total = Number(res?.total ?? fetched.length);
            state.hasMore = Boolean(res?.hasMore ?? (fetched.length < state.total));
            state.activeIndex = state.items.findIndex((i) => String(i.value) === String(select.value));
            state.loading = false;
            inst.renderItems({ append: false });
          } catch (err) {
            if (seq !== state.requestSeq) return;
            // Fallback cleanly to native local options if remote API is unreachable/unauthenticated.
            const local = inst.collectLocalOptions(state.query);
            state.loading = false;
            if (local.length) {
              state.filteredLocal = local;
              state.items = local.slice(0, PAGE_SIZE);
              state.total = local.length;
              state.hasMore = local.length > state.items.length;
              state.error = "";
            } else {
              state.items = [];
              state.total = 0;
              state.hasMore = false;
              state.error = err?.message || "Không tải được danh sách.";
            }
            inst.renderItems({ append: false });
          }
          return;
        }
        // Local scroll-on-bottom chunking (20 items per batch).
        state.filteredLocal = inst.collectLocalOptions(state.query);
        state.total = state.filteredLocal.length;
        state.items = state.filteredLocal.slice(0, PAGE_SIZE);
        state.hasMore = state.items.length < state.total;
        state.activeIndex = state.items.findIndex((i) => String(i.value) === String(select.value));
        state.loading = false;
        state.error = "";
        inst.renderItems({ append: false });
      },
      async loadNextPage() {
        if (!state.hasMore || state.loading) return;
        const seq = ++state.requestSeq;
        const fetcher = getRemoteFetcher(select);
        if (fetcher) {
          const nextPage = state.page + 1;
          state.loading = true;
          inst.renderItems({ append: true });
          try {
            const res = await fetcher({ page: nextPage, limit: PAGE_SIZE, query: state.query, select });
            if (seq !== state.requestSeq) return;
            const more = Array.isArray(res?.items) ? res.items : [];
            const seen = new Set(state.items.map((x) => String(x.value)));
            for (const item of more) {
              const k = String(item.value);
              if (!seen.has(k)) {
                state.items.push(item);
                seen.add(k);
              }
            }
            state.page = nextPage;
            state.total = Number(res?.total ?? state.items.length);
            state.hasMore = Boolean(res?.hasMore ?? (nextPage * PAGE_SIZE < state.total && more.length > 0));
            state.loading = false;
            inst.renderItems({ append: true });
          } catch {
            if (seq !== state.requestSeq) return;
            state.loading = false;
            state.hasMore = false;
            inst.renderItems({ append: true });
          }
          return;
        }
        const nextEnd = Math.min(state.filteredLocal.length, state.items.length + PAGE_SIZE);
        state.items = state.filteredLocal.slice(0, nextEnd);
        state.page += 1;
        state.hasMore = state.items.length < state.total;
        inst.renderItems({ append: true });
      },
      choose(item) {
        if (getRemoteFetcher(select)) ensureOption(select, item.value, item.label);
        if (nativeValueDesc?.set) nativeValueDesc.set.call(select, String(item.value));
        else select.value = String(item.value);
        inst.syncFromSelect();
        inst.close(true);
        select.dispatchEvent(new Event("change", { bubbles: true }));
      },
      open() {
        if (select.disabled) return;
        if (activeInstance && activeInstance !== inst) activeInstance.close(false);
        if (!inst.popover) inst.buildPopover();
        const host = select.closest?.("dialog") || document.body;
        if (inst.popover.parentNode !== host) host.appendChild(inst.popover);
        state.open = true;
        activeInstance = inst;
        wrap.classList.add("ss-open");
        trigger.setAttribute("aria-expanded", "true");
        inst.popover.hidden = false;
        inst.searchInput.value = "";
        state.query = "";
        inst.positionPopover();
        void inst.reload({ resetPage: true });
        requestAnimationFrame(() => inst.searchInput?.focus());
      },
      close(returnFocus = false) {
        if (!state.open) return;
        state.open = false;
        clearTimeout(state.searchTimer);
        state.requestSeq += 1;
        if (activeInstance === inst) activeInstance = null;
        wrap.classList.remove("ss-open");
        trigger.setAttribute("aria-expanded", "false");
        if (inst.popover) inst.popover.hidden = true;
        if (returnFocus) trigger.focus();
      },
    };

    trigger.addEventListener("click", () => {
      if (state.open) inst.close(false);
      else inst.open();
    });
    trigger.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        inst.open();
      }
    });

    // Sync whenever scripts mutate native <select> value/options/disabled/hidden.
    select.addEventListener("change", () => inst.syncFromSelect());
    select.form?.addEventListener?.("reset", () => {
      setTimeout(() => inst.syncFromSelect(), 0);
    });
    if (nativeValueDesc?.get && nativeValueDesc?.set) {
      try {
        Object.defineProperty(select, "value", {
          configurable: true,
          get() { return nativeValueDesc.get.call(this); },
          set(val) {
            nativeValueDesc.set.call(this, val);
            inst.syncFromSelect();
          },
        });
      } catch { /* ignore non-configurable */ }
    }

    if (typeof MutationObserver !== "undefined") {
      const obs = new MutationObserver(() => inst.syncFromSelect());
      obs.observe(select, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["disabled", "hidden", "style", "class"],
      });
      inst._observer = obs;
    }

    inst.syncFromSelect();
    return inst;
  }

  function enhance(select) {
    if (!select || select.tagName !== "SELECT" || select.multiple) return null;
    if (select.dataset?.ssSkip === "1") return null;
    if (instanceMap.has(select)) {
      const existing = instanceMap.get(select);
      existing.syncFromSelect();
      return existing;
    }
    bindGlobalListeners();
    const inst = createInstance(select);
    instanceMap.set(select, inst);
    return inst;
  }

  function init(rootNode) {
    if (typeof document === "undefined") return;
    const scope = rootNode || document;
    scope.querySelectorAll?.("select").forEach((sel) => enhance(sel));
    if (!bodyObserver && typeof MutationObserver !== "undefined" && document.body) {
      bodyObserver = new MutationObserver((mutations) => {
        let hasAdded = false;
        for (const m of mutations) {
          if (m.addedNodes?.length) { hasAdded = true; break; }
        }
        if (!hasAdded) return;
        clearTimeout(scanTimer);
        scanTimer = setTimeout(() => {
          document.querySelectorAll?.("select:not([data-ss-enhanced='1'])").forEach((sel) => enhance(sel));
        }, 40);
      });
      bodyObserver.observe(document.body, { childList: true, subtree: true });
    }
  }

  function registerRemote(target, fetcher) {
    if (typeof fetcher !== "function") return;
    if (typeof target === "string") {
      remoteFetchers.set(target, fetcher);
      const el = typeof document !== "undefined" ? document.querySelector(target) : null;
      if (el) enhance(el);
    } else if (target?.tagName === "SELECT") {
      remoteFetchers.set(target, fetcher);
      enhance(target);
    }
  }

  function registerDynamicRemote(selector, fetcher) {
    if (typeof selector !== "string" || typeof fetcher !== "function") return;
    dynamicRemoteMatchers.push([selector, fetcher]);
    if (typeof document !== "undefined") {
      document.querySelectorAll(selector).forEach((el) => enhance(el));
    }
  }

  function createContentFetcher({ collection, mapItem, includeEmptyOption = null, extraFilter = null, onBatch = null }) {
    return async ({ page = 1, limit = PAGE_SIZE, query = "" }) => {
      if (typeof AdminAuth === "undefined" || typeof API === "undefined") {
        throw new Error("Thiếu kết nối AdminAuth/API");
      }
      const params = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (query) params.set("q", query);
      const url = `${API.BASE}${API.PATHS.admin.content(collection)}?${params.toString()}`;
      const res = await AdminAuth.fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = await res.json();
      const rawRows = Array.isArray(payload.data) ? payload.data : (Array.isArray(payload) ? payload : []);
      if (typeof onBatch === "function") onBatch(rawRows, { page, query });
      const filtered = typeof extraFilter === "function" ? rawRows.filter(extraFilter) : rawRows;
      const items = filtered.map(mapItem).filter((x) => x && x.value !== undefined);
      if (page === 1 && !query && includeEmptyOption) {
        items.unshift({ value: includeEmptyOption.value, label: includeEmptyOption.label });
      }
      const total = Number(payload.pagination?.total ?? rawRows.length);
      const hasMore = page * limit < total;
      return { items, total, hasMore };
    };
  }

  return {
    PAGE_SIZE,
    SEARCH_DEBOUNCE_MS,
    normalizeVi,
    enhance,
    init,
    registerRemote,
    registerDynamicRemote,
    createContentFetcher,
  };
});
