<script setup>
import { onMounted, onUnmounted, ref } from "vue";
import { RouterLink, useRoute } from "vue-router";
import {
  ref as databaseRef,
  runTransaction,
} from "firebase/database";
import QRCode from "qrcode";
import { useAuthStore } from "../authStore/index.js";
import { realtimeDatabase } from "../firebase.js";
import { getDataStore } from "../getDataStore.js";

const props = defineProps({
  room: { type: Object, required: true },
  checkIn: { type: String, required: true },
  checkOut: { type: String, required: true },
  guestCount: { type: Number, required: true },
  totalPrice: { type: Number, required: true },
});
const emit = defineEmits(["close"]);

const authStore = useAuthStore();
const route = useRoute();
const qrImageUrl = ref("");
const qrLoading = ref(true);
const qrError = ref("");
const bankAccount = ref("");
const bankAccountError = ref("");
const authError = ref("");
const amount = ref("");
const receipt = ref(null);
const isSubmitting = ref(false);
const submitError = ref("");
const submitted = ref(false);

const maxReceiptSize = 5 * 1024 * 1024;
const loginLocation = {
  name: "login",
  query: { redirect: route.fullPath },
};

async function getQrImageSource(value) {
  const url = new URL(value.trim());

  if (url.hostname === "drive.google.com") {
    const fileId =
      url.pathname.match(/^\/file\/d\/([^/]+)/)?.[1] ||
      url.searchParams.get("id");
    if (!fileId) {
      throw new Error("Ссылка Google Drive не содержит ID файла.");
    }

    return `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=w1000`;
  }

  const isImageUrl =
    url.hostname === "lh3.googleusercontent.com" ||
    /\.(avif|gif|jpe?g|png|svg|webp)$/i.test(url.pathname);
  if (isImageUrl) return url.href;

  return QRCode.toDataURL(url.href, {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 320,
  });
}

function closeOnEscape(event) {
  if (event.key === "Escape" && !isSubmitting.value) {
    emit("close");
  }
}

async function loadQrImage() {
  try {
    const value = await getDataStore("app/paymentQr");
    if (typeof value !== "string" || !value.trim()) {
      throw new Error("Добавьте ссылку на QR-изображение в Firebase: app/paymentQr.");
    }

    qrImageUrl.value = await getQrImageSource(value);
  } catch (error) {
    qrError.value = error.message;
  } finally {
    qrLoading.value = false;
  }
}

async function loadBankAccount() {
  try {
    const value = await getDataStore("app/bankAccount");
    if (typeof value !== "string") {
      throw new Error("Реквизиты счёта должны быть текстом.");
    }

    bankAccount.value = value.trim();
  } catch (error) {
    bankAccountError.value = error.message;
  }
}

async function initializeUser() {
  try {
    await authStore.initializeAuth();
  } catch (error) {
    authError.value = error.message;
  }
}

function onQrImageError() {
  qrImageUrl.value = "";
  qrError.value = "Не удалось загрузить QR-изображение из Firebase.";
}

function onReceiptSelected(event) {
  const [selectedFile] = event.target.files || [];
  receipt.value = null;
  submitError.value = "";

  if (!selectedFile) return;

  if (
    !(selectedFile.type.startsWith("image/") ||
      selectedFile.type === "application/pdf")
  ) {
    submitError.value = "Прикрепите изображение или PDF-файл чека.";
    event.target.value = "";
    return;
  }

  if (selectedFile.size > maxReceiptSize) {
    submitError.value = "Размер файла чека не должен превышать 5 МБ.";
    event.target.value = "";
    return;
  }

  receipt.value = selectedFile;
}

function readReceipt(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("Не удалось прочитать файл чека."));
        return;
      }

      resolve(reader.result);
    };
    reader.onerror = () => reject(new Error("Не удалось прочитать файл чека."));
    reader.onabort = () => reject(new Error("Чтение файла чека отменено."));
    reader.readAsDataURL(file);
  });
}

function getBookingId(userId, roomId, checkIn, checkOut) {
  return [userId, roomId, checkIn, checkOut]
    .map((part) => encodeURIComponent(part).replace(/\./g, "%2E"))
    .join("_");
}

