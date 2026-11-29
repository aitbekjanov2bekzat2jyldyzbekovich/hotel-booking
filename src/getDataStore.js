import { get, getDatabase, ref } from "firebase/database";
import { app } from "./firebase.js";

const database = getDatabase(app);

export async function getDataStore(path = "app/tell") {
  if (typeof path !== "string" || !path.trim()) {
    throw new Error("Укажите корректный путь к данным Firebase.");
  }

  const snapshot = await get(ref(database, path));
  if (!snapshot.exists()) {
    throw new Error(
      path === "app/tell"
        ? "Номер телефона не найден в Firebase."
        : `Данные Firebase не найдены по пути "${path}".`,
    );
  }

  const value = snapshot.val();

  if (path === "app/tell") {
    if (
      (typeof value !== "string" && typeof value !== "number") ||
      !String(value).trim()
    ) {
      throw new Error("Номер телефона не найден в Firebase.");
    }

    return String(value).trim();
  }

  return value;
}
