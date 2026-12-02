/// <reference types="vite/client" />
import type { RushcutApi } from "../main/api";

declare global {
  interface Window {
    rushcut: RushcutApi;
  }
}
