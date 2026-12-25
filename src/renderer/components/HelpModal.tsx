import type { ReactNode } from "react";
import { CircleHelp } from "lucide-react";
import type { AppInfo } from "../../shared/types";
import { useI18n } from "../i18n";
import { Modal } from "./Modal";

interface HelpModalProps {
  appInfo: AppInfo;
  onClose: () => void;
}

function Key({ children }: { children: ReactNode }) {
  return <kbd>{children}</kbd>;
}

export function HelpModal({ appInfo, onClose }: HelpModalProps) {
  const { t } = useI18n();
  const mod = appInfo.platform === "darwin" ? "⌘" : "Ctrl";
  const shortcuts = [
    { label: t("help.shortcutOpen"), keys: <><Key>{mod}</Key><span>+</span><Key>O</Key></> },
    { label: t("help.shortcutPlay"), keys: <Key>Space</Key> },
    { label: t("help.shortcutUndo"), keys: <><Key>{mod}</Key><span>+</span><Key>Z</Key></> },
    { label: t("help.shortcutRedo"), keys: <><Key>{mod}</Key><span>+</span><Key>Shift</Key><span>+</span><Key>Z</Key></> },
    { label: t("help.shortcutIn"), keys: <Key>I</Key> },
    { label: t("help.shortcutOut"), keys: <Key>O</Key> },
    { label: t("help.shortcutSeek"), keys: <><Key>←</Key><Key>→</Key></> },
    { label: t("help.shortcutSeekFast"), keys: <><Key>Shift</Key><span>+</span><Key>←</Key><Key>→</Key></> },
    { label: t("help.shortcutFrameStep"), keys: <><Key>Alt</Key><span>+</span><Key>←</Key><Key>→</Key></> },
    { label: t("help.shortcutZoom"), keys: <><Key>{mod}</Key><span>+</span><span>{t("help.scroll")}</span></> },
    { label: t("help.shortcutHelp"), keys: <Key>F1</Key> },
    { label: t("help.shortcutClose"), keys: <Key>Esc</Key> },
  ];

  const bullets = [
    t("help.losslessBullet1"),
    t("help.losslessBullet2"),
    t("help.losslessBullet3"),
    t("help.losslessBullet4"),
    t("help.losslessBullet5"),
    t("help.losslessBullet6"),
  ];
  return (
    <Modal
      title={t("help.title")}
      icon={<CircleHelp size={20} />}
      size="large"
      onClose={onClose}
      footer={
        <button type="button" className="primary-button" onClick={onClose}>
          {t("common.close")}
        </button>
      }
      testId="help-modal"
    >
      <div className="help-content">
        <section>
          <h3>{t("help.quickStartTitle")}</h3>
          <ol className="help-steps">
            <li>{t("help.step1")}</li>
            <li>{t("help.step2")}</li>
            <li>{t("help.step3")}</li>
            <li>{t("help.step4")}</li>
          </ol>
        </section>

        <section>
          <h3>{t("help.shortcutsTitle")}</h3>
          <div className="shortcut-grid">
            {shortcuts.map((shortcut) => (
              <div className="shortcut-row" key={shortcut.label}>
                <span>{shortcut.label}</span>
                <span className="shortcut-keys" dir="ltr">{shortcut.keys}</span>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h3>{t("help.losslessTitle")}</h3>
          <p>{t("help.losslessIntro")}</p>
          <ul className="help-bullets">
            {bullets.map((bullet) => (
              <li key={bullet}>{bullet}</li>
            ))}
          </ul>
        </section>

        <section>
          <h3>{t("help.formatsTitle")}</h3>
          <p>{t("help.formatsVideo")}</p>
          <p>{t("help.formatsAudio")}</p>
        </section>

        <section>
          <h3>{t("help.creditsTitle")}</h3>
          <p>{t("help.creditsBody")}</p>
        </section>
      </div>
      <div className="help-version">
        <span>{t("help.versionLine", { version: appInfo.version })}</span>
        {appInfo.ffmpegVersion ? <span>· FFmpeg {appInfo.ffmpegVersion}</span> : null}
      </div>
    </Modal>
  );
}
