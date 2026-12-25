import { Download } from "lucide-react";
import { useI18n } from "../i18n";

interface ExportFooterProps {
  ready: boolean;
  disabled?: boolean;
  onExport: () => void;
}

export function ExportFooter({ ready, disabled = false, onExport }: ExportFooterProps) {
  const { t } = useI18n();
  return (
    <section className="export-footer" data-testid="export-footer">
      <div className="export-footer-copy">
        <span className={`export-status-dot ${ready ? "ready" : ""}`} aria-hidden="true" />
        <span>{ready ? t("footer.ready") : t("footer.empty")}</span>
      </div>
      <button
        type="button"
        className="primary-button export-button"
        onClick={onExport}
        disabled={!ready || disabled}
        data-testid="open-export"
      >
        <Download size={17} aria-hidden="true" />
        <span>{t("footer.exportButton")}</span>
      </button>
    </section>
  );
}
