import uiTranslations, { VALID_LANGS } from '../locales/index';

export type Theme = 'dark' | 'light';
export type Lang = string;
export type SuiteId = 'retail' | 'hub' | 'cedis';

type Listener<T> = (value: T) => void;

function createAtom<T>(initial: T) {
  let value = initial;
  const listeners = new Set<Listener<T>>();

  return {
    get: () => value,
    set: (next: T) => {
      if (Object.is(value, next)) return;
      value = next;
      listeners.forEach((fn) => fn(value));
    },
    subscribe: (fn: Listener<T>) => {
      listeners.add(fn);
      fn(value);
      return () => listeners.delete(fn);
    }
  };
}

const THEME_KEY = 'lyaflow-theme';
const LANG_KEY = 'lyaflow-lang';
const FALLBACK_LANG = 'es';
const LANG_ANIM_SELECTOR =
  'body [data-meta], #showcase-badge, #wallet-prev-count, #wallet-next-count, [data-lang-current]';

let initialized = false;
let langSwapTimer = 0;
let activeLangAnims: Animation[] = [];

export const themeStore = createAtom<Theme>('dark');
export const langStore = createAtom<Lang>(FALLBACK_LANG);
export const selectedSuiteStore = createAtom<SuiteId>('retail');

function getNestedValue(obj: Record<string, any>, path: string): string | undefined {
  const value = path.split('.').reduce<any>((acc, key) => acc?.[key], obj);
  return typeof value === 'string' ? value : undefined;
}

export function resolveTranslation(lang: Lang, key: string): string | undefined {
  const dict = uiTranslations[lang] ?? uiTranslations[FALLBACK_LANG];
  return (
    getNestedValue(dict as Record<string, any>, key) ??
    getNestedValue(uiTranslations[FALLBACK_LANG] as Record<string, any>, key)
  );
}

export function closeAllLangMenus() {
  if (typeof document === 'undefined') return;
  document.querySelectorAll<HTMLElement>('[data-lang-switcher].is-open').forEach((switcher) => {
    switcher.classList.remove('is-open');
    switcher.querySelector<HTMLButtonElement>('[data-lang-trigger]')?.setAttribute('aria-expanded', 'false');
  });
}

function syncLangOptionState(safeLang: string) {
  document.querySelectorAll<HTMLButtonElement>('[data-lang-option]').forEach((opt) => {
    const isActive = opt.getAttribute('data-lang-option') === safeLang;
    opt.classList.toggle('is-active', isActive);
    opt.setAttribute('aria-selected', String(isActive));
  });
}

function getLangAnimTargets(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(LANG_ANIM_SELECTOR)].filter((el) => {
    if (el.closest('[hidden]')) return false;
    if (el.matches('.rail-label') && !el.closest('.rail-item.is-active, .rail-item:hover')) {
      return false;
    }
    return true;
  });
}

function cancelLangAnims() {
  window.clearTimeout(langSwapTimer);
  activeLangAnims.forEach((anim) => anim.cancel());
  activeLangAnims = [];
}

export function applyTheme(theme: Theme) {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', theme);
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {}

  document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(theme === 'light'));
    btn.setAttribute(
      'aria-label',
      theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'
    );
  });

  window.dispatchEvent(new CustomEvent('lyaflow:themechange', { detail: { theme } }));
}

export function applyLang(lang: Lang) {
  if (typeof document === 'undefined') return;
  const safeLang = VALID_LANGS.includes(lang) ? lang : FALLBACK_LANG;
  const shortCode = safeLang.toUpperCase();
  document.documentElement.lang = safeLang;
  try {
    localStorage.setItem(LANG_KEY, safeLang);
  } catch {}

  document.querySelectorAll<HTMLElement>('[data-meta]').forEach((el) => {
    const key = el.getAttribute('data-meta');
    if (!key) return;
    const text = resolveTranslation(safeLang, key);
    if (!text) return;

    if (el.tagName === 'META') {
      el.setAttribute('content', text);
    } else if (el.tagName === 'TITLE') {
      document.title = text;
    } else {
      el.textContent = text;
    }
  });

  document.querySelectorAll<HTMLElement>('[data-lang-current]').forEach((el) => {
    el.textContent = shortCode;
  });

  document.querySelectorAll<HTMLButtonElement>('[data-lang-trigger]').forEach((btn) => {
    btn.setAttribute('aria-label', `Cambiar idioma (${shortCode})`);
  });

  syncLangOptionState(safeLang);
  window.dispatchEvent(new CustomEvent('lyaflow:langchange', { detail: { lang: safeLang } }));
}

