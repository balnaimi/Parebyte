import { ArrowRight, Eye, Plus, Scissors, Trash2 } from "lucide-react";
import type { ClipSegment, RemovalSegment } from "../../shared/types";
import { formatTime } from "../../shared/time";
import { useI18n } from "../i18n";

export type RangeTab = "clips" | "removals";

interface RangeTabsProps {
  clips: ClipSegment[];
  removals: RemovalSegment[];
  activeTab: RangeTab;
  onTabChange: (tab: RangeTab) => void;
  onRenameClip: (id: string, name: string) => void;
  onDeleteClip: (id: string) => void;
  onDeleteRemoval: (id: string) => void;
  onSelectClip: (clip: ClipSegment) => void;
  onSelectRemoval: (removal: RemovalSegment) => void;
}

function TimeMeta({ start, end }: { start: number; end: number }) {
  return (
    <div className="item-meta" dir="ltr">
      <span>{formatTime(start)}</span>
      <ArrowRight size={12} aria-hidden="true" />
      <span>{formatTime(end)}</span>
      <span className="meta-separator">·</span>
      <span>{formatTime(end - start)}</span>
    </div>
  );
}

export function RangeTabs({
  clips,
  removals,
  activeTab,
  onTabChange,
  onRenameClip,
  onDeleteClip,
  onDeleteRemoval,
  onSelectClip,
  onSelectRemoval,
}: RangeTabsProps) {
  const { t } = useI18n();
  return (
    <section className="panel range-card" data-testid="range-card">
      <div className="range-tabs" role="tablist" aria-label={t("tabs.ariaLabel")}>
        <button
          type="button"
          role="tab"
          id="clips-tab"
          aria-selected={activeTab === "clips"}
          aria-controls="range-panel"
          className={`range-tab ${activeTab === "clips" ? "is-active" : ""}`}
          onClick={() => onTabChange("clips")}
          data-testid="clips-tab"
        >
          <span className="tab-dot keep" aria-hidden="true" />
          <span>{t("tabs.clips")}</span>
          <span className="count-badge">{clips.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          id="removals-tab"
          aria-selected={activeTab === "removals"}
          aria-controls="range-panel"
          className={`range-tab ${activeTab === "removals" ? "is-active" : ""}`}
          onClick={() => onTabChange("removals")}
          data-testid="removals-tab"
        >
          <span className="tab-dot remove" aria-hidden="true" />
          <span>{t("tabs.removals")}</span>
          <span className="count-badge">{removals.length}</span>
        </button>
      </div>

      <div
        className="range-panel"
        id="range-panel"
        role="tabpanel"
        aria-labelledby={activeTab === "clips" ? "clips-tab" : "removals-tab"}
        data-testid={`range-panel-${activeTab}`}
      >
        {activeTab === "clips" ? (
          clips.length === 0 ? (
            <div className="range-empty">
              <div className="range-empty-icon" aria-hidden="true">
                <Plus size={18} />
              </div>
              <h3>{t("clips.emptyTitle")}</h3>
              <p>{t("clips.emptyHint")}</p>
            </div>
          ) : (
            <ul className="range-list">
              {clips.map((clip, index) => {
                const number = index + 1;
                const displayName = clip.name.trim() || t("clips.itemTitle", { index: number });
                return (
                  <li className="range-item" key={clip.id}>
                    <span className="item-index keep" aria-hidden="true">{String(number).padStart(2, "0")}</span>
                    <div className="item-body">
                      <input
                        className="rename-input"
                        value={clip.name}
                        onChange={(event) => onRenameClip(clip.id, event.target.value)}
                        placeholder={t("clips.namePlaceholder")}
                        aria-label={t("clips.renameAria", { index: number })}
                        maxLength={80}
                        spellCheck={false}
                        autoComplete="off"
                        dir="auto"
                      />
                      <TimeMeta start={clip.start} end={clip.end} />
                    </div>
                    <div className="item-actions">
                      <button
                        type="button"
                        className="icon-button small"
                        onClick={() => onSelectClip(clip)}
                        aria-label={t("clips.previewAria", { name: displayName })}
                        title={t("clips.previewAria", { name: displayName })}
                      >
                        <Eye size={15} />
                      </button>
                      <button
                        type="button"
                        className="icon-button small danger-hover"
                        onClick={() => onDeleteClip(clip.id)}
                        aria-label={t("clips.deleteAria", { name: displayName })}
                        title={t("clips.deleteAria", { name: displayName })}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )
        ) : removals.length === 0 ? (
          <div className="range-empty">
            <div className="range-empty-icon remove" aria-hidden="true">
              <Scissors size={18} />
            </div>
            <h3>{t("removals.emptyTitle")}</h3>
            <p>{t("removals.emptyHint")}</p>
          </div>
        ) : (
          <ul className="range-list">
            {removals.map((removal, index) => {
              const number = index + 1;
              return (
                <li className="range-item" key={removal.id}>
                  <span className="item-index remove" aria-hidden="true">{String(number).padStart(2, "0")}</span>
                  <div className="item-body">
                    <span className="removal-title">{t("removals.itemTitle", { index: number })}</span>
                    <TimeMeta start={removal.start} end={removal.end} />
                  </div>
                  <div className="item-actions">
                    <button
                      type="button"
                      className="icon-button small"
                      onClick={() => onSelectRemoval(removal)}
                      aria-label={t("removals.previewAria", { index: number })}
                      title={t("removals.previewAria", { index: number })}
                    >
                      <Eye size={15} />
                    </button>
                    <button
                      type="button"
                      className="icon-button small danger-hover"
                      onClick={() => onDeleteRemoval(removal.id)}
                      aria-label={t("removals.deleteAria", { index: number })}
                      title={t("removals.deleteAria", { index: number })}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
