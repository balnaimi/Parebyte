import { CheckCircle2, Info, TriangleAlert, X } from "lucide-react";
import { useI18n } from "../i18n";
import type { ToastItem } from "../hooks/useToasts";

interface ToastsProps {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}

export function Toasts({ toasts, onDismiss }: ToastsProps) {
  const { t } = useI18n();
  return (
    <div className="toast-region" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => {
        const Icon =
          toast.kind === "success" ? CheckCircle2 : toast.kind === "error" ? TriangleAlert : Info;
        return (
          <div key={toast.id} className={`toast toast-${toast.kind}`} role={toast.kind === "error" ? "alert" : "status"}>
            <span className="toast-icon" aria-hidden="true">
              <Icon size={17} />
            </span>
            <div className="toast-copy">
              <span className="toast-message">{toast.message}</span>
              {toast.detail ? <span className="toast-detail">{toast.detail}</span> : null}
            </div>
            <button
              type="button"
              className="icon-button toast-close"
              onClick={() => onDismiss(toast.id)}
              aria-label={t("common.dismiss")}
            >
              <X size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
