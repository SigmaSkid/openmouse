import { displayText } from "../i18n/index";
import { AlertTriangle } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as control from "../device/controller";
import { ensureDisplayLocale } from "../i18n/index";
import { interfaceThemeSlug } from "../features/settings/interface-preferences";
import { AppSidebar, type DesktopPage } from "./AppSidebar";
import { OverviewPage } from "../features/devices/OverviewPage";
import { NewsBanner } from "../features/news/NewsBanner";
import { BridgeManualUpdate } from "../features/bridge/BridgeManualUpdate";
import { PendingBar } from "./PendingBar";
import { HelpPanel } from "./HelpPanel";
import { ToastHost } from "./Toasts";
import { useBridgeBatteryReporter } from "../features/bridge/useBridgeBatteryReporter";
import { useBridgeProfileApplier } from "../features/bridge/useBridgeProfileApplier";
import { useControl } from "./useControl";
import { setSoundsEnabled } from "../platform/sound-manager";
import { UiLocaleContext } from "../shared/ui-locale";
import { AsciiField } from "../shared/AsciiField";
import { nativeControllerHid } from "../features/controllers/native-hid";
import { rememberedController, rememberController, type ControllerDeviceActions } from "../features/controllers/device-entry";

// Secondary pages and dialogs load on demand: the control panel's first paint
// is the device view, so nothing behind a tab or a button belongs in the
// initial bundle. Each boundary below removed its module from main.js.
const ControllerPage = lazy(() => import("../features/controllers/ControllerPage").then(m => ({ default: m.ControllerPage })));
const InterfaceSettings = lazy(() =>
  import("../features/settings/InterfaceSettings").then((m) => ({ default: m.InterfaceSettings })));
const HardwareTestPage = lazy(() =>
  import("../features/hardware-test/HardwareTestPage").then((m) => ({ default: m.HardwareTestPage })));
const GamesPage = lazy(() =>
  import("../features/games/GamesPage").then((m) => ({ default: m.GamesPage })));
const CaptureDialog = lazy(() =>
  import("../features/capture/CaptureDialog").then((m) => ({ default: m.CaptureDialog })));
const ShareProfileDialog = lazy(() =>
  import("../features/profiles/ShareProfileDialog").then((m) => ({ default: m.ShareProfileDialog })));
const WhatsNewDialog = lazy(() =>
  import("../features/news/WhatsNewDialog").then((m) => ({ default: m.WhatsNewDialog })));

const SIDEBAR_KEY = "openmouse-sidebar-collapsed-v1";

function initialSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === "1";
  } catch {
    return false;
  }
}