async function submitBooking() {
  submitError.value = "";
  const parsedAmount = Number(amount.value);

  if (!authStore.user) {
    submitError.value = "Войдите в аккаунт, чтобы отправить заявку.";
    return;
  }

  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    submitError.value = "Укажите сумму оплаты больше нуля.";
    return;
  }

  if (!receipt.value) {
    submitError.value = "Прикрепите чек об оплате.";
    return;
  }

  if (!qrImageUrl.value || qrLoading.value) {
    submitError.value = "Сначала настройте QR-код оплаты в Firebase.";
    return;
  }

  isSubmitting.value = true;
  let roomReservationRef;
  let roomBookedCountRef;
  let roomWasReserved = false;
  let roomBookedCountIncremented = false;
  let bookingWasSaved = false;

  try {
    const bookingId = getBookingId(
      authStore.user.uid,
      props.room.id,
      props.checkIn,
      props.checkOut,
    );
    if (!props.room.isAvailable) {
      throw new Error("Свободных номеров больше нет.");
    }

    roomReservationRef = databaseRef(
      realtimeDatabase,
      `rooms/${props.room.id}/availableRooms`,
    );
    const reservation = await runTransaction(
      roomReservationRef,
      (current) => {
        const availableRooms =
          current === null ? props.room.availableRooms : Number(current);
        if (!Number.isFinite(availableRooms) || availableRooms <= 0) {
          return;
        }

        return Math.floor(availableRooms) - 1;
      },
      { applyLocally: false },
    );
    if (!reservation.committed) {
      throw new Error("Свободных номеров больше нет.");
    }
    roomWasReserved = true;

    roomBookedCountRef = databaseRef(
      realtimeDatabase,
      `rooms/${props.room.id}/bookedCount`,
    );
    const bookedCountResult = await runTransaction(
      roomBookedCountRef,
      (current) => {
        const bookedCount =
          current === null ? props.room.bookedCount : Number(current);
        if (!Number.isFinite(bookedCount) || bookedCount < 0) return;
        return Math.floor(bookedCount) + 1;
      },
      { applyLocally: false },
    );
    if (!bookedCountResult.committed) {
      throw new Error("Не удалось обновить количество забронированных номеров.");
    }
    roomBookedCountIncremented = true;

    const bookingRef = databaseRef(realtimeDatabase, `booking/${bookingId}`);
    const receiptData = await readReceipt(receipt.value);
    const booking = {
      id: bookingId,
      user: authStore.user.uid,
      room: props.room.id,
      check: receiptData,
      status: "Ожидание",
      amount: parsedAmount,
      currency: "KGS",
      date: {
        checkIn: props.checkIn,
        checkOut: props.checkOut,
      },
      guests: props.guestCount,
      createdAt: Date.now(),
    };
    const result = await runTransaction(
      bookingRef,
      (current) => (current === null ? booking : undefined),
      { applyLocally: false },
    );
    if (!result.committed) {
      throw new Error("Вы уже отправили заявку на этот номер на выбранные даты.");
    }

    bookingWasSaved = true;
    submitted.value = true;
  } catch (error) {
    const rollbackErrors = [];
    if (roomWasReserved && !bookingWasSaved) {
      try {
        await runTransaction(
          roomReservationRef,
          (current) => {
            const availableRooms = Number(current);
            if (!Number.isFinite(availableRooms)) return;
            return availableRooms + 1;
          },
          { applyLocally: false },
        );
      } catch (cleanupError) {
        console.error("Could not restore room availability after failed booking.", cleanupError);
        rollbackErrors.push("Не удалось автоматически восстановить количество свободных номеров.");
      }
    }
    if (roomBookedCountIncremented && !bookingWasSaved) {
      try {
        await runTransaction(
          roomBookedCountRef,
          (current) => {
            const bookedCount = Number(current);
            if (!Number.isFinite(bookedCount) || bookedCount <= 0) return;
            return Math.floor(bookedCount) - 1;
          },
          { applyLocally: false },
        );
      } catch (cleanupError) {
        console.error("Could not restore booked room count after failed booking.", cleanupError);
        rollbackErrors.push("Не удалось автоматически восстановить счётчик бронирований.");
      }
    }
    submitError.value = [
      error.message || "Не удалось отправить заявку.",
      ...rollbackErrors,
    ].join(" ");
  } finally {
    isSubmitting.value = false;
  }
}

onMounted(() => {
  document.body.style.overflow = "hidden";
  window.addEventListener("keydown", closeOnEscape);
  void Promise.all([loadQrImage(), loadBankAccount(), initializeUser()]);
});

onUnmounted(() => {
  document.body.style.overflow = "";
  window.removeEventListener("keydown", closeOnEscape);
});
</script>

