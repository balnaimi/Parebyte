import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { LocaleBundle, MessageTree } from "../shared/types";

type FlatMessages = Record<string, string>;

function flatten(tree: MessageTree, prefix = "", target: FlatMessages = {}): FlatMessages {
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") {
      target[path] = value;
    } else {
      flatten(value, path, target);
    }
  }
  return target;
}

interface I18nContextValue {
  t: (key: string, params?: Record<string, string | number>) => string;
  meta: LocaleBundle["meta"];
}

const I18nContext = createContext<I18nContextValue | null>(null);

interface I18nProviderProps {
  bundle: LocaleBundle;
  fallbackBundle: LocaleBundle;
  children: ReactNode;
}

export function I18nProvider({ bundle, fallbackBundle, children }: I18nProviderProps) {
  const flat = useMemo(() => flatten(bundle.messages), [bundle.messages]);
  const fallbackFlat = useMemo(() => flatten(fallbackBundle.messages), [fallbackBundle.messages]);

  const value = useMemo<I18nContextValue>(() => {
    const t = (key: string, params?: Record<string, string | number>) => {
      const template = flat[key] ?? fallbackFlat[key] ?? key;
      if (!params) return template;
      return template.replace(/\{(\w+)\}/g, (match, name: string) =>
        Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
      );
    };
    return { t, meta: bundle.meta };
  }, [flat, fallbackFlat, bundle.meta]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n must be used inside I18nProvider");
  return context;
}

export function hasTranslation(
  flat: FlatMessages,
  key: string,
): boolean {
  return Object.prototype.hasOwnProperty.call(flat, key);
}
