// Firebase web config. It is public by design: security comes from firestore.rules.
// While apiKey is empty the app runs in demo mode (data lives in this browser only).
// Add ?demo to the URL to use demo mode even when this is filled in.
export const firebaseConfig = {
  apiKey: "AIzaSyDE495JNx8evq4RcByghK_VbaqkKMYtISo",
  authDomain: "questtracker-75712.firebaseapp.com",
  projectId: "questtracker-75712",
  storageBucket: "questtracker-75712.firebasestorage.app",
  messagingSenderId: "364679559653",
  appId: "1:364679559653:web:322abdaec703075808970c"
};

export const isFirebaseConfigured = firebaseConfig.apiKey !== '';
