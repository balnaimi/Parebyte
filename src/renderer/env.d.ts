/// <reference types="vite/client" />
import type { ParebyteApi } from "../shared/api";

declare global {
  interface Window {
    parebyte: ParebyteApi;
  }
}

export {};
