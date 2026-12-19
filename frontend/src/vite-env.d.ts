/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  readonly VITE_GOOGLE_SHEET_ID?: string;
  readonly VITE_APPS_SCRIPT_URL?: string;
  readonly VITE_PILOT_CLASS_INSTANCE_ID?: string;
  readonly VITE_PILOT_CLASS_ID?: string;
  readonly VITE_PILOT_CLASS_DATE?: string;
  readonly VITE_PILOT_CLASS_TIME?: string;
  readonly VITE_PILOT_COACH_NAME?: string;
  readonly VITE_PILOT_TEAM_NAME?: string;
  readonly VITE_PILOT_PLAYER_COUNT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
