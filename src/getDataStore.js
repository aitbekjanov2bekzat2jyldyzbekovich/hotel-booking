import { get, getDatabase, onValue, ref } from "firebase/database";
import { app } from "./firebase.js";

const database = getDatabase(app);

function getDataReference(path) {
  if (typeof path !== "string" || !path.trim()) {
    throw new Error("Укажите корректный путь к данным Firebase.");
  }

  return ref(database, path);
}

export async function getDataStore(path = "app/tell") {
  const snapshot = await get(getDataReference(path));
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

export function subscribeToDataStore(path, onData, onError) {
  if (typeof onData !== "function") {
    throw new Error("Укажите обработчик данных Firebase.");
  }

  return onValue(
    getDataReference(path),
    (snapshot) => onData(snapshot.exists() ? snapshot.val() : null),
    onError,
  );
}
