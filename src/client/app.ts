/**
 * Client application behaviour — plain TypeScript, no framework.
 * Progressive enhancement only: every action has a working server-rendered
 * fallback (plain HTML form posts).
 */

const csrfToken = (): string =>
  document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ??
  document.cookie.match(/(?:^|; )csrf=([^;]+)/)?.[1] ??
  '';

async function postJSON(url: string, body: Record<string, unknown>): Promise<any> {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'x-csrf-token': csrfToken(),
    },
    credentials: 'same-origin',
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? data.message ?? 'Something went wrong.');
  return data;
}

/* ── Mobile navigation ───────────────────────────────────────────────── */
function initMobileMenu(): void {
  const toggle = document.getElementById('mobile-menu-toggle');
  const menu = document.getElementById('mobile-menu');
  if (!toggle || !menu) return;
  toggle.addEventListener('click', () => {
    const open = menu.classList.toggle('hidden') === false;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  });
}

/* ── Flash dismissal ─────────────────────────────────────────────────── */
function initFlash(): void {
  document.querySelectorAll('[data-dismiss-flash]').forEach((btn) => {
    btn.addEventListener('click', () => btn.closest('div[role="status"]')?.remove());
  });
  document.querySelectorAll('#flash-stack > div').forEach((el) => {
    window.setTimeout(() => {
      el.classList.add('opacity-0', 'transition-opacity', 'duration-500');
      window.setTimeout(() => el.remove(), 500);
    }, 6000);
  });
}

/* ── Toast helper ────────────────────────────────────────────────────── */
export function toast(message: string, kind: 'success' | 'error' | 'info' = 'success'): void {
  let stack = document.getElementById('toast-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'toast-stack';
    stack.className = 'pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4';
    document.body.appendChild(stack);
  }
  const el = document.createElement('div');
  el.className =
    'pointer-events-auto w-full max-w-sm rounded-card border px-4 py-3 text-[13px] shadow-lift ' +
    (kind === 'success'
      ? 'border-[#BFE3CE] bg-[#F1FAF4] text-ink'
      : kind === 'error'
        ? 'border-[#F5C9CA] bg-[#FDF2F2] text-ink'
        : 'border-line bg-white text-ink');
  el.setAttribute('role', 'status');
  el.textContent = message;
  stack.appendChild(el);
  window.setTimeout(() => {
    el.classList.add('opacity-0', 'transition-opacity', 'duration-500');
    window.setTimeout(() => el.remove(), 500);
  }, 3800);
}

/* ── AJAX add to cart ────────────────────────────────────────────────── */
function updateCartBadge(count: number): void {
  const badge = document.querySelector<HTMLElement>('[data-cart-count]');
  if (!badge) return;
  badge.textContent = String(count);
  badge.classList.toggle('hidden', count === 0);
}

function initAddToCart(): void {
  document.querySelectorAll<HTMLFormElement>('form[data-add-to-cart]').forEach((form) => {
    form.addEventListener('submit', async (event) => {
      if (!('fetch' in window)) return;
      event.preventDefault();
      const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
      const original = button?.innerHTML ?? '';
      if (button) {
        button.disabled = true;
        button.textContent = 'Adding…';
      }
      try {
        const body = Object.fromEntries(new FormData(form).entries());
        const data = await postJSON('/api/cart/add', {
          productId: Number(body.productId),
          quantity: Number(body.quantity ?? 1),
        });
        updateCartBadge(data.cart?.itemCount ?? 0);
        toast(data.message ?? 'Added to cart.');
        // Keep the client-rendered cart panel in sync when present
        document.dispatchEvent(new CustomEvent('cart:updated', { detail: data.cart }));
      } catch (error) {
        toast(error instanceof Error ? error.message : 'Could not add to cart.', 'error');
      } finally {
        if (button) {
          button.disabled = false;
          button.innerHTML = original;
        }
      }
    });
  });
}

/* ── Quantity steppers on the cart page ──────────────────────────────── */
function initCartPage(): void {
  const root = document.querySelector<HTMLElement>('[data-cart-root]');
  if (!root) return;

  root.querySelectorAll<HTMLButtonElement>('[data-qty-step]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const productId = Number(btn.dataset.productId);
      const step = Number(btn.dataset.qtyStep);
      const input = root.querySelector<HTMLInputElement>(`input[data-qty-input="${productId}"]`);
      if (!input) return;
      const next = Math.max(0, Number(input.value) + step);
      btn.disabled = true;
      try {
        const data = await postJSON('/api/cart/update', { productId, quantity: next });
        window.location.reload();
        if (data.message) toast(data.message);
      } catch (error) {
        toast(error instanceof Error ? error.message : 'Could not update the cart.', 'error');
        btn.disabled = false;
      }
    });
  });
}

/* ── Wishlist ────────────────────────────────────────────────────────── */
function initWishlist(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-wishlist-toggle]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const productId = Number(btn.dataset.productId);
      if (!productId) return;
      btn.disabled = true;
      try {
        const data = await postJSON('/api/wishlist/toggle', { productId });
        btn.setAttribute('aria-pressed', String(Boolean(data.saved)));
        btn.classList.toggle('border-brand', Boolean(data.saved));
        btn.classList.toggle('text-brand', Boolean(data.saved));
        toast(data.saved ? 'Saved to your wishlist.' : 'Removed from your wishlist.');
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Please sign in to save items.';
        if (message.toLowerCase().includes('sign in')) {
          window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
          return;
        }
        toast(message, 'error');
      } finally {
        btn.disabled = false;
      }
    });
  });
}

