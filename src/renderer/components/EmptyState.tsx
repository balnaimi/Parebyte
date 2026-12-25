import { AudioLines, BookOpen, Download, Layers, ShieldCheck, Sparkles } from "lucide-react";
import { useI18n } from "../i18n";
import { HeroVisual } from "./HeroVisual";

interface EmptyStateProps {
  onOpen: () => void;
  onOpenGuide: () => void;
  busy: boolean;
}

function FeatureIcon({ children }: { children: React.ReactNode }) {
  return <span className="feature-icon" aria-hidden="true">{children}</span>;
}

export function EmptyState({ onOpen, onOpenGuide, busy }: EmptyStateProps) {
  const { t } = useI18n();
  return (
    <section className="empty-state" data-testid="empty-state">
      <div className="empty-hero">
        <div className="empty-copy">
          <div className="eyebrow">
            <Sparkles size={14} aria-hidden="true" />
            <span>{t("empty.eyebrow")}</span>
          </div>
          <h1>{t("empty.title")}</h1>
          <p className="empty-description">{t("empty.description")}</p>
          <div className="empty-actions">
            <button
              type="button"
              className="primary-button large"
              onClick={onOpen}
              disabled={busy}
              data-testid="empty-open"
            >
              <Download size={18} aria-hidden="true" />
              <span>{t("empty.open")}</span>
            </button>
            <button
              type="button"
              className="secondary-button large"
              onClick={onOpenGuide}
              data-testid="empty-guide"
            >
              <BookOpen size={18} aria-hidden="true" />
              <span>{t("empty.guide")}</span>
            </button>
            <span className="drop-hint">{t("empty.dropHint")}</span>
          </div>
          <div className="empty-formats">
            <span className="formats-label">{t("empty.formatsLabel")}</span>
            <span className="formats-list">{t("empty.formats")}</span>
          </div>
        </div>
        <HeroVisual />
      </div>
      <div className="feature-grid">
        <article className="feature-card">
          <FeatureIcon><ShieldCheck size={19} /></FeatureIcon>
          <div>
            <h2>{t("empty.feature1.title")}</h2>
            <p>{t("empty.feature1.text")}</p>
          </div>
        </article>
        <article className="feature-card">
          <FeatureIcon><AudioLines size={19} /></FeatureIcon>
          <div>
            <h2>{t("empty.feature2.title")}</h2>
            <p>{t("empty.feature2.text")}</p>
          </div>
        </article>
        <article className="feature-card">
          <FeatureIcon><Layers size={19} /></FeatureIcon>
          <div>
            <h2>{t("empty.feature3.title")}</h2>
            <p>{t("empty.feature3.text")}</p>
          </div>
        </article>
      </div>
    </section>
  );
}
