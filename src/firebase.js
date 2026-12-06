import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getDatabase } from "firebase/database";

const firebaseConfig = {
  apiKey: "AIzaSyAP2AXgb3WDYeMTYHcDRLclYKeI75D3SVU",
  authDomain: "hotel-booking-42a79.firebaseapp.com",
  databaseURL: "https://hotel-booking-42a79-default-rtdb.firebaseio.com",
  projectId: "hotel-booking-42a79",
  storageBucket: "hotel-booking-42a79.firebasestorage.app",
  messagingSenderId: "577415978446",
  appId: "1:577415978446:web:59e94a515e8d4c72515f9f",
  measurementId: "G-MB8JQ9TVVT",
};

export const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const realtimeDatabase = getDatabase(app);
