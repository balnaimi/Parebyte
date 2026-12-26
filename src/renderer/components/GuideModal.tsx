import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  BookOpen,
  History,
  Keyboard,
  LayoutDashboard,
  LifeBuoy,
  Lightbulb,
  ListVideo,
  RefreshCw,
  Rocket,
  Scissors,
  Upload,
} from "lucide-react";
import type { AppInfo } from "../../shared/types";
import { useI18n } from "../i18n";
import { Modal } from "./Modal";

interface GuideModalProps {
  appInfo: AppInfo;
  onClose: () => void;
}

const GUIDE_SECTIONS = [
  { id: "start", labelKey: "guide.nav.start", icon: Rocket },
  { id: "workspace", labelKey: "guide.nav.workspace", icon: LayoutDashboard },
  { id: "selection", labelKey: "guide.nav.selection", icon: Scissors },
  { id: "lists", labelKey: "guide.nav.lists", icon: ListVideo },
  { id: "export", labelKey: "guide.nav.export", icon: Upload },
  { id: "session", labelKey: "guide.nav.session", icon: History },
  { id: "updates", labelKey: "guide.nav.updates", icon: RefreshCw },
  { id: "shortcuts", labelKey: "guide.nav.shortcuts", icon: Keyboard },
  { id: "troubleshooting", labelKey: "guide.nav.troubleshooting", icon: LifeBuoy },
] as const;

type GuideSectionId = (typeof GUIDE_SECTIONS)[number]["id"];

const FAQ_KEYS = Array.from({ length: 12 }, (_, index) => ({
  question: `guide.troubleshooting.q${index + 1}`,
  answer: `guide.troubleshooting.a${index + 1}`,
}));

const WORKSPACE_ITEMS = Array.from({ length: 6 }, (_, index) => ({
  title: `guide.workspace.item${index + 1}Title`,
  body: `guide.workspace.item${index + 1}`,
}));

const LOSSLESS_BULLETS = Array.from({ length: 6 }, (_, index) => `guide.export.losslessBullet${index + 1}`);

function Key({ children }: { children: ReactNode }) {
  return <kbd>{children}</kbd>;
}

