import React, { useEffect, useState } from "react";
import {
  Plus,
  List,
  House,
  Files,
  BookmarkSimple,
  Clock,
  Gear,
  Question,
} from "@phosphor-icons/react";
import useLogo from "@/hooks/useLogo";
import { Link } from "react-router-dom";
import paths from "@/utils/paths";
import { useSidebarToggle, ToggleSidebarButton } from "./SidebarToggle";
import { NEW_TEMP_CHAT_EVENT } from "@/utils/constants";

function dispatchNewChat() {
  window.dispatchEvent(new CustomEvent(NEW_TEMP_CHAT_EVENT));
}

const NAV_ITEMS = [
  { icon: House, label: "Home", to: paths.home() },
  { icon: Files, label: "Documents", to: paths.settings.documents() },
  { icon: BookmarkSimple, label: "Bookmarks", to: "#" },
  { icon: Clock, label: "Chat History", to: "#" },
  { icon: Gear, label: "Settings", to: paths.settings.interface() },
];

export default function Sidebar() {
  const { logo } = useLogo();
  const { showSidebar, setShowSidebar, canToggleSidebar } = useSidebarToggle();
  const location =
    typeof window !== "undefined" ? window.location.pathname : "/";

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
            <div className="flex shrink-0 w-full justify-center mt-[18px] mb-3 px-4">
              <Link to={paths.home()} aria-label="Home">
                <div className="max-h-[56px]">{logo}</div>
              </Link>
            </div>

            {/* New Chat Button */}
            <div className="px-3 pb-4">
              <button
                onClick={dispatchNewChat}
                className="flex w-full h-[44px] gap-x-2 rounded-lg justify-center items-center transition-all duration-300"
                style={{ backgroundColor: "#D4A017" }}
              >
                <Plus className="h-5 w-5 text-white" />
                <span className="text-white text-sm font-semibold">
                  New Chat
                </span>
              </button>
            </div>

            {/* Navigation Menu */}
            <nav className="flex flex-col gap-y-1 px-3 flex-grow">
              {NAV_ITEMS.map((item) => {
                const isActive = location === item.to;
                return (
                  <Link
                    key={item.label}
                    to={item.to}
                    className={`flex w-full h-[40px] gap-x-3 px-4 rounded-lg items-center transition-all duration-200 ${
                      isActive
                        ? "bg-white/15 text-white"
                        : "text-white/70 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <item.icon className="h-[18px] w-[18px] flex-shrink-0" />
                    <span className="text-sm font-medium">{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            {/* Bottom section */}
            <div className="shrink-0 px-3 pb-4 pt-2">
              {/* Building placeholder */}
              <BuildingPlaceholder />

              {/* Help & Support */}
              <a
                href="#"
                className="flex items-center gap-x-2 px-2 py-2 text-white/60 hover:text-white text-xs transition-colors"
              >
                <Question className="h-4 w-4" />
                <span>Help & Support</span>
              </a>

              {/* Copyright */}
              <div className="px-2 pt-2">
                <p className="text-white/50 text-xs">
                  &copy; {new Date().getFullYear()} Indian Bank
                </p>
                <p className="text-white/30 text-[10px] mt-0.5">
                  Powered by AI
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function BuildingPlaceholder() {
  return (
    <div
      className="w-full h-20 mb-2 rounded-lg flex items-end justify-center overflow-hidden"
      style={{
        background:
          "linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(255,255,255,0.05) 100%)",
      }}
    >
      <svg
        viewBox="0 0 200 60"
        className="w-full h-full"
        preserveAspectRatio="xMidYMax meet"
      >
        {/* Building base */}
        <rect
          x="20"
          y="20"
          width="160"
          height="40"
          rx="1"
          fill="rgba(255,255,255,0.08)"
        />
        {/* Columns */}
        <rect
          x="30"
          y="10"
          width="8"
          height="50"
          rx="1"
          fill="rgba(255,255,255,0.06)"
        />
        <rect
          x="50"
          y="10"
          width="8"
          height="50"
          rx="1"
          fill="rgba(255,255,255,0.06)"
        />
        <rect
          x="70"
          y="10"
          width="8"
          height="50"
          rx="1"
          fill="rgba(255,255,255,0.06)"
        />
        <rect
          x="90"
          y="10"
          width="8"
          height="50"
          rx="1"
          fill="rgba(255,255,255,0.06)"
        />
        <rect
          x="110"
          y="10"
          width="8"
          height="50"
          rx="1"
          fill="rgba(255,255,255,0.06)"
        />
        <rect
          x="130"
          y="10"
          width="8"
          height="50"
          rx="1"
          fill="rgba(255,255,255,0.06)"
        />
        <rect
          x="150"
          y="10"
          width="8"
          height="50"
          rx="1"
          fill="rgba(255,255,255,0.06)"
        />
        {/* Dome */}
        <path d="M55 10 Q65 0 75 10" fill="rgba(255,255,255,0.1)" />
        <path d="M85 10 Q95 -2 105 10" fill="rgba(255,255,255,0.1)" />
        <path d="M120 10 Q130 -2 140 10" fill="rgba(255,255,255,0.1)" />
        {/* Windows */}
        <rect
          x="40"
          y="30"
          width="4"
          height="6"
          fill="rgba(255,255,255,0.04)"
        />
        <rect
          x="60"
          y="30"
          width="4"
          height="6"
          fill="rgba(255,255,255,0.04)"
        />
        <rect
          x="80"
          y="30"
          width="4"
          height="6"
          fill="rgba(255,255,255,0.04)"
        />
        <rect
          x="100"
          y="30"
          width="4"
          height="6"
          fill="rgba(255,255,255,0.04)"
        />
        <rect
          x="120"
          y="30"
          width="4"
          height="6"
          fill="rgba(255,255,255,0.04)"
        />
        <rect
          x="140"
          y="30"
          width="4"
          height="6"
          fill="rgba(255,255,255,0.04)"
        />
      </svg>
    </div>
  );
}

export function SidebarMobileHeader() {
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
            className="flex w-full h-[44px] gap-x-2 rounded-lg justify-center items-center mb-4"
            style={{ backgroundColor: "#D4A017" }}
          >
            <Plus className="h-5 w-5 text-white" />
            <span className="text-white text-sm font-semibold">New Chat</span>
          </button>

          {/* Navigation */}
          <nav className="flex flex-col gap-y-1 flex-grow">
            {NAV_ITEMS.map((item) => {
              const isActive = location === item.to;
              return (
                <Link
                  key={item.label}
                  to={item.to}
                  onClick={() => setShowSidebar(false)}
                  className={`flex w-full h-[40px] gap-x-3 px-4 rounded-lg items-center transition-all duration-200 ${
                    isActive
                      ? "bg-white/15 text-white"
                      : "text-white/70 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <item.icon className="h-[18px] w-[18px] flex-shrink-0" />
                  <span className="text-sm font-medium">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Bottom section */}
          <div className="shrink-0 pt-2">
            <BuildingPlaceholder />
            <a
              href="#"
              className="flex items-center gap-x-2 px-2 py-2 text-white/60 hover:text-white text-xs transition-colors"
            >
              <Question className="h-4 w-4" />
              <span>Help & Support</span>
            </a>
            <div className="px-2 pt-2">
              <p className="text-white/50 text-xs">
                &copy; {new Date().getFullYear()} Indian Bank
              </p>
              <p className="text-white/30 text-[10px] mt-0.5">Powered by AI</p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
