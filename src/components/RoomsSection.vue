<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { RouterLink } from "vue-router";
import { Swiper, SwiperSlide } from "swiper/vue";
import { Autoplay, Pagination } from "swiper/modules";
import AOS from "aos";
import "swiper/css";
import "swiper/css/pagination";

import { useCurrency } from "../composables/useCurrency.js";
import { subscribeToDataStore } from "../getDataStore.js";
import { showAppMessage } from "../utils/appMessage.js";
import {
  getRoomImageUrl,
  roomImageFallback,
} from "../utils/roomImage.js";

const { formatPrice } = useCurrency();
const rooms = ref([]);
const isLoading = ref(true);
const loadError = ref("");
const sliderElement = ref(null);
let sliderInstance = null;
let sliderObserver = null;
let roomsUnsubscribe = null;
let sliderIsVisible = false;
const prefersReducedMotion = window.matchMedia(
  "(prefers-reduced-motion: reduce)",
).matches;

const sectionContent = {
  id: "rooms",
  eyebrow: "Каталог номеров",
  title: "Популярные номера для бронирования",
  description:
    "Оборудованы ортопедическими матрасами, климат-контролем и панорамным остеклением.",
  allRooms: "Все номера",
};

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
      : [];
  if (
    typeof data.title !== "string" ||
    !data.title.trim() ||
    !Number.isFinite(price) ||
    !Number.isFinite(maxGuests) ||
    !amenities.every((amenity) => typeof amenity === "string")
  ) {
    throw new Error(`Данные номера "${id}" заполнены некорректно.`);
  }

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
  const image =
    typeof data.image === "string" && data.image.trim()
      ? getRoomImageUrl(data.image)
      : typeof data.gallery?.main === "string"
        ? getRoomImageUrl(data.gallery.main)
        : "";

  return {
    id,
    title: data.title,
    image,
    imageAlt:
      typeof data.imageAlt === "string" && data.imageAlt.trim()
        ? data.imageAlt.trim()
        : data.title,
    building: data.building || "",
    guests: data.guests || `До ${maxGuests} гостей`,
    area:
      data.area ||
      (Number.isFinite(Number(data.areaM2)) ? `${data.areaM2} м²` : ""),
    bed: data.bed || "",
    amenities,
    price,
    isBooked,
    availableRooms,
    totalRooms,
    bookedCount:
      data.bookedCount === undefined
        ? Math.max(0, totalRooms - availableRooms)
        : Math.max(0, Number(data.bookedCount) || 0),
    isAvailable:
      !isBooked &&
      data.available !== false &&
      availableRooms > 0,
  };
}

async function applyRooms(data) {
  try {
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new Error("Список номеров в Firebase имеет неверный формат.");
    }

    const entries = Object.entries(data);
    if (!entries.length) {
      throw new Error("В Firebase пока нет номеров.");
    }

    rooms.value = entries.map(([id, room]) => normalizeRoom(id, room));
    loadError.value = "";
  } catch (error) {
    loadError.value = error.message;
    showAppMessage(error.message, "error");
  } finally {
    isLoading.value = false;
    await nextTick();
    AOS.refreshHard();
  }
}