export function App(): ReactNode {
  const snapshot = useControl();
  useBridgeProfileApplier(snapshot);
  useBridgeBatteryReporter(snapshot);
  const panel = useRef<HTMLDivElement>(null);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [shareProfileOpen, setShareProfileOpen] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [page, setPage] = useState<DesktopPage>("home");
  const [controllerVisited, setControllerVisited] = useState(false);
  const [controllerActive, setControllerActive] = useState(false);
  const [controllerConnected, setControllerConnected] = useState(false);
  const [controllerAdded, setControllerAdded] = useState(rememberedController);
  const [controllerDetected, setControllerDetected] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(initialSidebarCollapsed);
  const { preferences, status } = snapshot;
  const locale = preferences.locale;
  const themeSlug = useMemo(() => interfaceThemeSlug(preferences.theme), [preferences.theme]);
  const showingGames = page === "games";
  const showingSettings = page === "settings" || snapshot.interfaceSettingsOpen;
  const resolvedPage: DesktopPage = showingSettings
    ? "settings"
    : page === "controllers"
      ? "controllers"
      : page === "hardware-test"
      ? "hardware-test"
      : showingGames
        ? "games"
        : (status !== null || snapshot.keyboard !== null) && snapshot.deviceView === "device"
          ? "dashboard"
          : "home";

  useEffect(() => {
    try {
      const htmlLang: Record<typeof locale, string> = {
        pt: "pt-BR",
        es: "es",
        fr: "fr",
        de: "de",
        zh: "zh-CN",
        ja: "ja",
        ko: "ko",
        ru: "ru",
        vi: "vi",
        ar: "ar",
        tr: "tr",
        en: "en",
      };
      const nextLang = htmlLang[locale] ?? "en";
      if (document.documentElement.lang !== nextLang) {
        document.documentElement.lang = nextLang;
      }
      const nextDir = locale === "ar" ? "rtl" : "ltr";
      if (document.documentElement.dir !== nextDir) {
        document.documentElement.dir = nextDir;
      }
    } catch {
    }
    // A stored non-English locale resolves its table after first paint;
    // re-render once it arrives instead of sticking on fallback strings.
    void ensureDisplayLocale(locale).then(() => {
      control.refreshInterface();
      window.dispatchEvent(new Event("openmouse-localechange"));
    });
  }, [locale]);

  useEffect(() => {
    try {
      document.documentElement.dataset.interfaceTheme = themeSlug;
    } catch {
    }
  }, [themeSlug]);

  const lastTab = useRef({ page, workspaceTab: snapshot.workspaceTab });
  useEffect(() => {
    if (lastTab.current.page === page && lastTab.current.workspaceTab === snapshot.workspaceTab) return;
    lastTab.current = { page, workspaceTab: snapshot.workspaceTab };
    panel.current?.scrollTo({ top: 0, behavior: preferences.reducedMotion ? "auto" : "smooth" });
  }, [page, snapshot.workspaceTab, preferences.reducedMotion]);

  useEffect(() => {
    setSoundsEnabled(preferences.enabledSounds);
  }, [preferences.enabledSounds]);

  const toggleSidebar = useCallback((): void => {
    setSidebarCollapsed((current) => {
      const next = !current;
      try {
        localStorage.setItem(SIDEBAR_KEY, next ? "1" : "0");
      } catch {
      }
      return next;
    });
  }, []);

  const navigate = useCallback((next: DesktopPage): void => {
    if (next === "settings") {
      control.openInterfaceSettings();
      setPage("settings");
      return;
    }
    control.closeInterfaceSettings();
    if (next === "controllers") {
      control.showDeviceList();
      setControllerVisited(true);
      setPage("controllers");
    } else if (next === "dashboard") {
      void control.showDeviceDashboard();
      setPage("dashboard");
    } else if (next === "hardware-test") {
      control.showDeviceList();
      setPage("hardware-test");
    } else if (next === "games") {
      control.showDeviceList();
      setPage("games");
    } else {
      control.showDeviceList();
      setPage("home");
    }
  }, []);

  // Discover silently, as a gamepad tester does. Gamepad API visibility
  // is gated by physical activity; polling does not enter configuration mode.
  useEffect(() => {
    if (!nativeControllerHid() || !navigator.getGamepads) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last = false;
    void import("../features/controllers/ultimate-bt-connection").then(({ supportedPads, grantedConfigurations }) => {
      const poll = async () => {
        if (disposed) return;
        try {
          if (!document.hidden) {
            const pads = supportedPads();
            const hid = nativeControllerHid();
            const config = hid ? await grantedConfigurations(hid) : [];
            if (disposed) return;
            const detected = pads.length === 1 || (pads.length === 0 && config.length === 1);
            if (detected !== last) { last = detected; setControllerDetected(detected); }
          }
        } catch { /* Leave the regular device picker usable. */ }
        if (!disposed) timer = setTimeout(poll, 350);
      };
      void poll();
    }).catch(() => undefined);
    return () => { disposed = true; if (timer !== undefined) clearTimeout(timer); };
  }, []);

  const openController = useCallback((): void => {
    control.closeInterfaceSettings();
    control.showDeviceList();
    setControllerVisited(true);
    setPage("controllers");
    // Selecting Add Device or the saved device is an explicit user action.
    // The device-specific confirmation still precedes every rumble handshake.
    void import("../features/controllers/ultimate-bt-workspace").then(({ ultimateWorkspace }) => {
      ultimateWorkspace.initialize();
      if (!ultimateWorkspace.state.active && !ultimateWorkspace.state.busy) void ultimateWorkspace.connect();
    });
  }, []);

  const addController = useCallback((): void => {
    // Remember the discovered device without switching its mode. A subsequent
    // click on its normal device card requests configuration explicitly.
    rememberController(true);
    setControllerAdded(true);
  }, []);

  const onControllerConnection = useCallback((connected: boolean): void => {
    setControllerConnected(connected);
    if (connected) {
      rememberController(true);
      setControllerAdded(true);
    }
  }, []);

  const removeController = useCallback((): void => {
    // Removing a saved entry must never silently abandon a live session.
    if (controllerActive) return;
    rememberController(false);
    setControllerAdded(false);
    setControllerVisited(false);
    setPage("home");
  }, [controllerActive]);

  const controllerDevices: ControllerDeviceActions = {
    detected: controllerDetected,
    entry: controllerAdded || controllerActive ? {
      index: "ultimate-bt",
      kind: "controller",
      name: "8BitDo Ultimate Bluetooth",
      connected: controllerConnected || controllerDetected,
      configurationMode: controllerActive,
      selected: resolvedPage === "controllers",
      canForget: !controllerActive,
      transport: "webhid",
    } : undefined,
    add: addController,
    open: openController,
    remove: removeController,
  };

  const openDevice = useCallback((index: number): void => {
    control.closeInterfaceSettings();
    setPage("home");
    void control.openDeviceOverview(index);
  }, []);

  const openWhatsNew = useCallback((): void => {
    setWhatsNewOpen(true);
  }, []);

  return (
    <UiLocaleContext.Provider value={locale}>
    <div
      className={[
        "control-shell",
        "om-shell",
        status || snapshot.keyboard || resolvedPage === "controllers" ? "" : "is-empty",
        sidebarCollapsed ? "sidebar-collapsed" : "",
        preferences.reducedMotion ? "reduce-interface-motion" : "",
        snapshot.pending.count > 0 ? "has-pending-changes" : "",
      ].filter(Boolean).join(" ")}
      data-interface-theme={themeSlug}
    >
      <AsciiField theme={themeSlug} reducedMotion={preferences.reducedMotion} />
      <AppSidebar
        snapshot={snapshot}
        page={resolvedPage}
        collapsed={sidebarCollapsed}
        onToggleCollapsed={toggleSidebar}
        onNavigate={navigate}
        onOpenWhatsNew={openWhatsNew}
        onOpenDevice={openDevice}
        controllerDevices={controllerDevices}
      />

      <main className="om-main full-desktop-main">
        <BridgeManualUpdate locale={locale} />
        <NewsBanner locale={locale} />
        {controllerActive && resolvedPage !== "controllers" ? (
          <div className="news-banner news-banner-warning" role="status">
            <AlertTriangle className="news-banner-icon" size={15} aria-hidden="true" />
            <span className="news-banner-link">8BitDo is in configuration mode.</span>
            <button className="om-btn is-sm is-ghost" type="button" onClick={() => navigate("controllers")}>Return to controller</button>
          </div>
        ) : null}
        <div className="om-content full-desktop-content" ref={panel}>
          {controllerVisited ? (
            <div hidden={resolvedPage !== "controllers"} style={resolvedPage !== "controllers" ? { display: "none" } : undefined}>
              <Suspense fallback={null}><ControllerPage onActiveChange={setControllerActive} onConnectionChange={onControllerConnection} onBack={() => navigate("home")} visible={resolvedPage === "controllers"} /></Suspense>
            </div>
          ) : null}
          <Suspense fallback={null}>
            {resolvedPage === "controllers" ? null : showingSettings ? (
              <InterfaceSettings snapshot={snapshot} />
            ) : page === "hardware-test" ? (
              <HardwareTestPage snapshot={snapshot} />
            ) : showingGames ? (
              <GamesPage snapshot={snapshot} />
            ) : (
              <OverviewPage
                snapshot={snapshot}
                onOpenCapture={() => setCaptureOpen(true)}
                onShareProfile={() => setShareProfileOpen(true)}
                controllerDevices={controllerDevices}
              />
            )}
          </Suspense>
          <p className="app-live-region" role="status" aria-live="polite">
            {displayText(locale, snapshot.readStatus)}
          </p>
        </div>
        {resolvedPage !== "controllers" ? <PendingBar /> : null}
      </main>

      {captureOpen ? (
        <Suspense fallback={null}>
          <CaptureDialog open onClose={() => setCaptureOpen(false)} locale={locale} />
        </Suspense>
      ) : null}
      {whatsNewOpen ? (
        <Suspense fallback={null}>
          <WhatsNewDialog open onClose={() => setWhatsNewOpen(false)} locale={locale} />
        </Suspense>
      ) : null}
      {shareProfileOpen ? (
        <Suspense fallback={null}>
          <ShareProfileDialog open onClose={() => setShareProfileOpen(false)} snapshot={snapshot} />
        </Suspense>
      ) : null}
      <HelpPanel locale={locale} />
      <ToastHost />
    </div>
    </UiLocaleContext.Provider>
  );
}
