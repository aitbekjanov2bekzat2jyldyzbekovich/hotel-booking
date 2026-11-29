<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { useAuthStore } from "../authStore/index.js";
import { showAppMessage } from "../utils/appMessage.js";
import { getDataStore } from "../getDataStore.js";
import { useCurrency } from "../composables/useCurrency.js";

const route = useRoute();
const authStore = useAuthStore();
const { currency, currencies, usdToKgsRate, loadExchangeRate, setCurrency } =
  useCurrency();
const menuOpen = ref(false);
const isMobileViewport = ref(false);
const isScrolling = ref(false);
const hasHomeScrollHeader = computed(
  () => route.path === "/" && !isMobileViewport.value,
);
const activeLanguage = ref("РУ");
const googleLanguageCodes = {
  РУ: "ru",
  КЫР: "ky",
  ENG: "en",
};
const loginPath = "/login";
const isVerifiedUser = computed(
  () => Boolean(authStore.user) && authStore.emailVerified,
);
const accountPath = computed(() =>
  isVerifiedUser.value ? { name: "profile" } : loginPath,
);
const accountLabel = computed(() =>
  isVerifiedUser.value
    ? "Профиль"
    : authStore.user
      ? "Подтвердить аккаунт"
      : "Войти",
);

const languages = ["РУ", "КЫР", "ENG"];
const logo = {
  name: "Intourist",
  description: "KYRGYZSTAN NARYN",
};
const tel = ref({
  number: "000000000",
  formatted: "000 000 000",
});
const navigation = [
  { label: "Главная", to: { path: "/" }, path: "/", hash: "" },
  { label: "Номера", to: { name: "rooms" }, path: "/rooms", hash: "" },
  {
    label: "О гостинице",
    to: { path: "/", hash: "#about" },
    path: "/",
    hash: "#about",
  },
  {
    label: "Локация",
    to: { path: "/", hash: "#location" },
    path: "/",
    hash: "#location",
  },
  {
    label: "Контакты",
    to: { path: "/", hash: "#contacts" },
    path: "/",
    hash: "#contacts",
  },
];
let translateBannerObserver;
let scrollResumeTimeout;

function hideGoogleTranslateBanner() {
  document
    .querySelectorAll(".goog-te-banner-frame, iframe.skiptranslate")
    .forEach((banner) => {
      banner.style.setProperty("display", "none", "important");
      banner.style.setProperty("visibility", "hidden", "important");
    });

  document.body.style.setProperty("position", "static", "important");
  document.body.style.setProperty("top", "0px", "important");
}

function isActive(item) {
  return route.path === item.path && route.hash === item.hash;
}

function closeMenu() {
  menuOpen.value = false;
}

function scrollToTopIfHome() {
  if (route.path === "/" && !route.hash) {
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)")
      .matches
      ? "auto"
      : "smooth";
    window.scrollTo({ top: 0, behavior });
  }
}

function handleNavigationClick(item) {
  closeMenu();

  if (item.path === "/" && item.hash === "") scrollToTopIfHome();
}

function selectedLang(newLang) {
  setTimeout(() => {
    const select = document.querySelector(".goog-te-combo");

    if (!select) {
      showAppMessage(
        "Переводчик Google ещё не загрузился. Попробуйте позже.",
        "error",
      );
      return;
    }

    select.value = newLang;
    select.dispatchEvent(new Event("change"));
  }, 500);
}

function selectLanguage(language) {
  activeLanguage.value = language;
  selectedLang(googleLanguageCodes[language]);
}

function updateViewport() {
  isMobileViewport.value = window.matchMedia("(max-width: 767px)").matches;
  isScrolling.value = false;
  window.clearTimeout(scrollResumeTimeout);
}

function handleWindowScroll() {
  if (!hasHomeScrollHeader.value) return;

  isScrolling.value = true;
  window.clearTimeout(scrollResumeTimeout);
  scrollResumeTimeout = window.setTimeout(() => {
    isScrolling.value = false;
  }, 250);
}

watch(() => route.fullPath, closeMenu);
watch(
  () => route.path,
  () => {
    isScrolling.value = false;
    window.clearTimeout(scrollResumeTimeout);
  },
);

onMounted(() => {
  updateViewport();
  window.addEventListener("resize", updateViewport);
  window.addEventListener("scroll", handleWindowScroll, { passive: true });

  hideGoogleTranslateBanner();
  translateBannerObserver = new MutationObserver(hideGoogleTranslateBanner);
  translateBannerObserver.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });

  loadExchangeRate().catch((error) => {
    showAppMessage(error.message, "error");
  });

  authStore.initializeAuth().catch((error) => {
    showAppMessage(error.message, "error");
  });

  getDataStore()
    .then((phoneNumber) => {
      tel.value = {
        number: phoneNumber.replace(/[^\d+]/g, ""),
        formatted: phoneNumber,
      };
    })
    .catch((error) => {
      showAppMessage(error.message, "error");
    });
});

