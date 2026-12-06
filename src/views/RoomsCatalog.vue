<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { RouterLink, useRoute } from "vue-router";
import AOS from "aos";
import { useCurrency } from "../composables/useCurrency.js";
import { subscribeToDataStore } from "../getDataStore.js";
import { showAppMessage } from "../utils/appMessage.js";
import {
  getRoomImageUrl,
  roomImageFallback,
} from "../utils/roomImage.js";

const { formatPrice } = useCurrency();
const route = useRoute();
const enableDesktopFilterAnimation = window
  .matchMedia("(min-width: 64rem)")
  .matches;
const rooms = ref([]);
const isLoading = ref(true);
const loadError = ref("");
let roomsUnsubscribe = null;
let hasInitialRoomData = false;
const filtersOpen = ref(false);
const filterTouchStart = ref(null);
const roomTypeBySearchCategory = new Map([
  ["standard", "standard"],
  ["luxury", "deluxe"],
  ["villa", "family"],
]);

function getQueryString(value) {
  return typeof value === "string" ? value : "";
}

function getGuestCountPerRoom(value) {
  const match = getQueryString(value).match(/^(\d+)-(\d+)-(\d+)$/);
  if (!match) return 0;

  const adults = Number(match[1]);
  const children = Number(match[2]);
  const roomCount = Number(match[3]);
  if (
    !Number.isInteger(adults) ||
    !Number.isInteger(children) ||
    !Number.isInteger(roomCount) ||
    roomCount < 1 ||
    adults + children < 1
  ) {
    return 0;
  }

  return Math.ceil((adults + children) / roomCount);
}