<template>
  <div
    class="booking-modal-backdrop"
    @click.self="!isSubmitting && emit('close')"
  >
    <section
      class="booking-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-modal-title"
    >
      <button
        class="booking-modal-close"
        type="button"
        aria-label="Закрыть окно"
        :disabled="isSubmitting"
        @click="emit('close')"
      >
        ×
      </button>

      <template v-if="submitted">
        <div class="booking-modal-success-icon" aria-hidden="true">✓</div>
        <h2 id="booking-modal-title" class="booking-modal-title">
          Заявка отправлена
        </h2>
        <p class="booking-modal-copy">
          Администратор проверит прикреплённый чек.
        </p>
        <div class="booking-modal-status" role="status" aria-live="polite">
          <span>Статус заявки</span>
          <strong>Ожидание</strong>
        </div>
        <button class="booking-modal-primary" type="button" @click="emit('close')">
          Готово
        </button>
      </template>

      <template v-else>
        <p class="booking-modal-eyebrow">Оплата бронирования</p>
        <h2 id="booking-modal-title" class="booking-modal-title">
          {{ room.title }}
        </h2>
        <p class="booking-modal-copy">
          {{ checkIn }} — {{ checkOut }} · {{ guestCount }} гостей
        </p>
        <div class="booking-modal-total">
          Стоимость проживания <strong>{{ totalPrice.toLocaleString("ru-RU") }} сом</strong>
        </div>

        <div class="booking-modal-payment">
          <div class="booking-modal-qr">
            <p class="booking-modal-label">Оплатите по QR-коду</p>
            <div v-if="qrLoading" class="booking-modal-qr-placeholder">
              Загружаем QR-код…
            </div>
            <img
              v-else-if="qrImageUrl"
              class="booking-modal-qr-image"
              :src="qrImageUrl"
              alt="QR-код для оплаты бронирования"
              @error="onQrImageError"
            />
            <div v-else class="booking-modal-qr-placeholder booking-modal-error">
              {{ qrError }}
            </div>
            <div class="booking-modal-bank-account">
              <p class="booking-modal-label">Банковский счёт</p>
              <p v-if="bankAccount" class="booking-modal-account-value">
                {{ bankAccount }}
              </p>
              <p v-else class="booking-modal-account-missing">
                {{ bankAccountError || "Добавьте реквизиты в Firebase: app/bankAccount." }}
              </p>
            </div>
          </div>

          <form class="booking-modal-form" @submit.prevent="submitBooking">
            <template v-if="authStore.user">
              <label class="booking-modal-label" for="payment-amount">
                Сумма оплаты, сом
              </label>
              <input
                id="payment-amount"
                v-model="amount"
                class="booking-modal-input"
                type="number"
                min="0.01"
                step="0.01"
                placeholder="Введите сумму"
                required
                :disabled="isSubmitting"
              />

              <label class="booking-modal-label" for="payment-receipt">
                Чек об оплате
              </label>
              <input
                id="payment-receipt"
                class="booking-modal-file"
                type="file"
                accept="image/*,.pdf,application/pdf"
                required
                :disabled="isSubmitting"
                @change="onReceiptSelected"
              />
              <p v-if="receipt" class="booking-modal-file-name">
                {{ receipt.name }}
              </p>
              <p class="booking-modal-hint">Изображение или PDF, до 5 МБ.</p>

              <p v-if="submitError" class="booking-modal-error" role="alert">
                {{ submitError }}
              </p>
              <p v-if="qrError" class="booking-modal-error" role="alert">
                QR-код пока недоступен. {{ qrError }}
              </p>
              <button
                class="booking-modal-primary"
                type="submit"
                :disabled="isSubmitting || qrLoading || !qrImageUrl"
              >
                {{ isSubmitting ? "Отправляем заявку…" : "Отправить на проверку" }}
              </button>
            </template>
            <div v-else-if="authError" class="booking-modal-error" role="alert">
              {{ authError }}
            </div>
            <div v-else-if="!authStore.authInitialized" class="booking-modal-hint">
              Проверяем аккаунт…
            </div>
            <div v-else class="booking-modal-login">
              <p>Войдите в аккаунт, чтобы прикрепить чек и отправить заявку.</p>
              <RouterLink class="booking-modal-primary" :to="loginLocation">
                Войти
              </RouterLink>
            </div>
          </form>
        </div>
      </template>
    </section>
  </div>
</template>

<style scoped>
.booking-modal-backdrop {
  position: fixed;
  z-index: 1000;
  inset: 0;
  display: grid;
  place-items: center;
  overflow-y: auto;
  padding: 20px;
  background: rgb(15 23 42 / 62%);
}

.booking-modal {
  position: relative;
  width: min(100%, 760px);
  max-height: min(90vh, 900px);
  overflow-y: auto;
  border-radius: 22px;
  background: white;
  padding: 32px;
  box-shadow: 0 24px 80px rgb(15 23 42 / 28%);
}