function loadRooms() {
  try {
    roomsUnsubscribe = subscribeToDataStore(
      "rooms",
      (data) => void applyRooms(data),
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

function handleSwiper(swiper) {
  sliderInstance = swiper;
  if (!sliderIsVisible || prefersReducedMotion) {
    swiper.autoplay.stop();
  }
}

function observeSlider() {
  if (!sliderElement.value) return;

  if (typeof IntersectionObserver === "undefined") {
    sliderIsVisible = true;
    sliderInstance?.autoplay.start();
    return;
  }

  sliderObserver = new IntersectionObserver(([entry]) => {
    sliderIsVisible = entry.isIntersecting;
    if (!sliderInstance || prefersReducedMotion) return;

    if (sliderIsVisible) {
      sliderInstance.autoplay.start();
    } else {
      sliderInstance.autoplay.stop();
    }
  }, { threshold: 0.2 });

  sliderObserver.observe(sliderElement.value);
}

onMounted(() => {
  observeSlider();
  loadRooms();
});

onBeforeUnmount(() => {
  roomsUnsubscribe?.();
  sliderObserver?.disconnect();
  if (sliderInstance && !sliderInstance.destroyed) {
    sliderInstance.autoplay.stop();
  }
});

const autoplayOptions = {
  delay: 1000,
  disableOnInteraction: false,
  pauseOnMouseEnter: true,
};

const swiperBreakpoints = {
  640: {
    slidesPerView: 2,
    spaceBetween: 16,
  },
  1024: {
    slidesPerView: 3,
    spaceBetween: 20,
  },
};
</script>

<template>
  <section
    class="rooms-section section bg-page"
    :aria-labelledby="`${sectionContent.id}-title`"
  >
    <div class="container">
      <div class="rooms-heading">
        <div data-aos="fade-right">
          <p class="rooms-eyebrow">{{ sectionContent.eyebrow }}</p>
          <h2 :id="`${sectionContent.id}-title`" class="rooms-title">
            {{ sectionContent.title }}
          </h2>
          <p class="rooms-description">{{ sectionContent.description }}</p>
        </div>
        <RouterLink class="rooms-all-link" to="/rooms" data-aos="fade-left">
          {{ sectionContent.allRooms }}
          <span aria-hidden="true">↗</span>
        </RouterLink>
      </div>

      <div ref="sliderElement">
        <p v-if="isLoading" class="py-8 text-center text-sm text-muted" role="status">
          Загружаем номера...
        </p>
        <p v-else-if="loadError" class="py-8 text-center text-sm text-red-700" role="alert">
          {{ loadError }}
        </p>
        <Swiper
          v-else-if="rooms.length"
          class="rooms-swiper"
          :modules="[Pagination, Autoplay]"
          :slides-per-view="1.08"
          :space-between="14"
          :breakpoints="swiperBreakpoints"
          :pagination="{ clickable: true, dynamicBullets: true }"
          :autoplay="rooms.length > 1 ? autoplayOptions : false"
          :speed="700"
          :a11y="{ enabled: true }"
          @swiper="handleSwiper"
        >
          <SwiperSlide
            v-for="(room, index) in rooms"
            :key="room.id"
          >
            <article
              class="room-card"
              data-aos="zoom-in"
              :data-aos-delay="Math.min(index * 100, 300)"
            >
              <div class="room-image-wrap">
                <img
                  v-if="room.image"
                  class="room-image"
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
                  class="room-status"
                  :class="{ 'room-status--unavailable': !room.isAvailable }"
                >
                  <span aria-hidden="true"></span>
                  {{
                    room.isBooked
                      ? "Забронирован"
                      : room.bookedCount
                        ? `Брони: ${room.bookedCount} · свободно: ${room.availableRooms}`
                        : room.isAvailable
                          ? "Свободен"
                          : "Нет мест"
                  }}
                </span>
                <span v-if="room.building" class="room-building">
                  {{ room.building }}
                </span>
              </div>

              <div class="room-content">
                <h3 class="room-title">{{ room.title }}</h3>

                <ul class="room-specs" aria-label="Характеристики номера">
                  <li v-if="room.guests">
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <circle cx="6" cy="5" r="2" />
                      <path d="M2.5 13v-1a3.5 3.5 0 0 1 7 0v1M11 5.5a2 2 0 0 1 0 3.8M12 10a3 3 0 0 1 1.5 2.6v.4" />
                    </svg>
                    {{ room.guests }}
                  </li>
                  <li v-if="room.area">
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M2 13.5 13.5 2M3 10.5l2 2M5.5 8l2 2M8 5.5l2 2" />
                    </svg>
                    {{ room.area }}
                  </li>
                  <li v-if="room.bed">
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M2 12.5V6m12 6.5V9a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2m0 1.5h12m-9-3V6h3v2" />
                    </svg>
                    {{ room.bed }}
                  </li>
                </ul>

                <ul class="room-amenities" aria-label="Удобства">
                  <li v-for="amenity in room.amenities" :key="amenity">
                    {{ amenity }}
                  </li>
                </ul>

                <div class="room-footer">
                  <div>
                    <span class="room-price-caption">Стоимость за 1 ночь</span>
                    <p class="room-price">{{ formatPrice(room.price) }}</p>
                  </div>
                  <RouterLink
                    class="room-book-link"
                    :to="{ name: 'room-info', params: { id: room.id } }"
                  >
                    Подробнее
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M3 8h10m-4-4 4 4-4 4" />
                    </svg>
                  </RouterLink>
                </div>
              </div>
            </article>
          </SwiperSlide>
        </Swiper>
      </div>
    </div>
  </section>
</template>