/* ── Live search ─────────────────────────────────────────────────────── */
function initLiveSearch(): void {
  const input = document.querySelector<HTMLInputElement>('[data-live-search]');
  const panel = document.querySelector<HTMLElement>('[data-live-search-results]');
  if (!input || !panel) return;

  let timer: number | undefined;
  let lastQuery = '';

  const render = (results: Array<Record<string, any>>): void => {
    if (!results.length) {
      panel.innerHTML = `<p class="px-4 py-5 text-[13px] text-muted">No products match that search. Try a brand or category name.</p>`;
      panel.classList.remove('hidden');
      return;
    }
    panel.innerHTML = results
      .map(
        (r) => `
        <a href="/product/${r.slug}" class="flex items-center gap-3 border-b border-line/60 px-4 py-2.5 last:border-0 hover:bg-off-white">
          <img src="${r.image ?? '/assets/images/products/placeholder.svg'}" alt="" class="h-10 w-10 rounded-md border border-line object-contain" loading="lazy" />
          <span class="min-w-0 flex-1">
            <span class="block truncate text-[13.5px] font-medium text-ink">${escapeHtml(r.name)}</span>
            <span class="block truncate text-[11.5px] text-muted">${escapeHtml(r.packSize ?? '')}</span>
          </span>
          <span class="text-[13px] font-semibold text-brand">PKR ${Number(r.price).toLocaleString('en-PK')}</span>
        </a>`,
      )
      .join('');
    panel.classList.remove('hidden');
  };

  const run = async (q: string): Promise<void> => {
    if (q === lastQuery) return;
    lastQuery = q;
    if (q.trim().length === 0) {
      panel.classList.add('hidden');
      return;
    }
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { headers: { Accept: 'application/json' } });
      const data = await res.json();
      render(data.results ?? []);
    } catch {
      panel.classList.add('hidden');
    }
  };

  input.addEventListener('input', () => {
    window.clearTimeout(timer);
    const value = input.value;
    timer = window.setTimeout(() => void run(value), 220);
  });

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') panel.classList.add('hidden');
  });

  document.addEventListener('click', (event) => {
    if (!panel.contains(event.target as Node) && event.target !== input) panel.classList.add('hidden');
  });
}

function escapeHtml(value: string): string {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

/* ── Product page quantity selector ──────────────────────────────────── */
function initProductQuantity(): void {
  const root = document.querySelector<HTMLElement>('[data-product-qty]');
  if (!root) return;
  const input = root.querySelector<HTMLInputElement>('input[name="quantity"]');
  if (!input) return;
  const max = Number(input.max || 99);
  root.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const step = Number(btn.dataset.step);
      const next = Math.min(max, Math.max(1, Number(input.value || 1) + step));
      input.value = String(next);
    });
  });
}

/* ── Checkout: payment method + prescription requirement ────────────── */
function initCheckout(): void {
  const form = document.querySelector<HTMLFormElement>('[data-checkout-form]');
  if (!form) return;

  const paymentInputs = form.querySelectorAll<HTMLInputElement>('input[name="paymentMethod"]');
  paymentInputs.forEach((input) => {
    input.addEventListener('change', () => {
      form.querySelectorAll('[data-payment-card]').forEach((card) => {
        const active = (card as HTMLElement).dataset.paymentCard === input.value;
        card.classList.toggle('border-ink', active);
        card.classList.toggle('bg-mint/40', active);
        card.classList.toggle('border-line', !active);
      });
      const note = form.querySelector<HTMLElement>('[data-online-note]');
      if (note) note.classList.toggle('hidden', input.value === 'cod');
    });
  });

  // show the chosen prescription file names
  const fileInput = form.querySelector<HTMLInputElement>('input[type="file"][name="prescriptions"]');
  const fileList = form.querySelector<HTMLElement>('[data-file-list]');
  fileInput?.addEventListener('change', () => {
    if (!fileList || !fileInput.files) return;
    fileList.innerHTML = Array.from(fileInput.files)
      .map((f) => `<li class="flex items-center justify-between gap-3 text-[12px] text-ink"><span class="truncate">${escapeHtml(f.name)}</span><span class="text-muted">${(f.size / 1024).toFixed(0)} KB</span></li>`)
      .join('');
  });

  // client-side guard (the server enforces the same rule)
  form.addEventListener('submit', (event) => {
    const requiresRx = form.dataset.requiresPrescription === 'true';
    const submitBtn = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (requiresRx && fileInput && (!fileInput.files || fileInput.files.length === 0)) {
      event.preventDefault();
      toast('Please attach a prescription for the prescription-only items in your cart.', 'error');
      fileInput.focus();
      return;
    }
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Placing your order…';
    }
  });
}

/* ── Catalogue filter auto-submit ────────────────────────────────────── */
function initFilters(): void {
  const form = document.querySelector<HTMLFormElement>('[data-filter-form]');
  if (!form) return;
  form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-auto-submit]').forEach((el) => {
    el.addEventListener('change', () => form.requestSubmit());
  });
}

/* ── Copy tracking link ──────────────────────────────────────────────── */
function initCopy(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.copy ?? '');
        toast('Copied to clipboard.');
      } catch {
        toast('Copy failed — please select the text manually.', 'error');
      }
    });
  });
}

/* ── Admin sidebar on small screens ──────────────────────────────────── */
function initAdminNav(): void {
  const toggle = document.querySelector<HTMLButtonElement>('[data-admin-nav-toggle]');
  const nav = document.querySelector<HTMLElement>('[data-admin-nav]');
  if (!toggle || !nav) return;
  toggle.addEventListener('click', () => nav.classList.toggle('hidden'));
}

/* ── Boot ────────────────────────────────────────────────────────────── */
function boot(): void {
  initMobileMenu();
  initFlash();
  initAddToCart();
  initCartPage();
  initWishlist();
  initLiveSearch();
  initProductQuantity();
  initCheckout();
  initFilters();
  initCopy();
  initAdminNav();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}

export {};