.booking-modal-close {
  position: absolute;
  top: 14px;
  right: 16px;
  display: grid;
  width: 40px;
  height: 40px;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: #f1f5f9;
  color: #172033;
  font-size: 28px;
  line-height: 1;
  cursor: pointer;
}

.booking-modal-eyebrow {
  margin: 0 42px 6px 0;
  color: #123a9e;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.booking-modal-title {
  margin: 0;
  color: #172033;
  font-family: var(--font-serif);
  font-size: clamp(24px, 5vw, 32px);
  font-weight: 700;
}

.booking-modal-copy {
  margin: 8px 0 0;
  color: #64748b;
  font-size: 14px;
  line-height: 1.6;
}

.booking-modal-total {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-top: 20px;
  border-radius: 12px;
  background: #f3f6fc;
  padding: 14px 16px;
  color: #475569;
  font-size: 14px;
}

.booking-modal-total strong {
  color: #172033;
}

.booking-modal-payment {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  gap: 24px;
  margin-top: 24px;
}

.booking-modal-label {
  display: block;
  margin-bottom: 8px;
  color: #172033;
  font-size: 13px;
  font-weight: 700;
}

.booking-modal-bank-account {
  margin-top: 14px;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 12px;
}

.booking-modal-bank-account .booking-modal-label {
  margin-bottom: 5px;
}

.booking-modal-account-value,
.booking-modal-account-missing {
  margin: 0;
  color: #172033;
  font-size: 13px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.booking-modal-account-missing {
  color: #b91c1c;
  font-size: 12px;
}

.booking-modal-qr-image,
.booking-modal-qr-placeholder {
  display: grid;
  width: 100%;
  min-height: 220px;
  max-height: 320px;
  place-items: center;
  border: 1px solid #e2e8f0;
  border-radius: 14px;
  background: #f8fafc;
  object-fit: contain;
  padding: 12px;
  color: #64748b;
  font-size: 13px;
  text-align: center;
}

.booking-modal-form {
  display: flex;
  flex-direction: column;
  align-items: stretch;
}

.booking-modal-input,
.booking-modal-file {
  width: 100%;
  min-height: 46px;
  margin-bottom: 16px;
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  background: white;
  padding: 10px 12px;
  color: #172033;
  font: inherit;
}

.booking-modal-file {
  padding: 9px;
  font-size: 12px;
}

.booking-modal-hint,
.booking-modal-file-name {
  margin: -9px 0 15px;
  color: #64748b;
  font-size: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.booking-modal-file-name {
  margin-top: -9px;
  margin-bottom: 3px;
  color: #334155;
}

.booking-modal-error {
  margin: 0 0 14px;
  color: #b91c1c;
  font-size: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.booking-modal-primary {
  display: inline-flex;
  min-height: 46px;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 10px;
  background: #123a9e;
  padding: 11px 16px;
  color: white;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  text-align: center;
  text-decoration: none;
  cursor: pointer;
}

.booking-modal-primary:disabled,
.booking-modal-close:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.booking-modal-login {
  display: grid;
  align-content: center;
  gap: 14px;
  color: #475569;
  font-size: 14px;
  line-height: 1.6;
}

.booking-modal-login p {
  margin: 0;
}

.booking-modal-success-icon {
  display: grid;
  width: 52px;
  height: 52px;
  place-items: center;
  margin-bottom: 16px;
  border-radius: 50%;
  background: #dcfce7;
  color: #15803d;
  font-size: 27px;
  font-weight: 700;
}

.booking-modal-success-icon + .booking-modal-title {
  margin-right: 36px;
}

.booking-modal-success-icon ~ .booking-modal-primary {
  width: 100%;
  margin-top: 24px;
}

.booking-modal-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 20px;
  border: 1px solid #f59e0b;
  border-radius: 12px;
  background: #fffbeb;
  padding: 16px;
  color: #713f12;
  font-size: 15px;
}

.booking-modal-status strong {
  border-radius: 999px;
  background: #fef3c7;
  padding: 7px 12px;
  color: #92400e;
  font-size: 14px;
}

@media (max-width: 600px) {
  .booking-modal-backdrop {
    place-items: end center;
    padding: 0;
  }

  .booking-modal {
    width: 100%;
    max-height: 94vh;
    border-radius: 20px 20px 0 0;
    padding: 26px 20px calc(22px + env(safe-area-inset-bottom));
  }

  .booking-modal-payment {
    grid-template-columns: 1fr;
    gap: 18px;
  }

  .booking-modal-qr-image,
  .booking-modal-qr-placeholder {
    min-height: 190px;
    max-height: 260px;
  }
}
</style>
