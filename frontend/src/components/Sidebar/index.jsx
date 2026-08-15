import React, { useEffect, useState } from "react";
import {
  Plus,
  List,
  House,
  FileText,
  BookOpen,
  Monitor,
  ClipboardText,
  Folder,
  Gear,
  Question,
} from "@phosphor-icons/react";
import useLogo from "@/hooks/useLogo";
import { Link } from "react-router-dom";
import paths, { isPathMatch } from "@/utils/paths";
import { useSidebarToggle, ToggleSidebarButton } from "./SidebarToggle";
import { NEW_TEMP_CHAT_EVENT } from "@/utils/constants";
import { useTranslation } from "react-i18next";

function dispatchNewChat() {
  window.dispatchEvent(new CustomEvent(NEW_TEMP_CHAT_EVENT));
}

function NavLink({ item, location, onClick }) {
  const isActive = isPathMatch(item.to, location);
  return (
    <Link
      to={item.to}
      onClick={onClick}
      className={`flex w-full h-[40px] gap-x-3 px-4 rounded-lg items-center transition-all duration-200 ${
        isActive
          ? "bg-white/15 text-white light:!text-white"
          : "text-white/70 hover:bg-white/10 hover:text-white"
      }`}
    >
      <item.icon className="h-[18px] w-[18px] flex-shrink-0" />
      <span className="text-sm font-medium">{item.label}</span>
    </Link>
  );
}

function SectionLabel({ children }) {
  return (
    <p className="px-4 pt-4 pb-1 text-[10px] font-semibold uppercase tracking-wider text-white/40">
      {children}
    </p>
  );
}