function transitionLang(lang: Lang) {
  if (typeof document === 'undefined') return;
  const safeLang = VALID_LANGS.includes(lang) ? lang : FALLBACK_LANG;
  const prefersReduced =
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
    typeof document.documentElement.animate !== 'function';

  if (prefersReduced) {
    cancelLangAnims();
    applyLang(safeLang);
    return;
  }

  // Marca de inmediato la opción elegida mientras los textos hacen cross-fade
  syncLangOptionState(safeLang);
  cancelLangAnims();

  const targets = getLangAnimTargets();
  const outAnims = targets.map((el) =>
    el.animate(
      [
        { opacity: 1, filter: 'blur(0px)' },
        { opacity: 0, filter: 'blur(3px)' }
      ],
      { duration: 140, easing: 'ease-in', fill: 'forwards' }
    )
  );
  activeLangAnims = outAnims;

  langSwapTimer = window.setTimeout(() => {
    applyLang(safeLang);

    const inAnims = targets.map((el) =>
      el.animate(
        [
          { opacity: 0, filter: 'blur(3px)' },
          { opacity: 1, filter: 'blur(0px)' }
        ],
        { duration: 240, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
      )
    );
    outAnims.forEach((anim) => anim.cancel());
    activeLangAnims = inAnims;

    langSwapTimer = window.setTimeout(() => {
      activeLangAnims = [];
    }, 250);
  }, 145);
}

export function toggleTheme() {
  themeStore.set(themeStore.get() === 'dark' ? 'light' : 'dark');
}

export function initAppStore() {
  if (typeof window === 'undefined' || initialized) return;
  initialized = true;

  let initialTheme: Theme = 'dark';
  let initialLang: Lang = FALLBACK_LANG;

  try {
    const savedTheme = localStorage.getItem(THEME_KEY);
    if (savedTheme === 'light' || savedTheme === 'dark') {
      initialTheme = savedTheme;
    } else if (document.documentElement.getAttribute('data-theme') === 'light') {
      initialTheme = 'light';
    }

    const savedLang = localStorage.getItem(LANG_KEY);
    if (savedLang && VALID_LANGS.includes(savedLang)) {
      initialLang = savedLang;
    }
  } catch {}

  themeStore.set(initialTheme);
  langStore.set(initialLang);

  themeStore.subscribe(applyTheme);

  let hasHydratedLang = false;
  langStore.subscribe((lang) => {
    if (!hasHydratedLang) {
      hasHydratedLang = true;
      applyLang(lang);
      return;
    }
    transitionLang(lang);
  });

  document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]').forEach((btn) => {
    btn.addEventListener('click', toggleTheme);
  });

  document.querySelectorAll<HTMLButtonElement>('[data-lang-trigger]').forEach((trigger) => {
    trigger.addEventListener('click', () => {
      const switcher = trigger.closest<HTMLElement>('[data-lang-switcher]');
      if (!switcher) return;
      const willOpen = !switcher.classList.contains('is-open');
      closeAllLangMenus();
      if (willOpen) {
        switcher.classList.add('is-open');
        trigger.setAttribute('aria-expanded', 'true');
      }
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-lang-option]').forEach((option) => {
    option.addEventListener('click', () => {
      const lang = option.getAttribute('data-lang-option');
      const switcher = option.closest<HTMLElement>('[data-lang-switcher]');
      if (lang) langStore.set(lang);
      closeAllLangMenus();
      switcher?.querySelector<HTMLButtonElement>('[data-lang-trigger]')?.focus();
    });
  });

  document.addEventListener('click', (e) => {
    const target = e.target as Element | null;
    if (!target?.closest('[data-lang-switcher]')) {
      closeAllLangMenus();
    }
  });

  document.addEventListener('keydown', (e) => {
    const openSwitcher = document.querySelector<HTMLElement>('[data-lang-switcher].is-open');
    if (!openSwitcher) return;

    if (e.key === 'Escape') {
      const trigger = openSwitcher.querySelector<HTMLButtonElement>('[data-lang-trigger]');
      closeAllLangMenus();
      trigger?.focus();
      return;
    }

    const options = [...openSwitcher.querySelectorAll<HTMLButtonElement>('[data-lang-option]')];
    const currentIdx = options.indexOf(document.activeElement as HTMLButtonElement);
    if (currentIdx === -1 || !options.length) return;

    let nextIdx = -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') nextIdx = (currentIdx + 1) % options.length;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') nextIdx = (currentIdx - 1 + options.length) % options.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = options.length - 1;

    if (nextIdx !== -1) {
      e.preventDefault();
      options[nextIdx].focus();
    }
  });
}