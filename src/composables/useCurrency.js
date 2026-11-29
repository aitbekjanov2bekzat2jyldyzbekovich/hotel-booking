import { ref } from "vue";

const currencies = ["KGS", "USD"];
const currency = ref("KGS");
const usdToKgsRate = ref(null);
let exchangeRateRequest;

function loadExchangeRate() {
  if (!exchangeRateRequest) {
    exchangeRateRequest = fetch("https://open.er-api.com/v6/latest/USD")
      .then((response) => {
        if (!response.ok) {
          throw new Error("Не удалось загрузить курс валют.");
        }

        return response.json();
      })
      .then((data) => {
        const rate = data?.rates?.KGS;
        if (
          data?.result !== "success" ||
          !Number.isFinite(rate) ||
          rate <= 0
        ) {
          throw new Error("Сервис вернул некорректный курс валют.");
        }

        usdToKgsRate.value = rate;
      })
      .catch((error) => {
        exchangeRateRequest = null;
        throw error;
      });
  }

  return exchangeRateRequest;
}

function setCurrency(value) {
  if (!currencies.includes(value)) {
    throw new Error(`Неподдерживаемая валюта: ${value}`);
  }

  currency.value = value;
}

function formatPrice(amountInKgs) {
  const amount = Number(amountInKgs);
  if (!Number.isFinite(amount)) {
    throw new TypeError("Цена должна быть числом.");
  }

  const displayCurrency =
    currency.value === "USD" && usdToKgsRate.value ? "USD" : "KGS";
  const displayAmount =
    displayCurrency === "USD" ? amount / usdToKgsRate.value : amount;

  return `${new Intl.NumberFormat("ru-RU", {
    minimumFractionDigits: displayCurrency === "USD" ? 2 : 0,
    maximumFractionDigits: displayCurrency === "USD" ? 2 : 0,
  }).format(displayAmount)} ${displayCurrency}`;
}

export function useCurrency() {
  return {
    currency,
    currencies,
    usdToKgsRate,
    loadExchangeRate,
    setCurrency,
    formatPrice,
  };
}
