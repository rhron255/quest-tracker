// Firebase web config. It is public by design: security comes from firestore.rules.
// Paste the config from Firebase console → Project settings → Your apps → Web app.
// While apiKey is empty the app runs in demo mode (data lives in this browser only).
export const firebaseConfig = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: '',
};

export const isFirebaseConfigured = firebaseConfig.apiKey !== '';
