import { getDataStore } from "../getDataStore.js";

export async function getContactPhone() {
  const phone = await getDataStore("app/tell");
  const normalizedPhone = phone.replace(/[^\d+]/g, "");
  const whatsappNumber = normalizedPhone.replace(/\D/g, "");

  if (!/^\+?\d{8,15}$/.test(normalizedPhone)) {
    throw new Error("В Firebase указан некорректный номер телефона.");
  }

  return {
    display: phone,
    telHref: `tel:${normalizedPhone}`,
    whatsappNumber,
  };
}
