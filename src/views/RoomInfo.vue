<script setup>
import { computed, nextTick, ref, shallowRef, watch } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { Swiper, SwiperSlide } from "swiper/vue";
import { Thumbs } from "swiper/modules";
import AOS from "aos";
import "swiper/css";
import { useCurrency } from "../composables/useCurrency.js";
import { getDataStore } from "../getDataStore.js";
import { getContactPhone } from "../utils/contactPhone.js";
import { showAppMessage } from "../utils/appMessage.js";
import {
  getRoomImageUrl,
  roomImageFallback,
} from "../utils/roomImage.js";

const route = useRoute();
const { formatPrice } = useCurrency();
const room = ref(null);
const isLoading = ref(true);
const loadError = ref("");
const whatsappNumber = ref("");
const contactError = ref("");
const thumbnailsGallery = shallowRef(null);

function toDateInputValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDays(value, days) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return toDateInputValue(date);
}

const today = toDateInputValue(new Date());
const checkIn = ref(today);
const checkOut = ref(addDays(today, 1));
const guestCount = ref(2);
const checkOutMin = computed(() => addDays(checkIn.value, 1));

const galleryImages = computed(() => room.value?.galleryImages || []);
const thumbnailsConfig = computed(() => ({
  swiper:
    thumbnailsGallery.value && !thumbnailsGallery.value.destroyed
      ? thumbnailsGallery.value
      : null,
}));

const nights = computed(() => {
  if (!checkIn.value || !checkOut.value || checkOut.value <= checkIn.value) {
    return 0;
  }

  const start = new Date(`${checkIn.value}T00:00:00`);
  const end = new Date(`${checkOut.value}T00:00:00`);
  return Math.round((end.getTime() - start.getTime()) / 86400000);
});
const totalPrice = computed(
  () => (room.value?.price || 0) * nights.value,
);
const nightsLabel = computed(() => {
  const lastTwoDigits = nights.value % 100;
  const lastDigit = nights.value % 10;

  if (lastTwoDigits >= 11 && lastTwoDigits <= 14) return "ночей";
  if (lastDigit === 1) return "ночь";
  if (lastDigit >= 2 && lastDigit <= 4) return "ночи";
  return "ночей";
});
function getGuestLabel(count) {
  const lastTwoDigits = count % 100;
  const lastDigit = count % 10;

  if (lastTwoDigits >= 11 && lastTwoDigits <= 14) return "гостей";
  if (lastDigit === 1) return "гость";
  if (lastDigit >= 2 && lastDigit <= 4) return "гостя";
  return "гостей";
}
const amenityCategoryLabels = {
  bedroomAndComfort: "Спальня и комфорт",
  technologyAndConnectivity: "Техника и связь",
  bathroom: "Ванная комната",
  foodAndDrinks: "Еда и напитки",
};
const whatsappLink = computed(() => {
  if (!room.value || !whatsappNumber.value || !nights.value) return "";

  const message = [
    "Здравствуйте! Хочу забронировать номер.",
    `Номер: ${room.value.title}`,
    `Заезд: ${formatDate(checkIn.value)}`,
    `Выезд: ${formatDate(checkOut.value)}`,
    `Гостей: ${guestCount.value}`,
    `Ночей: ${nights.value}`,
    `Стоимость: ${formatPrice(totalPrice.value)}`,
  ].join("\n");

  return `https://wa.me/${whatsappNumber.value}?text=${encodeURIComponent(message)}`;
});

function normalizeRoom(id, data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`Данные номера "${id}" имеют неверный формат.`);
  }

  const price = Number(data.price);
  const maxGuests = Number(data.maxGuests);
  if (
    typeof data.title !== "string" ||
    !data.title.trim() ||
    !Number.isFinite(price) ||
    price < 0 ||
    !Number.isFinite(maxGuests) ||
    maxGuests < 1
  ) {
    throw new Error(`Данные номера "${id}" заполнены некорректно.`);
  }

  const gallery = data.gallery && typeof data.gallery === "object"
    ? Object.entries(data.gallery)
    : [];
  const mainImage =
    typeof data.image === "string" && data.image.trim()
      ? data.image
      : gallery.find(([key]) => key === "main")?.[1];
  const images = [
    mainImage,
    ...gallery.filter(([key]) => key !== "main").map(([, image]) => image),
  ]
    .filter((image) => typeof image === "string" && image.trim())
    .map(getRoomImageUrl);

  return {
    ...data,
    id,
    title: data.title.trim(),
    price,
    maxGuests: Math.floor(maxGuests),
    amenities: Array.isArray(data.amenities)
      ? data.amenities.filter((amenity) => typeof amenity === "string")
      : [],
    galleryImages: images.length ? images : [roomImageFallback],
    rating: Number.isFinite(Number(data.rating)) ? Number(data.rating) : 0,
    isAvailable:
      data.available !== false &&
      (data.availableRooms === undefined || Number(data.availableRooms) > 0),
  };
}

