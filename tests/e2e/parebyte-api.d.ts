import type { ParebyteApi } from "../../src/shared/api";

declare global {
  interface Window {
    parebyte: ParebyteApi;
  }
}

export {};