function isValidDateInput(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function formatSearchDate(value) {
  const [year, month, day] = value.split("-");
  return `${day}.${month}.${year}`;
}

const searchDateRange = computed(() => {
  const checkIn = getQueryString(route.query.checkIn);
  const checkOut = getQueryString(route.query.checkOut);
  if (
    !isValidDateInput(checkIn) ||
    !isValidDateInput(checkOut) ||
    checkOut <= checkIn
  ) {
    return "";
  }

  return `${formatSearchDate(checkIn)} — ${formatSearchDate(checkOut)}`;
});

const selectedGuestCount = ref(getGuestCountPerRoom(route.query.guests));
const initialRoomType = roomTypeBySearchCategory.get(
  getQueryString(route.query.category),
);
const selectedTypes = ref(initialRoomType ? [initialRoomType] : []);
const selectedAmenities = ref([]);
const selectedMealPlan = ref("");
const onlyAvailable = ref(Boolean(searchDateRange.value));
const sortBy = ref("popular");
const priceRange = ref({ min: 3000, max: 15000 });

const typeLabels = {
  standard: "Стандарт",
  deluxe: "Делюкс",
  family: "Семейный",
};

const mealPlanLabels = {
  roomOnly: "Только проживание",
  breakfast: "Завтрак включен",
  allInclusive: "Все включено",
};

const priceBounds = computed(() => {
  const prices = rooms.value.map((room) => room.price);
  return {
    min: Math.min(3000, ...prices),
    max: Math.max(15000, ...prices),
  };
});

const roomTypeOptions = computed(() => {
  const counts = new Map();
  rooms.value.forEach((room) => {
    counts.set(room.type, (counts.get(room.type) || 0) + 1);
  });

  return [...counts].map(([value, count]) => ({
    value,
    count,
    label: typeLabels[value] || value,
  }));
});

const amenityOptions = computed(() =>
  [...new Set(rooms.value.flatMap((room) => room.amenities))].sort((a, b) =>
    a.localeCompare(b, "ru"),
  ),
);

const mealPlanOptions = computed(() =>
  [...new Set(rooms.value.map((room) => room.mealPlan).filter(Boolean))].sort(),
);

const filteredRooms = computed(() => {
  const result = rooms.value.filter((room) => {
    if (room.price < priceRange.value.min || room.price > priceRange.value.max) {
      return false;
    }

    if (selectedGuestCount.value && room.maxGuests < selectedGuestCount.value) {
      return false;
    }

    if (selectedTypes.value.length && !selectedTypes.value.includes(room.type)) {
      return false;
    }

    if (
      selectedAmenities.value.some(
        (amenity) => !room.amenities.includes(amenity),
      )
    ) {
      return false;
    }

    if (selectedMealPlan.value && room.mealPlan !== selectedMealPlan.value) {
      return false;
    }

    return !onlyAvailable.value || room.isAvailable;
  });

  if (sortBy.value === "price") {
    return result.sort((a, b) => a.price - b.price);
  }

  if (sortBy.value === "rating") {
    return result.sort((a, b) => b.rating - a.rating);
  }

  return result.sort(
    (a, b) =>
      Number(Boolean(b.isPopular)) -
        Number(Boolean(a.isPopular)) ||
      b.rating - a.rating,
  );
});

function formatKgs(value) {
  return `${new Intl.NumberFormat("ru-RU", {
    maximumFractionDigits: 0,
  }).format(value)} KGS`;
}

function normalizeRoom(id, data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`Данные номера "${id}" имеют неверный формат.`);
  }

  const price = Number(data.price);
  const maxGuests = Number(data.maxGuests);
  const amenities = Array.isArray(data.amenities)
    ? data.amenities
    : data.amenities && typeof data.amenities === "object"
      ? Object.values(data.amenities)
      : null;

  if (
    typeof data.title !== "string" ||
    !data.title.trim() ||
    !Number.isFinite(price) ||
    !Number.isFinite(maxGuests) ||
    typeof data.area !== "string" ||
    typeof data.guests !== "string" ||
    typeof data.bed !== "string" ||
    !amenities ||
    !amenities.every((amenity) => typeof amenity === "string")
  ) {
    throw new Error(`Данные номера "${id}" заполнены некорректно.`);
  }

  const type = typeof data.type === "string" ? data.type : id.split("-")[0];
  const availableRooms =
    data.availableRooms === undefined
      ? data.available === false
        ? 0
        : 1
      : Number(data.availableRooms);
  const totalRooms = Number.isFinite(Number(data.totalRooms))
    ? Number(data.totalRooms)
    : availableRooms;
  const isBooked = data.booked === true || availableRooms <= 0;
  const isAvailable =
    !isBooked &&
    data.available !== false &&
    availableRooms > 0;
  const image =
    typeof data.image === "string" && data.image.trim()
      ? getRoomImageUrl(data.image)
      : typeof data.gallery?.main === "string" && data.gallery.main.trim()
        ? getRoomImageUrl(data.gallery.main)
        : "";

  return {
    ...data,
    id,
    type,
    price,
    maxGuests,
    amenities,
    image,
    imageAlt: data.imageAlt || data.title,
    isBooked,
    availableRooms,
    totalRooms,
    bookedCount:
      data.bookedCount === undefined
        ? Math.max(0, totalRooms - availableRooms)
        : Math.max(0, Number(data.bookedCount) || 0),
    isAvailable,
    rating: Number.isFinite(Number(data.rating)) ? Number(data.rating) : 0,
  };
}

function applyRooms(data) {
  try {
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new Error("Список номеров в Firebase имеет неверный формат.");
    }

    const entries = Object.entries(data);
    if (entries.length === 0) {
      throw new Error("В Firebase пока нет номеров.");
    }

    rooms.value = entries.map(([id, room]) => normalizeRoom(id, room));
    if (!hasInitialRoomData) {
      priceRange.value = { ...priceBounds.value };
      hasInitialRoomData = true;
    }
    loadError.value = "";
  } catch (error) {
    loadError.value = error.message;
    showAppMessage(error.message, "error");
  } finally {
    isLoading.value = false;
  }
}

function loadRooms() {
  try {
    roomsUnsubscribe = subscribeToDataStore(
      "rooms",
      applyRooms,
      (error) => {
        loadError.value = error.message;
        isLoading.value = false;
        showAppMessage(error.message, "error");
      },
    );
  } catch (error) {
    loadError.value = error.message;
    isLoading.value = false;
    showAppMessage(error.message, "error");
  }
}