onBeforeUnmount(() => {
  translateBannerObserver?.disconnect();
  window.removeEventListener("resize", updateViewport);
  window.removeEventListener("scroll", handleWindowScroll);
  window.clearTimeout(scrollResumeTimeout);
});
</script>

<template>
  <header
    class="z-30 border-b border-slate-100 bg-white transition-transform duration-300 ease-in-out"
    :class="[
      hasHomeScrollHeader ? 'sticky top-0' : 'relative',
      hasHomeScrollHeader && isScrolling
        ? '-translate-y-full'
        : 'translate-y-0',
    ]"
    @keydown.esc="closeMenu"
  >
    <div
      class="container flex min-h-[60px] items-center justify-between gap-3 py-2 sm:min-h-[68px] sm:gap-4 sm:py-3 xl:min-h-[76px]"
    >
      <RouterLink
        to="/"
        class="flex shrink-0 flex-col leading-none"
        aria-label="HotelBooking — главная"
        @click="scrollToTopIfHome"
      >
        <span
          class="text-[18px] font-bold tracking-tight text-brand sm:text-xl"
        >
          {{ logo.name }}
        </span>
        <span class="mt-1 text-[9px] font-semibold tracking-[0.2em] text-muted">
          {{ logo.description }}
        </span>
      </RouterLink>

      <nav
        class="hidden items-center gap-4 xl:flex 2xl:gap-6"
        aria-label="Основная навигация"
      >
        <RouterLink
          v-for="item in navigation"
          :key="item.label"
          :to="item.to"
          class="whitespace-nowrap py-2 text-[13px] font-medium transition-colors"
          :class="
            isActive(item) ? 'text-brand' : 'text-slate-600 hover:text-brand'
          "
          :aria-current="isActive(item) ? 'page' : undefined"
          @click="handleNavigationClick(item)"
        >
          {{ item.label }}
        </RouterLink>
      </nav>

      <div class="hidden items-center gap-3 xl:flex">
        <div class="flex items-center gap-0.5" role="group" aria-label="Язык">
          <button
            v-for="language in languages"
            :key="language"
            type="button"
            class="rounded-md px-1.5 py-1 text-[10px] font-semibold transition-colors"
            :class="
              activeLanguage === language
                ? 'bg-page text-brand'
                : 'text-muted hover:text-ink'
            "
            :aria-pressed="activeLanguage === language"
            @click="selectLanguage(language)"
          >
            {{ language }}
          </button>
        </div>

        <span class="h-5 w-px bg-slate-200" aria-hidden="true"></span>

        <div class="flex items-center gap-0.5" role="group" aria-label="Валюта">
          <button
            v-for="currencyOption in currencies"
            :key="currencyOption"
            type="button"
            class="rounded-md px-1.5 py-1 text-[10px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50"
            :class="
              currency === currencyOption
                ? 'bg-page text-brand'
                : 'text-muted hover:text-ink'
            "
            :aria-pressed="currency === currencyOption"
            :disabled="currencyOption === 'USD' && !usdToKgsRate"
            @click="setCurrency(currencyOption)"
          >
            {{ currencyOption }}
          </button>
        </div>

        <a
          v-if="tel"
          :href="`tel:${tel.number}`"
          class="flex items-center gap-2 whitespace-nowrap text-[12px] font-semibold text-ink transition-colors hover:text-brand"
          :aria-label="`Позвонить в гостиницу: ${tel.formatted}`"
        >
          <svg
            class="h-4 w-4 text-brand"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            aria-hidden="true"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M3 5.5A2.5 2.5 0 0 1 5.5 3h2.1a1 1 0 0 1 .97.76l1.02 4.1a1 1 0 0 1-.5 1.1l-1.55.88a11 11 0 0 0 4.62 4.62l.88-1.55a1 1 0 0 1 1.1-.5l4.1 1.02a1 1 0 0 1 .76.97v2.1a2.5 2.5 0 0 1-2.5 2.5h-.5C9.1 19 5 14.9 5 8v-.5Z"
            />
          </svg>
          {{ tel.formatted }}
        </a>

        <RouterLink
          :to="accountPath"
          class="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[12px] font-semibold text-ink transition-colors hover:border-brand/30 hover:text-brand"
        >
          <span
            class="flex h-7 w-7 items-center justify-center rounded-full bg-page text-brand"
          >
            <svg
              class="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              aria-hidden="true"
            >
              <circle cx="12" cy="8" r="3.25" />
              <path stroke-linecap="round" d="M5.5 20a6.5 6.5 0 0 1 13 0" />
            </svg>
          </span>
          {{ accountLabel }}
        </RouterLink>
      </div>

      <button
        type="button"
        class="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-ink transition-colors hover:bg-page xl:hidden"
        :aria-expanded="menuOpen"
        aria-controls="mobile-navigation"
        :aria-label="menuOpen ? 'Закрыть меню' : 'Открыть меню'"
        @click="menuOpen = !menuOpen"
      >
        <svg
          v-if="!menuOpen"
          class="h-5 w-5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          aria-hidden="true"
        >
          <path stroke-linecap="round" d="M4 7h16M4 12h16M4 17h16" />
        </svg>
        <svg
          v-else
          class="h-5 w-5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          aria-hidden="true"
        >
          <path stroke-linecap="round" d="m6 6 12 12M18 6 6 18" />
        </svg>
      </button>
    </div>

    <Transition name="mobile-menu">
      <div
        v-if="menuOpen"
        id="mobile-navigation"
        class="mobile-menu-panel border-t border-slate-100 bg-white shadow-sm xl:hidden"
      >
        <div
          class="mobile-menu-content container space-y-3 py-3 sm:max-w-[720px] sm:space-y-4 sm:py-4"
        >
        <nav
          class="mobile-menu-item grid gap-1 sm:grid-cols-2 sm:gap-2"
          aria-label="Мобильная навигация"
        >
          <RouterLink
            v-for="item in navigation"
            :key="item.label"
            :to="item.to"
            class="min-h-11 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors sm:min-h-12"
            :class="
              isActive(item)
                ? 'bg-page text-brand'
                : 'text-slate-600 hover:bg-page hover:text-brand'
            "
            :aria-current="isActive(item) ? 'page' : undefined"
            @click="handleNavigationClick(item)"
          >
            {{ item.label }}
          </RouterLink>
        </nav>

        <div
          class="mobile-menu-item flex items-center justify-between gap-2 border-t border-slate-100 pt-3 sm:justify-start sm:gap-8 sm:pt-4"
        >
          <div
            class="flex items-center gap-0.5 sm:gap-1"
            role="group"
            aria-label="Язык"
          >
            <button
              v-for="language in languages"
              :key="language"
              type="button"
              class="min-h-10 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors sm:px-2.5"
              :class="
                activeLanguage === language
                  ? 'bg-page text-brand'
                  : 'text-muted hover:text-ink'
              "
              :aria-pressed="activeLanguage === language"
              @click="selectLanguage(language)"
            >
              {{ language }}
            </button>
          </div>

          <div
            class="flex items-center gap-0.5 sm:gap-1"
            role="group"
            aria-label="Валюта"
          >
            <button
              v-for="currencyOption in currencies"
              :key="currencyOption"
              type="button"
              class="min-h-10 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:px-2.5"
              :class="
                currency === currencyOption
                  ? 'bg-page text-brand'
                  : 'text-muted hover:text-ink'
              "
              :aria-pressed="currency === currencyOption"
              :disabled="currencyOption === 'USD' && !usdToKgsRate"
              @click="setCurrency(currencyOption)"
            >
              {{ currencyOption }}
            </button>
          </div>
        </div>

        <div
          class="mobile-menu-item flex flex-col gap-3 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between sm:pt-4"
        >
          <a
            v-if="tel"
            :href="`tel:${tel.number}`"
            class="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-ink hover:text-brand"
          >
            <svg
              class="h-4 w-4 text-brand"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              aria-hidden="true"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M3 5.5A2.5 2.5 0 0 1 5.5 3h2.1a1 1 0 0 1 .97.76l1.02 4.1a1 1 0 0 1-.5 1.1l-1.55.88a11 11 0 0 0 4.62 4.62l.88-1.55a1 1 0 0 1 1.1-.5l4.1 1.02a1 1 0 0 1 .76.97v2.1a2.5 2.5 0 0 1-2.5 2.5h-.5C9.1 19 5 14.9 5 8v-.5Z"
              />
            </svg>
            {{ tel.formatted }}
          </a>

          <RouterLink
            :to="accountPath"
            class="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand/90 sm:min-w-[120px]"
            @click="closeMenu"
          >
            <svg
              class="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              aria-hidden="true"
            >
              <circle cx="12" cy="8" r="3.25" />
              <path stroke-linecap="round" d="M5.5 20a6.5 6.5 0 0 1 13 0" />
            </svg>
            {{ accountLabel }}
          </RouterLink>
          </div>
        </div>
      </div>
    </Transition>
  </header>
</template>
