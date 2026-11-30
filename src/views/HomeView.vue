<script setup>
import { useRouter } from "vue-router";
import SurroundingsSection from "../components/SurroundingsSection.vue";
import BookingSearch from "../components/BookingSearch.vue";
import Hero from "../components/Hero.vue";
import LocationMap from "../components/LocationMap.vue";
import ReviewsSection from "../components/ReviewsSection.vue";
import RoomsSection from "../components/RoomsSection.vue";
import SeasonalBookingBanner from "../components/SeasonalBookingBanner.vue";

const router = useRouter();

function openRoomSearch(search) {
  router.push({ name: "rooms", query: search });
}
</script>

<template>
  <main>
    <Hero />
    <BookingSearch @search="openRoomSearch" />
    <SurroundingsSection />
    <RoomsSection />
    <ReviewsSection />
    <LocationMap />
    <SeasonalBookingBanner />
  </main>
</template>