function resetFilters() {
  priceRange.value = { ...priceBounds.value };
  selectedGuestCount.value = 0;
  selectedTypes.value = [];
  selectedAmenities.value = [];
  selectedMealPlan.value = "";
  onlyAvailable.value = false;
  sortBy.value = "popular";
}

function startFilterTouch(event) {
  const touch = event.changedTouches[0];
  filterTouchStart.value = { x: touch.clientX, y: touch.clientY };
}

function endFilterTouch(event) {
  if (!filterTouchStart.value) return;

  const touch = event.changedTouches[0];
  const deltaX = touch.clientX - filterTouchStart.value.x;
  const deltaY = touch.clientY - filterTouchStart.value.y;
  if (deltaX < -60 && Math.abs(deltaX) > Math.abs(deltaY)) {
    filtersOpen.value = false;
  }
  filterTouchStart.value = null;
}

onMounted(() => {
  AOS.refreshHard();
  loadRooms();
});

onBeforeUnmount(() => {
  roomsUnsubscribe?.();
});
</script>

<template>
  <main class="min-h-screen bg-slate-50">
    <div class="container max-w-7xl py-5 sm:py-7">
      <nav class="mb-4 text-xs text-slate-500" aria-label="Хлебные крошки">
        <RouterLink to="/" class="transition-colors hover:text-brand">
          Главная
        </RouterLink>
        <span class="mx-2" aria-hidden="true">/</span>
        <span class="font-medium text-ink">Номера</span>
      </nav>

      <header class="mb-5">
        <p class="mb-1 text-xs font-semibold uppercase tracking-wide text-brand">
          Intourist · Нарын
        </p>
        <h1 class="font-serif text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Каталог номеров
        </h1>
        <p class="mt-2 max-w-2xl text-sm leading-6 text-muted">
          Выберите подходящий номер для комфортного отдыха в горах.
        </p>
      </header>

      <button
        type="button"
        class="mb-4 inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-ink shadow-sm lg:hidden"
        :aria-expanded="filtersOpen"
        aria-controls="room-filters"
        @click="filtersOpen = !filtersOpen"
      >
        <svg
          class="h-4 w-4 text-brand"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          aria-hidden="true"
        >
          <path stroke-linecap="round" d="M4 6h16M7 12h10m-7 6h4" />
        </svg>
        {{ filtersOpen ? "Скрыть фильтры" : "Фильтры" }}
        <span class="rounded-full bg-blue-50 px-2 py-0.5 text-xs text-brand">
          {{ filteredRooms.length }}
        </span>
      </button>

      <div class="grid items-start gap-5 lg:grid-cols-[260px_minmax(0,1fr)] xl:gap-6">
        <div
          class="pointer-events-none invisible fixed inset-0 z-40 bg-slate-950/40 opacity-0 transition-opacity duration-300 ease-out motion-reduce:transition-none lg:hidden"
          :class="filtersOpen ? 'pointer-events-auto visible opacity-100' : ''"
          aria-hidden="true"
          @click="filtersOpen = false"
        ></div>
        <aside
          id="room-filters"
          class="fixed inset-y-0 left-0 z-50 flex h-dvh w-[min(90vw,360px)] touch-pan-y flex-col overflow-hidden border-r border-slate-100 bg-white p-4 shadow-xl transition-all duration-300 ease-out motion-reduce:transition-none lg:sticky lg:inset-x-auto lg:inset-y-auto lg:top-4 lg:bottom-auto lg:left-auto lg:z-auto lg:flex lg:h-fit lg:max-h-[calc(100vh-2rem)] lg:w-auto lg:rounded-xl lg:border lg:p-4 lg:shadow-sm lg:visible lg:translate-x-0 lg:opacity-100"
          :class="
            filtersOpen
              ? 'visible translate-x-0 opacity-100'
              : 'invisible -translate-x-full opacity-0'
          "
          :data-aos="enableDesktopFilterAnimation ? 'fade-right' : undefined"
          @touchstart.passive="startFilterTouch"
          @touchend.passive="endFilterTouch"
        >
          <div class="flex items-center justify-between gap-2">
            <h2 class="font-serif text-lg font-bold text-ink">Фильтры</h2>
            <div class="flex items-center gap-3">
              <button
                type="button"
                class="text-xs font-medium text-brand underline underline-offset-2 hover:text-blue-800"
                @click="resetFilters"
              >
                Сбросить
              </button>
              <button
                type="button"
                class="inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 lg:hidden"
                aria-label="Закрыть фильтры"
                @click="filtersOpen = false"
              >
                <svg
                  class="h-5 w-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  aria-hidden="true"
                >
                  <path stroke-linecap="round" d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
          </div>

          <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain lg:overflow-y-auto lg:pr-1">
          <fieldset class="mt-5 border-b border-slate-100 pb-4">
            <legend class="mb-3 text-sm font-semibold text-ink">
              Цена за ночь
            </legend>
            <div class="grid grid-cols-2 gap-2">
              <label class="text-xs text-muted">
                От
                <input
                  v-model.number="priceRange.min"
                  class="mt-1 min-h-10 w-full rounded-lg border border-slate-200 px-2 text-sm text-ink focus:border-brand focus:outline-none"
                  type="number"
                  :min="priceBounds.min"
                  :max="priceRange.max"
                  step="500"
                  aria-label="Минимальная цена в KGS"
                />
              </label>
              <label class="text-xs text-muted">
                До
                <input
                  v-model.number="priceRange.max"
                  class="mt-1 min-h-10 w-full rounded-lg border border-slate-200 px-2 text-sm text-ink focus:border-brand focus:outline-none"
                  type="number"
                  :min="priceRange.min"
                  :max="priceBounds.max"
                  step="500"
                  aria-label="Максимальная цена в KGS"
                />
              </label>
            </div>
            <p class="mt-2 text-[11px] text-muted">
              {{ formatKgs(priceRange.min) }} — {{ formatKgs(priceRange.max) }}
            </p>
          </fieldset>

          <fieldset class="border-b border-slate-100 py-4">
            <legend class="mb-3 text-sm font-semibold text-ink">
              Количество гостей
            </legend>
            <div class="flex flex-wrap gap-2">
              <button
                v-for="option in [
                  { label: 'Любое', value: 0 },
                  { label: '1 гость', value: 1 },
                  { label: '2 гостя', value: 2 },
                  { label: '3–4 гостя', value: 3 },
                  { label: 'Семья 4+', value: 4 },
                ]"
                :key="option.value"
                type="button"
                class="min-h-9 rounded-full px-3 text-xs font-medium transition-colors"
                :class="
                  selectedGuestCount === option.value
                    ? 'bg-brand text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-blue-50'
                "
                :aria-pressed="selectedGuestCount === option.value"
                @click="selectedGuestCount = option.value"
              >
                {{ option.label }}
              </button>
            </div>
          </fieldset>

          <fieldset class="border-b border-slate-100 py-4">
            <legend class="mb-3 text-sm font-semibold text-ink">
              Тип номера
            </legend>
            <div class="space-y-2.5">
              <label
                v-for="option in roomTypeOptions"
                :key="option.value"
                class="flex cursor-pointer items-center gap-2 text-sm text-slate-700"
              >
                <input
                  v-model="selectedTypes"
                  class="h-4 w-4 accent-brand"
                  type="checkbox"
                  :value="option.value"
                />
                <span class="flex-1">{{ option.label }}</span>
                <span class="text-xs text-muted">{{ option.count }}</span>
              </label>
            </div>
          </fieldset>

          <fieldset class="border-b border-slate-100 py-4">
            <legend class="mb-3 text-sm font-semibold text-ink">
              Удобства номера
            </legend>
            <div class="max-h-56 space-y-2.5 overflow-y-auto pr-1">
              <label
                v-for="amenity in amenityOptions"
                :key="amenity"
                class="flex cursor-pointer items-start gap-2 text-sm text-slate-700"
              >
                <input
                  v-model="selectedAmenities"
                  class="mt-0.5 h-4 w-4 shrink-0 accent-brand"
                  type="checkbox"
                  :value="amenity"
                />
                <span>{{ amenity }}</span>
              </label>
            </div>
          </fieldset>

          <fieldset class="border-b border-slate-100 py-4">
            <legend class="mb-3 text-sm font-semibold text-ink">Питание</legend>
            <div class="space-y-2.5">
              <label class="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                <input
                  v-model="selectedMealPlan"
                  class="h-4 w-4 accent-brand"
                  type="radio"
                  value=""
                />
                Все варианты
              </label>
              <label
                v-for="mealPlan in mealPlanOptions"
                :key="mealPlan"
                class="flex cursor-pointer items-center gap-2 text-sm text-slate-700"
              >
                <input
                  v-model="selectedMealPlan"
                  class="h-4 w-4 accent-brand"
                  type="radio"
                  :value="mealPlan"
                />
                {{ mealPlanLabels[mealPlan] || mealPlan }}
              </label>
              <p v-if="!mealPlanOptions.length" class="text-xs leading-5 text-muted">
                В данных номеров варианты питания пока не указаны.
              </p>
            </div>
          </fieldset>

          <label class="flex cursor-pointer items-start gap-2 pt-4 text-sm text-slate-700">
            <input
              v-model="onlyAvailable"
              class="mt-0.5 h-4 w-4 accent-brand"
              type="checkbox"
            />
            <span>Только доступные номера</span>
          </label>
          </div>

          <div class="border-t border-slate-100 bg-white pt-3 lg:hidden">
            <button
              type="button"
              class="min-h-11 w-full rounded-lg bg-brand px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-800"
              @click="filtersOpen = false"
            >
              Применить
            </button>
          </div>
        </aside>

        <section class="min-w-0" aria-labelledby="room-results-heading">
          <div
            class="mb-4 flex flex-col gap-4 rounded-xl border border-slate-100 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-5"
          >
            <div>
              <h2
                id="room-results-heading"
                class="font-serif text-lg font-bold text-ink sm:text-xl"
              >
                Доступные номера
              </h2>
              <p class="mt-1 text-xs text-muted">
                Найдено {{ filteredRooms.length }} из {{ rooms.length }} номеров
              </p>
              <p v-if="searchDateRange" class="mt-1 text-xs text-muted">
                Даты проживания: {{ searchDateRange }}
              </p>
            </div>

            <div
              class="flex flex-wrap items-center gap-2"
              role="group"
              aria-label="Сортировка номеров"
            >
              <span class="mr-1 text-xs text-muted">Сортировка:</span>
              <button
                v-for="option in [
                  { label: 'Популярные', value: 'popular' },
                  { label: 'Сначала дешевле', value: 'price' },
                  { label: 'По рейтингу', value: 'rating' },
                ]"
                :key="option.value"
                type="button"
                class="min-h-9 rounded-lg px-3 text-xs font-medium transition-colors"
                :class="
                  sortBy === option.value
                    ? 'bg-blue-50 text-brand ring-1 ring-blue-100'
                    : 'text-slate-600 hover:bg-slate-100'
                "
                :aria-pressed="sortBy === option.value"
                @click="sortBy = option.value"
              >
                {{ option.label }}
              </button>
            </div>
          </div>

          <div
            v-if="isLoading"
            class="rounded-xl border border-slate-100 bg-white p-10 text-center text-sm text-muted"
            role="status"
          >
            Загружаем номера из Firebase...
          </div>
          <div
            v-else-if="loadError"
            class="rounded-xl border border-red-100 bg-white p-8 text-center text-sm text-red-700"
            role="alert"
          >
            {{ loadError }}
          </div>
          <div
            v-else-if="!filteredRooms.length"
            class="rounded-xl border border-slate-100 bg-white p-10 text-center"
          >
            <h3 class="font-semibold text-ink">Номера не найдены</h3>
            <p class="mt-2 text-sm text-muted">
              Измените условия фильтрации или сбросьте фильтры.
            </p>
            <button
              type="button"
              class="mt-4 text-sm font-semibold text-brand underline underline-offset-4"
              @click="resetFilters"
            >
              Сбросить фильтры
            </button>
          </div>

          <div v-else class="space-y-4">
            <article
              v-for="room in filteredRooms"
              :key="room.id"
              data-aos="zoom-in"
              class="grid overflow-hidden rounded-xl border border-slate-100 bg-white shadow-sm transition-shadow hover:shadow-md sm:grid-cols-[minmax(210px,0.42fr)_minmax(0,0.58fr)]"
            >
              <div class="relative min-h-56 bg-slate-200 sm:min-h-[280px]">
                <img
                  v-if="room.image"
                  class="absolute inset-0 h-full w-full object-cover"
                  :src="room.image"
                  :alt="room.imageAlt"
                  loading="lazy"
                  @error="room.image = room.image === roomImageFallback ? '' : roomImageFallback"
                />
                <span
                  v-else
                  class="absolute inset-0 flex items-center justify-center text-sm text-slate-500"
                >
                  Фото номера не загружено
                </span>
                <span
                  v-if="room.isPopular"
                  class="absolute left-3 top-3 rounded-full bg-brand px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-white shadow-sm"
                >
                  Популярный выбор
                </span>
                <span
                  v-if="room.building"
                  class="absolute bottom-3 left-3 rounded-md bg-white/90 px-2.5 py-1 text-[10px] font-medium text-slate-700 shadow-sm"
                >
                  {{ room.building }}
                </span>
              </div>

              <div class="flex min-w-0 flex-col p-4 sm:p-5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="text-[11px] font-semibold uppercase tracking-wide text-brand">
                    {{ typeLabels[room.type] || room.type }}
                  </span>
                  <span
                    class="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-semibold text-brand"
                  >
                    <span aria-hidden="true">✓</span>
                    {{
                      room.isBooked
                        ? "Забронирован"
                        : room.bookedCount
                          ? `Забронировано ${room.bookedCount} · осталось ${room.availableRooms}`
                          : room.isAvailable
                            ? room.availableRooms > 1
                              ? `Доступно ${room.availableRooms} номера`
                              : "Доступен для бронирования"
                            : "Нет свободных номеров"
                    }}
                  </span>
                </div>

                <h3 class="mt-2 font-serif text-lg font-bold leading-snug text-ink sm:text-xl">
                  {{ room.title }}
                </h3>
                <p v-if="room.view" class="mt-1 text-xs text-muted">
                  Панорамный вид: {{ room.view }}
                </p>
                <p class="mt-3 line-clamp-3 text-sm leading-6 text-slate-600">
                  {{ room.description }}
                </p>

                <ul class="mt-4 flex flex-wrap gap-2">
                  <li
                    v-for="spec in [
                      room.guests,
                      room.bed,
                      room.area,
                      room.terraceAreaM2 ? `Терраса ${room.terraceAreaM2} м²` : '',
                    ].filter(Boolean)"
                    :key="spec"
                    class="rounded-md bg-slate-100 px-2.5 py-1.5 text-[11px] font-medium text-slate-700"
                  >
                    {{ spec }}
                  </li>
                </ul>

                <ul class="mt-4 flex flex-wrap gap-x-3 gap-y-2">
                  <li
                    v-for="amenity in room.amenities.slice(0, 6)"
                    :key="amenity"
                    class="text-[11px] text-slate-600"
                  >
                    <span class="mr-1 text-brand" aria-hidden="true">✓</span>
                    {{ amenity }}
                  </li>
                </ul>

                <div
                  class="mt-auto flex flex-col gap-4 border-t border-slate-100 pt-4 sm:flex-row sm:items-end sm:justify-between"
                >
                  <div>
                    <p v-if="room.rating" class="mb-1 text-xs text-amber-700">
                      ★ {{ room.rating.toFixed(2) }}
                      <span v-if="room.reviewsCount" class="text-muted">
                        ({{ room.reviewsCount }} отзывов)
                      </span>
                    </p>
                    <p class="room-price">
                      {{ formatPrice(room.price) }}
                      <span class="text-xs font-normal text-muted">/ ночь</span>
                    </p>
                  </div>
                  <RouterLink
                    :to="{ name: 'room-info', params: { id: room.id } }"
                    class="inline-flex min-h-11 items-center justify-center rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800"
                  >
                    Подробнее
                  </RouterLink>
                </div>
              </div>
            </article>
          </div>
        </section>
      </div>
    </div>
  </main>
</template>