async function loadRoom(id) {
  isLoading.value = true;
  room.value = null;
  loadError.value = "";

  try {
    const data = await getDataStore("rooms");
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new Error("Список номеров в Firebase имеет неверный формат.");
    }

    if (!Object.prototype.hasOwnProperty.call(data, id)) {
      throw new Error("Такой номер не найден.");
    }

    room.value = normalizeRoom(id, data[id]);
    guestCount.value = Math.min(2, room.value.maxGuests);
  } catch (error) {
    loadError.value = error.message;
    showAppMessage(error.message, "error");
  } finally {
    isLoading.value = false;
    await nextTick();
    AOS.refreshHard();
  }
}

async function loadWhatsappNumber() {
  try {
    const { whatsappNumber: number } = await getContactPhone();
    whatsappNumber.value = number;
  } catch (error) {
    contactError.value = error.message;
    showAppMessage(error.message, "error");
  }
}

function ensureCheckoutAfterCheckIn() {
  if (checkOut.value <= checkIn.value) {
    checkOut.value = checkOutMin.value;
  }
}

function formatDate(value) {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(`${value}T00:00:00`));
}

function setThumbnailsGallery(swiper) {
  thumbnailsGallery.value = swiper;
}

function replaceBrokenImage(index) {
  if (room.value) room.value.galleryImages[index] = roomImageFallback;
}

watch(
  () => route.params.id,
  (id) => loadRoom(String(id || "")),
  { immediate: true },
);

loadWhatsappNumber();
</script>