export function GuideModal({ appInfo, onClose }: GuideModalProps) {
  const { t } = useI18n();
  const [activeSection, setActiveSection] = useState<GuideSectionId>("start");
  const contentRef = useRef<HTMLDivElement>(null);
  const mod = appInfo.platform === "darwin" ? "⌘" : "Ctrl";

  useEffect(() => {
    contentRef.current?.scrollTo(0, 0);
  }, [activeSection]);

  const shortcuts = [
    { label: t("guide.shortcuts.open"), keys: <><Key>{mod}</Key><span>+</span><Key>O</Key></> },
    { label: t("guide.shortcuts.play"), keys: <Key>Space</Key> },
    { label: t("guide.shortcuts.undo"), keys: <><Key>{mod}</Key><span>+</span><Key>Z</Key></> },
    { label: t("guide.shortcuts.redo"), keys: <><Key>{mod}</Key><span>+</span><Key>Shift</Key><span>+</span><Key>Z</Key></> },
    { label: t("guide.shortcuts.in"), keys: <Key>I</Key> },
    { label: t("guide.shortcuts.out"), keys: <Key>O</Key> },
    { label: t("guide.shortcuts.seek"), keys: <><Key>←</Key><Key>→</Key></> },
    { label: t("guide.shortcuts.seekFast"), keys: <><Key>Shift</Key><span>+</span><Key>←</Key><Key>→</Key></> },
    { label: t("guide.shortcuts.frameStep"), keys: <><Key>Alt</Key><span>+</span><Key>←</Key><Key>→</Key></> },
    { label: t("guide.shortcuts.zoom"), keys: <><Key>{mod}</Key><span>+</span><span>{t("guide.shortcuts.scroll")}</span></> },
    { label: t("guide.shortcuts.guide"), keys: <Key>F1</Key> },
    { label: t("guide.shortcuts.close"), keys: <Key>Esc</Key> },
  ];

  let sectionContent: ReactNode;
  switch (activeSection) {
    case "workspace":
      sectionContent = (
        <section className="guide-section">
          <h3 data-testid="guide-section-heading">{t("guide.workspace.heading")}</h3>
          <p>{t("guide.workspace.intro")}</p>
          <ul className="guide-list">
            {WORKSPACE_ITEMS.map((item) => (
              <li key={item.title}>
                <strong>{t(item.title)}</strong> {t(item.body)}
              </li>
            ))}
          </ul>
        </section>
      );
      break;
    case "selection":
      sectionContent = (
        <section className="guide-section">
          <h3 data-testid="guide-section-heading">{t("guide.selection.heading")}</h3>
          <p>{t("guide.selection.intro")}</p>
          <p>{t("guide.selection.timeFields")}</p>
          <ul className="guide-list">
            <li>{t("guide.selection.playFromIn")}</li>
            <li>{t("guide.selection.stop")}</li>
            <li>{t("guide.selection.loop")}</li>
            <li>{t("guide.selection.frameStep")}</li>
            <li>{t("guide.selection.snap")}</li>
            <li>{t("guide.selection.zoom")}</li>
            <li>{t("guide.selection.shortcuts")}</li>
          </ul>
        </section>
      );
      break;
    case "lists":
      sectionContent = (
        <section className="guide-section">
          <h3 data-testid="guide-section-heading">{t("guide.lists.heading")}</h3>
          <p>{t("guide.lists.intro")}</p>
          <ul className="guide-list">
            <li>{t("guide.lists.saveClip")}</li>
            <li>{t("guide.lists.markRemoval")}</li>
            <li>{t("guide.lists.listActions")}</li>
            <li>{t("guide.lists.both")}</li>
          </ul>
          <div className="guide-tip">
            <Lightbulb size={16} aria-hidden="true" />
            <span>{t("guide.lists.tip")}</span>
          </div>
        </section>
      );
      break;
    case "export":
      sectionContent = (
        <section className="guide-section">
          <h3 data-testid="guide-section-heading">{t("guide.export.heading")}</h3>
          <p>{t("guide.export.intro")}</p>
          <ol className="guide-steps">
            <li>{t("guide.export.step1")}</li>
            <li>{t("guide.export.step2")}</li>
            <li>{t("guide.export.step3")}</li>
            <li>{t("guide.export.step4")}</li>
          </ol>
          <h4>{t("guide.export.losslessTitle")}</h4>
          <p>{t("guide.export.losslessIntro")}</p>
          <ul className="guide-list">
            {LOSSLESS_BULLETS.map((key) => (
              <li key={key}>{t(key)}</li>
            ))}
          </ul>
          <h4>{t("guide.export.formatsTitle")}</h4>
          <p>{t("guide.export.formatsVideo")}</p>
          <p>{t("guide.export.formatsAudio")}</p>
        </section>
      );
      break;
    case "session":
      sectionContent = (
        <section className="guide-section">
          <h3 data-testid="guide-section-heading">{t("guide.session.heading")}</h3>
          <p>{t("guide.session.intro")}</p>
          <ul className="guide-list">
            <li>{t("guide.session.saved")}</li>
            <li>{t("guide.session.restore")}</li>
            <li>{t("guide.session.replace")}</li>
            <li>{t("guide.session.undo")}</li>
            <li>{t("guide.session.history")}</li>
            <li>{t("guide.session.settings")}</li>
          </ul>
        </section>
      );
      break;
    case "updates":
      sectionContent = (
        <section className="guide-section">
          <h3 data-testid="guide-section-heading">{t("guide.updates.heading")}</h3>
          <p>{t("guide.updates.intro")}</p>
          <ul className="guide-list">
            <li>{t("guide.updates.bullet1")}</li>
            <li>{t("guide.updates.bullet2")}</li>
            <li>{t("guide.updates.bullet3")}</li>
            <li>{t("guide.updates.bullet4")}</li>
          </ul>
        </section>
      );
      break;
    case "shortcuts":
      sectionContent = (
        <section className="guide-section">
          <h3 data-testid="guide-section-heading">{t("guide.shortcuts.heading")}</h3>
          <p>{t("guide.shortcuts.intro")}</p>
          <div className="shortcut-grid">
            {shortcuts.map((shortcut) => (
              <div className="shortcut-row" key={shortcut.label}>
                <span>{shortcut.label}</span>
                <span className="shortcut-keys" dir="ltr">{shortcut.keys}</span>
              </div>
            ))}
          </div>
        </section>
      );
      break;
    case "troubleshooting":
      sectionContent = (
        <section className="guide-section">
          <h3 data-testid="guide-section-heading">{t("guide.troubleshooting.heading")}</h3>
          <p>{t("guide.troubleshooting.intro")}</p>
          <div className="guide-faq">
            {FAQ_KEYS.map((faq) => (
              <div className="guide-faq-item" key={faq.question}>
                <h4>{t(faq.question)}</h4>
                <p>{t(faq.answer)}</p>
              </div>
            ))}
          </div>
        </section>
      );
      break;
    default:
      sectionContent = (
        <section className="guide-section">
          <h3 data-testid="guide-section-heading">{t("guide.start.heading")}</h3>
          <p>{t("guide.start.intro")}</p>
          <ol className="guide-steps">
            <li>{t("guide.start.step1")}</li>
            <li>{t("guide.start.step2")}</li>
            <li>{t("guide.start.step3")}</li>
            <li>{t("guide.start.step4")}</li>
            <li>{t("guide.start.step5")}</li>
          </ol>
          <div className="guide-tip">
            <Lightbulb size={16} aria-hidden="true" />
            <span>{t("guide.start.tip")}</span>
          </div>
          <p className="guide-meta">{t("guide.start.credits")}</p>
        </section>
      );
  }

  return (
    <Modal
      title={t("guide.title")}
      subtitle={t("guide.subtitle")}
      icon={<BookOpen size={20} />}
      size="large"
      onClose={onClose}
      footer={
        <div className="guide-footer">
          <span className="guide-version">
            {t("guide.versionLine", { version: appInfo.version })}
            {appInfo.ffmpegVersion ? <span> · FFmpeg {appInfo.ffmpegVersion}</span> : null}
          </span>
          <button type="button" className="primary-button" onClick={onClose}>
            {t("common.close")}
          </button>
        </div>
      }
      testId="guide-modal"
    >
      <div className="guide-layout">
        <nav className="guide-nav" aria-label={t("guide.navLabel")}>
          {GUIDE_SECTIONS.map((section) => {
            const Icon = section.icon;
            const active = activeSection === section.id;
            return (
              <button
                key={section.id}
                type="button"
                className={`guide-nav-button ${active ? "is-active" : ""}`}
                onClick={() => setActiveSection(section.id)}
                aria-current={active ? "page" : undefined}
                aria-controls="guide-content"
                data-testid={`guide-nav-${section.id}`}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{t(section.labelKey)}</span>
              </button>
            );
          })}
        </nav>
        <div
          id="guide-content"
          ref={contentRef}
          className="guide-content"
          tabIndex={0}
          role="region"
          aria-label={t("guide.contentLabel")}
        >
          {sectionContent}
        </div>
      </div>
    </Modal>
  );
}
