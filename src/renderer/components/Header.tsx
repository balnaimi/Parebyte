import { useEffect, useRef, useState } from "react";
import { BookOpen, Check, ChevronDown, Globe, Moon, Redo2, RefreshCw, Sun, Undo2 } from "lucide-react";
import type { LocaleMeta, ThemeName } from "../../shared/types";
import { useI18n } from "../i18n";
import { BrandMark } from "./BrandMark";

interface HeaderProps {
  locales: LocaleMeta[];
  theme: ThemeName;
  onSelectLocale: (code: string) => void;
  onToggleTheme: () => void;
  onOpenGuide: () => void;
  onCheckUpdates: () => void;
  updateAvailable: boolean;
  updateChecking: boolean;
  updateBusy: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

export function Header({
  locales,
  theme,
  onSelectLocale,
  onToggleTheme,
  onOpenGuide,
  onCheckUpdates,
  updateAvailable,
  updateChecking,
  updateBusy,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}: HeaderProps) {
  const { t, meta } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  return (
    <header className="app-header">
      <div className="brand">
        <BrandMark />
        <div className="brand-copy">
          <span className="brand-name">{t("app.name")}</span>
          <span className="brand-tagline">{t("app.tagline")}</span>
        </div>
      </div>
      <div className="header-actions">
        <div className="header-history">
          <button
            type="button"
            className="header-button icon-only"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label={t("header.undo")}
            title={t("header.undo")}
            data-testid="undo-button"
          >
            <Undo2 size={17} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="header-button icon-only"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label={t("header.redo")}
            title={t("header.redo")}
            data-testid="redo-button"
          >
            <Redo2 size={17} aria-hidden="true" />
          </button>
        </div>
        <div className="language-picker" ref={wrapperRef}>
          <button
            ref={triggerRef}
            type="button"
            className="header-button language-button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label={t("header.chooseLanguage")}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            title={t("header.chooseLanguage")}
            data-testid="language-button"
          >
            <Globe size={16} aria-hidden="true" />
            <span>{meta.name}</span>
            <ChevronDown size={15} aria-hidden="true" className={menuOpen ? "chevron-open" : ""} />
          </button>
          {menuOpen ? (
            <div className="language-menu" role="menu" aria-label={t("header.chooseLanguage")}>
              {locales.map((locale) => {
                const active = locale.code === meta.code;
                return (
                  <button
                    key={locale.code}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    data-locale={locale.code}
                    className={`language-menu-item ${active ? "is-active" : ""}`}
                    onClick={() => {
                      setMenuOpen(false);
                      if (!active) onSelectLocale(locale.code);
                    }}
                  >
                    <span>{locale.name}</span>
                    {active ? <Check size={15} aria-hidden="true" /> : null}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
        <button
          type="button"
          className="header-button icon-only"
          onClick={onToggleTheme}
          aria-label={theme === "dark" ? t("header.switchToLight") : t("header.switchToDark")}
          title={theme === "dark" ? t("header.switchToLight") : t("header.switchToDark")}
          data-testid="theme-toggle"
        >
          {theme === "dark" ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
        </button>
        <button
          type="button"
          className="header-button icon-only update-button"
          onClick={onCheckUpdates}
          disabled={updateBusy}
          aria-label={t("header.checkUpdates")}
          title={t("header.checkUpdates")}
          data-testid="update-button"
        >
          <RefreshCw size={17} className={updateChecking ? "spin" : undefined} aria-hidden="true" />
          {updateAvailable ? <span className="update-dot" aria-hidden="true" /> : null}
        </button>
        <button
          type="button"
          className="header-button icon-only"
          onClick={onOpenGuide}
          aria-label={t("header.guide")}
          title={t("header.guide")}
          data-testid="guide-button"
        >
          <BookOpen size={18} aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}