<template>
  <main class="room-info-page min-h-screen bg-page">
    <div class="container max-w-7xl py-5 sm:py-7">
      <nav class="mb-4 text-xs text-muted" aria-label="Хлебные крошки">
        <RouterLink to="/" class="transition-colors hover:text-brand">
          Главная
        </RouterLink>
        <span class="mx-2" aria-hidden="true">/</span>
        <RouterLink to="/rooms" class="transition-colors hover:text-brand">
          Номера
        </RouterLink>
        <span class="mx-2" aria-hidden="true">/</span>
        <span class="font-medium text-ink">
          {{ room?.title || "Информация о номере" }}
        </span>
      </nav>

      <div
        v-if="isLoading"
        class="rounded-xl border border-slate-100 bg-white p-10 text-center text-sm text-muted"
        role="status"
      >
        Загружаем информацию о номере из Firebase...
      </div>
      <div
        v-else-if="loadError"
        class="rounded-xl border border-red-100 bg-white p-8 text-center"
        role="alert"
      >
        <p class="text-sm text-red-700">{{ loadError }}</p>
        <RouterLink
          to="/rooms"
          class="mt-4 inline-flex min-h-10 items-center text-sm font-semibold text-brand hover:underline"
        >
          Вернуться к номерам
        </RouterLink>
      </div>

      <template v-else-if="room">
        <header class="mb-4" data-aos="fade-down">
          <div class="mb-2 flex flex-wrap items-center gap-2">
            <span class="badge">
              {{ room.isAvailable ? "Свободный номер" : "Нет свободных номеров" }}
            </span>
            <span v-if="room.view" class="rounded-full bg-white px-3 py-1 text-[11px] text-slate-600 shadow-sm">
              Вид {{ room.view }}
            </span>
            <span v-if="room.rating" class="text-xs font-semibold text-amber-700">
              ★ {{ room.rating.toFixed(2) }}
              <span v-if="room.reviewsCount" class="font-normal text-muted">
                ({{ room.reviewsCount }} отзывов)
              </span>
            </span>
          </div>
          <h1 class="max-w-4xl font-serif text-2xl font-bold leading-tight tracking-tight text-ink sm:text-3xl lg:text-4xl">
            {{ room.title }}
          </h1>
          <p v-if="room.building" class="mt-2 text-sm text-muted">
            {{ room.building }}
          </p>
        </header>

        <section
          class="room-info-gallery mb-5"
          aria-label="Фотографии номера"
          data-aos="zoom-in"
          data-aos-delay="100"
        >
          <Swiper
            class="room-info-main-swiper"
            :modules="[Thumbs]"
            :thumbs="thumbnailsConfig"
            :space-between="12"
            :a11y="{ enabled: true }"
          >
            <SwiperSlide
              v-for="(image, index) in galleryImages"
              :key="`main-${index}`"
              class="room-info-main-slide"
            >
              <img
                :src="image"
                :alt="`${room.imageAlt || room.title} — фото ${index + 1}`"
                @error="replaceBrokenImage(index)"
              />
            </SwiperSlide>
          </Swiper>
          <Swiper
            class="room-info-thumbnails"
            :modules="[Thumbs]"
            :slides-per-view="Math.min(3, galleryImages.length)"
            :space-between="12"
            :watch-slides-progress="true"
            :a11y="{ enabled: true }"
            @swiper="setThumbnailsGallery"
          >
            <SwiperSlide
              v-for="(image, index) in galleryImages"
              :key="`thumbnail-${index}`"
              class="room-info-thumbnail-slide"
            >
              <img
                :src="image"
                :alt="`Показать фото ${index + 1}: ${room.title}`"
                @error="replaceBrokenImage(index)"
              />
            </SwiperSlide>
          </Swiper>
        </section>

        <section class="room-info-facts mb-5" aria-label="Характеристики номера">
          <article class="room-info-fact" data-aos="fade-up">
            <span class="room-info-fact-icon" aria-hidden="true">⌂</span>
            <strong>{{ room.area || (room.areaM2 ? `${room.areaM2} м²` : "—") }}</strong>
            <span>Площадь номера</span>
          </article>
          <article class="room-info-fact" data-aos="fade-up" data-aos-delay="80">
            <span class="room-info-fact-icon" aria-hidden="true">♙</span>
            <strong>{{ room.guests || `До ${room.maxGuests} гостей` }}</strong>
            <span>Максимум гостей</span>
          </article>
          <article class="room-info-fact" data-aos="fade-up" data-aos-delay="160">
            <span class="room-info-fact-icon" aria-hidden="true">▰</span>
            <strong>{{ room.bed || "Комфортная кровать" }}</strong>
            <span>Спальные места</span>
          </article>
          <article
            v-if="room.terraceAreaM2"
            class="room-info-fact"
            data-aos="fade-up"
            data-aos-delay="240"
          >
            <span class="room-info-fact-icon" aria-hidden="true">♧</span>
            <strong>Терраса {{ room.terraceAreaM2 }} м²</strong>
            <span>Приватное пространство</span>
          </article>
          <article
            v-else
            class="room-info-fact"
            data-aos="fade-up"
            data-aos-delay="240"
          >
            <span class="room-info-fact-icon" aria-hidden="true">⌖</span>
            <strong>{{ room.view || "Уютный отдых" }}</strong>
            <span>{{ room.view ? "Вид из номера" : "Особенности номера" }}</span>
          </article>
        </section>

        <div class="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px] xl:gap-6">
          <div class="min-w-0 space-y-5">
            <section
              class="room-info-panel"
              aria-labelledby="room-description-title"
              data-aos="fade-up"
            >
              <h2 id="room-description-title" class="room-info-section-title">
                {{ room.descriptionTitle || "Аутентичный уют в окружении природы" }}
              </h2>
              <p class="mt-3 whitespace-pre-line text-sm leading-6 text-slate-600">
                {{ room.description || "Продуманный комфорт и спокойная атмосфера для вашего отдыха." }}
              </p>
              <div v-if="room.policies?.cancellation" class="room-info-highlight mt-4">
                <span class="room-info-highlight-icon" aria-hidden="true">✓</span>
                <div>
                  <strong class="block text-xs font-semibold text-ink">Гибкие условия бронирования</strong>
                  <span class="mt-1 block text-xs leading-5 text-muted">
                    {{ room.policies.cancellation }}
                  </span>
                </div>
              </div>
            </section>

            <section
              class="room-info-panel"
              aria-labelledby="room-amenities-title"
              data-aos="fade-up"
            >
              <h2 id="room-amenities-title" class="room-info-section-title">
                Удобства и оснащение номера
              </h2>
              <p class="mt-1 text-xs text-muted">
                Всё необходимое для комфортного отдыха и работы.
              </p>

              <div
                v-if="room.amenitiesByCategory && typeof room.amenitiesByCategory === 'object'"
                class="room-info-amenity-groups mt-4"
              >
                <section
                  v-for="(items, category) in room.amenitiesByCategory"
                  :key="category"
                  class="room-info-amenity-group"
                >
                  <h3>
                    {{ amenityCategoryLabels[category] || category }}
                  </h3>
                  <ul>
                    <li v-for="amenity in items" :key="amenity">✓ {{ amenity }}</li>
                  </ul>
                </section>
              </div>
              <ul v-else class="room-info-amenities mt-4">
                <li v-for="amenity in room.amenities" :key="amenity">
                  <span aria-hidden="true">✓</span>
                  {{ amenity }}
                </li>
                <li v-if="!room.amenities.length" class="text-muted">
                  Информация об удобствах пока не добавлена.
                </li>
              </ul>
            </section>

            <section
              v-if="room.policies"
              class="room-info-panel"
              aria-labelledby="room-policies-title"
              data-aos="fade-up"
            >
              <h2 id="room-policies-title" class="room-info-section-title">
                Правила проживания
              </h2>
              <dl class="room-info-policies mt-3">
                <template v-if="room.policies.checkIn">
                  <dt>Заезд</dt><dd>с {{ room.policies.checkIn }}</dd>
                </template>
                <template v-if="room.policies.checkOut">
                  <dt>Выезд</dt><dd>до {{ room.policies.checkOut }}</dd>
                </template>
                <template v-if="room.policies.quietHours">
                  <dt>Тихие часы</dt><dd>{{ room.policies.quietHours }}</dd>
                </template>
                <template v-if="room.policies.pets">
                  <dt>Питомцы</dt><dd>{{ room.policies.pets }}</dd>
                </template>
                <template v-if="room.policies.smoking">
                  <dt>Курение</dt><dd>{{ room.policies.smoking }}</dd>
                </template>
              </dl>
            </section>
          </div>

          <aside
            class="room-info-booking"
            aria-label="Бронирование номера"
            data-aos="fade-left"
          >
            <div class="room-info-booking-price">
              <strong>{{ formatPrice(room.price) }}</strong>
              <span>/ ночь</span>
            </div>
            <span class="room-info-rate-note">Лучшая цена при бронировании напрямую</span>

            <form class="mt-4 space-y-3" @submit.prevent>
              <label class="room-info-field">
                <span>Дата заезда</span>
                <input
                  v-model="checkIn"
                  type="date"
                  :min="today"
                  required
                  @change="ensureCheckoutAfterCheckIn"
                />
              </label>
              <label class="room-info-field">
                <span>Дата выезда</span>
                <input
                  v-model="checkOut"
                  type="date"
                  :min="checkOutMin"
                  required
                />
              </label>
              <label class="room-info-field">
                <span>Количество гостей</span>
                <select v-model.number="guestCount">
                  <option
                    v-for="count in room.maxGuests"
                    :key="count"
                    :value="count"
                  >
                    {{ count }}
                    {{ getGuestLabel(count) }}
                  </option>
                </select>
              </label>
            </form>

            <div class="room-info-total">
              <span>{{ nights }} {{ nightsLabel }}</span>
              <strong>{{ formatPrice(totalPrice) }}</strong>
            </div>
            <p class="mb-3 text-[10px] leading-4 text-muted">
              Итоговая стоимость подтверждается при бронировании.
            </p>
            <a
              class="btn-primary w-full !rounded-lg !text-xs"
              :class="{ 'pointer-events-none opacity-50': !whatsappLink || !room.isAvailable }"
              :href="whatsappLink || undefined"
              target="_blank"
              rel="noopener noreferrer"
              :aria-disabled="!whatsappLink || !room.isAvailable"
            >
              <span aria-hidden="true">▣</span>
              {{ room.isAvailable ? "Забронировать номер" : "Нет свободных номеров" }}
            </a>
            <p v-if="contactError" class="mt-2 text-xs leading-5 text-red-700" role="alert">
              Не удалось загрузить контакт для бронирования.
            </p>
            <p class="mt-3 text-center text-[10px] text-muted">
              <template v-if="room.policies?.checkIn && room.policies?.checkOut">
                Заезд с {{ room.policies.checkIn }} · выезд до {{ room.policies.checkOut }}
              </template>
              <template v-else>
                Без предоплаты · подтверждение через WhatsApp
              </template>
            </p>
            <div class="room-info-booking-help">
              <span aria-hidden="true">ⓘ</span>
              <p>
                Напишите нам в WhatsApp — подтвердим наличие номера и детали проживания.
              </p>
            </div>
          </aside>
        </div>
      </template>
    </div>
  </main>
</template>