export default function Sidebar() {
  const { t } = useTranslation();
  const { logo } = useLogo();
  const { showSidebar, setShowSidebar, canToggleSidebar } = useSidebarToggle();
  const location =
    typeof window !== "undefined" ? window.location.pathname : "/";

  const mainItems = [
    { icon: House, label: t("sidebar.home"), to: paths.home() },
  ];
  const knowledgeItems = [
    {
      icon: FileText,
      label: t("sidebar.circulars"),
      to: paths.documents("circular"),
    },
    { icon: BookOpen, label: t("sidebar.sops"), to: paths.documents("sop") },
    {
      icon: Monitor,
      label: t("sidebar.cbsManuals"),
      to: paths.documents("cbs-manual"),
    },
    {
      icon: ClipboardText,
      label: t("sidebar.forms"),
      to: paths.documents("form"),
    },
  ];
  const documentsItem = {
    icon: Folder,
    label: "Documents",
    to: paths.settings.documents(),
  };
  const settingsItem = {
    icon: Gear,
    label: t("sidebar.settings"),
    to: paths.settings.interface(),
  };

  return (
    <>
      <div
        style={{
          width: showSidebar ? "292px" : "0px",
          paddingLeft: showSidebar ? "0px" : "16px",
        }}
        className="relative transition-all duration-500"
      >
        {canToggleSidebar && (
          <ToggleSidebarButton
            showSidebar={showSidebar}
            setShowSidebar={setShowSidebar}
          />
        )}
        <div className="overflow-hidden h-full">
          <div
            className={`h-full flex flex-col transition-opacity duration-500 ${showSidebar ? "opacity-100" : "opacity-0"}`}
            style={{ backgroundColor: "#003087" }}
          >
            {/* Logo area */}
            <div className="flex shrink-0 w-full justify-center mt-0 mb-2 px-4">
              <Link to={paths.home()} aria-label={t("sidebar.home")}>
                <div className="h-[160px] w-full overflow-hidden">{logo}</div>
              </Link>
            </div>

            {/* New Chat Button */}
            <div className="px-3 pb-4 -mt-8">
              <button
                onClick={dispatchNewChat}
                className="flex w-full h-[44px] gap-x-2 rounded-lg justify-center items-center transition-all duration-300"
                style={{ backgroundColor: "#fecf56" }}
              >
                <Plus className="h-5 w-5 text-white" />
                <span className="text-white text-sm font-semibold">
                  {t("sidebar.newChat")}
                </span>
              </button>
            </div>

            {/* Navigation Menu */}
            <nav className="flex flex-col gap-y-1 px-3 flex-grow overflow-y-auto">
              <SectionLabel>{t("sidebar.main")}</SectionLabel>
              {mainItems.map((item) => (
                <NavLink key={item.label} item={item} location={location} />
              ))}

              <SectionLabel>{t("sidebar.knowledge")}</SectionLabel>
              {knowledgeItems.map((item) => (
                <NavLink key={item.label} item={item} location={location} />
              ))}
            </nav>

            {/* Bottom section */}
            <div className="shrink-0 px-3 pb-4 pt-2 border-t border-white/10">
              <NavLink item={documentsItem} location={location} />
              <NavLink item={settingsItem} location={location} />

              {/* Help & Support */}
              <a
                href="#"
                className="flex items-center gap-x-2 px-4 py-2 mt-1 text-white/60 hover:text-white text-xs transition-colors"
              >
                <Question className="h-4 w-4" />
                <span>{t("sidebar.helpSupport")}</span>
              </a>

              {/* Copyright */}
              <div className="px-4 pt-2">
                <p className="text-white/50 text-xs">
                  &copy; {new Date().getFullYear()} {t("sidebar.indianBank")}
                </p>
                <p className="text-white/30 text-[10px] mt-0.5">
                  {t("sidebar.staffAi")}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

export function SidebarMobileHeader() {
  const { t } = useTranslation();
  const { logo } = useLogo();
  const [showSidebar, setShowSidebar] = useState(false);
  const [showBgOverlay, setShowBgOverlay] = useState(false);
  const location =
    typeof window !== "undefined" ? window.location.pathname : "/";

  useEffect(() => {
    function handleBg() {
      if (showSidebar) {
        setTimeout(() => setShowBgOverlay(true), 300);
      } else {
        setShowBgOverlay(false);
      }
    }
    handleBg();
  }, [showSidebar]);

  const mainItems = [
    { icon: House, label: t("sidebar.home"), to: paths.home() },
  ];
  const knowledgeItems = [
    {
      icon: FileText,
      label: t("sidebar.circulars"),
      to: paths.documents("circular"),
    },
    { icon: BookOpen, label: t("sidebar.sops"), to: paths.documents("sop") },
    {
      icon: Monitor,
      label: t("sidebar.cbsManuals"),
      to: paths.documents("cbs-manual"),
    },
    {
      icon: ClipboardText,
      label: t("sidebar.forms"),
      to: paths.documents("form"),
    },
  ];
  const documentsItemMobile = {
    icon: Folder,
    label: "Documents",
    to: paths.settings.documents(),
  };
  const settingsItem = {
    icon: Gear,
    label: t("sidebar.settings"),
    to: paths.settings.interface(),
  };

  return (
    <>
      <div
        aria-label="Show sidebar"
        className="fixed top-0 left-0 right-0 z-10 flex justify-between items-center px-4 py-2 shadow-lg h-16"
        style={{ backgroundColor: "#003087" }}
      >
        <button
          onClick={() => setShowSidebar(true)}
          className="rounded-md p-2 flex items-center justify-center text-white"
        >
          <List className="h-6 w-6" />
        </button>
        <div className="flex items-center justify-center flex-grow">
          <div style={{ maxHeight: "40px" }}>{logo}</div>
        </div>
        <div className="w-12"></div>
      </div>

      {/* Slide-in drawer */}
      <div
        style={{
          transform: showSidebar ? `translateX(0vw)` : `translateX(-100vw)`,
        }}
        className="z-50 fixed top-0 left-0 transition-all duration-500 w-full h-full"
      >
        <div
          className={`fixed top-0 left-0 w-screen h-screen ${
            showBgOverlay ? "opacity-75" : "opacity-0"
          } transition-opacity duration-300 bg-black`}
          onClick={() => setShowSidebar(false)}
        />
        <div
          className="h-full fixed top-0 left-0 rounded-r-[26px] w-[80%] p-[18px] flex flex-col overflow-y-auto"
          style={{ backgroundColor: "#003087" }}
        >
          {/* Logo */}
          <div className="flex shrink-1 w-fit items-center justify-start mb-4">
            <div className="max-h-[56px]">{logo}</div>
          </div>

          {/* New Chat Button */}
          <button
            onClick={() => {
              dispatchNewChat();
              setShowSidebar(false);
            }}
            className="flex w-full h-[44px] gap-x-2 rounded-lg justify-center items-center mb-4 transition-all duration-300"
            style={{ backgroundColor: "#fecf56" }}
          >
            <Plus className="h-5 w-5 text-white" />
            <span className="text-white text-sm font-semibold">
              {t("sidebar.newChat")}
            </span>
          </button>

          {/* Navigation */}
          <nav className="flex flex-col gap-y-1 flex-grow">
            <SectionLabel>{t("sidebar.main")}</SectionLabel>
            {mainItems.map((item) => (
              <NavLink
                key={item.label}
                item={item}
                location={location}
                onClick={() => setShowSidebar(false)}
              />
            ))}

            <SectionLabel>{t("sidebar.knowledge")}</SectionLabel>
            {knowledgeItems.map((item) => (
              <NavLink
                key={item.label}
                item={item}
                location={location}
                onClick={() => setShowSidebar(false)}
              />
            ))}

            <SectionLabel>{t("sidebar.personal")}</SectionLabel>
            <NavLink
              item={documentsItemMobile}
              location={location}
              onClick={() => setShowSidebar(false)}
            />
            <NavLink
              item={settingsItem}
              location={location}
              onClick={() => setShowSidebar(false)}
            />
          </nav>

          {/* Bottom section */}
          <div className="shrink-0 pt-2 border-t border-white/10">
            <a
              href="#"
              className="flex items-center gap-x-2 px-4 py-2 text-white/60 hover:text-white text-xs transition-colors"
            >
              <Question className="h-4 w-4" />
              <span>{t("sidebar.helpSupport")}</span>
            </a>
            <div className="px-4 pt-2">
              <p className="text-white/50 text-xs">
                &copy; {new Date().getFullYear()} {t("sidebar.indianBank")}
              </p>
              <p className="text-white/30 text-[10px] mt-0.5">
                {t("sidebar.staffAi")}
              </p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
