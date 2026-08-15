import { Fragment, useState, useEffect } from "react";
import { decode as HTMLDecode } from "he";
import truncate from "truncate";
import ModalWrapper from "@/components/ModalWrapper";
import {
  FileText,
  Info,
  ArrowSquareOut,
  GithubLogo,
  X,
  YoutubeLogo,
  LinkSimple,
  GitlabLogo,
  CheckCircle,
  Warning,
} from "@phosphor-icons/react";
import GmailLogo from "@/pages/Admin/Agents/GMailSkillPanel/gmail.png";
import GoogleCalendarLogo from "@/pages/Admin/Agents/GoogleCalendarSkillPanel/google-calendar.png";
import OutlookLogo from "@/pages/Admin/Agents/OutlookSkillPanel/outlook.png";
import { toPercentString } from "@/utils/numbers";
import { useTranslation } from "react-i18next";
import { useSourcesSidebar, usePDFViewerSidebar } from "../../ChatSidebar";
import paths from "@/utils/paths";

const CIRCLE_ICONS = {
  file: FileText,
  link: LinkSimple,
  youtube: YoutubeLogo,
  github: GithubLogo,
  gitlab: GitlabLogo,
  confluence: LinkSimple,
  drupalwiki: FileText,
  obsidian: FileText,
  paperlessNgx: FileText,
};

const CIRCLE_IMAGES = {
  gmailThread: GmailLogo,
  gmailAttachment: GmailLogo,
  googleCalendar: GoogleCalendarLogo,
  outlookThread: OutlookLogo,
  outlookAttachment: OutlookLogo,
};

/**
 * Returns the custom image for a given type, or null if no custom image is available.
 * @param {string} type
 * @returns {string|null}
 */
export function getCustomImage(type) {
  return CIRCLE_IMAGES[type] ?? null;
}

/**
 * Renders a circle with a source type icon inside, or a favicon if URL is provided.
 * @param {"file"|"link"|"youtube"|"github"|"gitlab"|"confluence"|"drupalwiki"|"obsidian"|"paperlessNgx"} props.type
 * @param {number} [props.size] - Circle diameter in px
 * @param {number} [props.iconSize] - Icon size in px
 * @param {string} [props.url] - Optional URL to fetch favicon from
 * @param {string} [props.customImage] - Optional custom image to display
 */
export function SourceTypeCircle({
  type = "file",
  size = 22,
  iconSize = 12,
  url = null,
  customImage = null,
}) {
  const Icon = CIRCLE_ICONS[type] || CIRCLE_ICONS.file;
  const [imgError, setImgError] = useState(false);

  let faviconUrl = null;
  if (type === "link" && url) {
    try {
      const hostname = new URL(url).hostname;
      faviconUrl = `https://www.google.com/s2/favicons?domain=${hostname}&sz=64`;
    } catch {
      faviconUrl = null;
    }
  }

  useEffect(() => {
    setImgError(false);
  }, [url]);

  return (
    <div
      className={`${customImage ? "bg-transparent border-none" : "bg-white light:bg-slate-100 border-zinc-800 light:border-white rounded-full"} flex items-center justify-center overflow-hidden`}
      style={{ width: size, height: size }}
    >
      {faviconUrl && !imgError ? (
        <img
          src={faviconUrl}
          alt="favicon"
          style={{ width: size, height: size }}
          className="object-cover"
          onError={() => setImgError(true)}
        />
      ) : customImage ? (
        <img
          src={customImage}
          alt={type}
          style={{ width: size, height: size }}
          className="object-contain bg-transparent"
        />
      ) : (
        <Icon size={iconSize} weight="bold" className="text-black" />
      )}
    </div>
  );
}

export function combineLikeSources(sources) {
  const indexed = sources.map((s, i) => ({ ...s, citationIndex: i + 1 }));
  const combined = {};
  indexed.forEach((source) => {
    const {
      id,
      title,
      text,
      chunkSource = "",
      score = null,
      workspaceDocId,
      workspaceSlug,
      pageNumber,
      citationIndex,
      supersession,
    } = source;
    // Group by stable document identity, falling back to title only when no
    // docId exists. Two distinct documents with the same title (e.g. duplicate
    // filenames) must NOT be merged into one citation card, and "Open PDF" must
    // resolve to each chunk's own document.
    const groupKey = workspaceDocId || `__noid__::${title}`;
    if (combined.hasOwnProperty(groupKey)) {
      combined[groupKey].chunks.push({
        id,
        text,
        chunkSource,
        score,
        pageNumber,
        citationIndex,
        workspaceDocId,
        workspaceSlug,
      });
      combined[groupKey].references += 1;
    } else {
      combined[groupKey] = {
        title,
        chunks: [
          {
            id,
            text,
            chunkSource,
            score,
            pageNumber,
            citationIndex,
            workspaceDocId,
            workspaceSlug,
          },
        ],
        references: 1,
        workspaceDocId,
        workspaceSlug,
        pageNumber,
        supersession: supersession || null,
      };
    }
  });
  return Object.values(combined);
}

export default function Citations({ sources = [] }) {
  const {
    sidebarOpen,
    openSidebar,
    closeSidebar,
    sources: currentSources,
  } = useSourcesSidebar();
  const { t } = useTranslation();
  if (sources.length === 0) return null;

  const combined = combineLikeSources(sources);
  const visibleSources = combined.slice(0, 3);
  const remainingCount = Math.max(0, combined.length - 3);

  function handleOpenSourcesSidebar() {
    if (sidebarOpen && sources === currentSources) {
      closeSidebar();
    } else {
      openSidebar(sources);
    }
  }

  return (
    <button
      onClick={handleOpenSourcesSidebar}
      className="w-fit flex items-center gap-[5px] px-[10px] py-[4px] rounded-full hover:bg-white/5 light:hover:bg-black/5 transition-colors"
      type="button"
    >
      <span className="text-xs text-white light:text-slate-800">
        {t("chat_window.sources")}
      </span>
      <div
        className="relative h-[22px]"
        style={{ width: `${visibleSources.length * 17 + 5}px` }}
      >
        {visibleSources.map((source, idx) => {
          const info = parseChunkSource(source);
          const customImage = CIRCLE_IMAGES[info.icon];
          const sourceKey =
            source.workspaceDocId || `${source.title || "source"}-${idx}`;
          return (
            <div
              key={sourceKey}
              className={`absolute top-0 size-[22px] rounded-full ${customImage ? "border-none" : "border-2 border-zinc-800 light:border-white"}`}
              style={{ left: `${idx * 17}px`, zIndex: 3 - idx }}
            >
              <SourceTypeCircle
                type={info.icon}
                size={18}
                iconSize={10}
                url={info.href}
                customImage={customImage}
              />
            </div>
          );
        })}
      </div>
      {remainingCount > 0 && (
        <span className="text-xs text-white light:text-slate-800">
          + {remainingCount}
        </span>
      )}
    </button>
  );
}

export function omitChunkHeader(text) {
  if (!text.includes("<document_metadata>")) return text;
  return text.split("</document_metadata>")[1].trim();
}

export function CitationDetailModal({ source, onClose }) {
  const {
    references,
    title,
    chunks,
    pageNumber,
    workspaceDocId,
    workspaceSlug,
    supersession,
  } = source;
  const { isUrl, text: webpageUrl, href: linkTo } = parseChunkSource(source);
  const { t } = useTranslation();
  const { openPDFViewer } = usePDFViewerSidebar();
  const canOpenPDF = !!(workspaceDocId && workspaceSlug);

  const handleOpenPDF = () => {
    onClose();
    openPDFViewer({
      workspaceDocId,
      workspaceSlug,
      pageNumber: pageNumber || 1,
      docTitle: title,
    });
  };

  return (
    <ModalWrapper isOpen={!!source}>
      <div className="w-full max-w-2xl bg-zinc-900 light:bg-white rounded-lg shadow border-2 border-zinc-700 light:border-slate-300 overflow-hidden">
        <div className="relative p-6 border-b rounded-t border-zinc-700 light:border-slate-300">
          <div className="w-full flex gap-x-2 items-center">
            {isUrl ? (
              <a
                href={linkTo}
                target="_blank"
                rel="noreferrer"
                className="text-xl w-[90%] font-semibold text-white light:text-slate-900 whitespace-nowrap hover:underline hover:text-blue-300 light:hover:text-blue-600 flex items-center gap-x-1"
              >
                <div className="flex items-center gap-x-1 max-w-full overflow-hidden">
                  <h3 className="truncate text-ellipsis whitespace-nowrap overflow-hidden w-full">
                    {webpageUrl}
                  </h3>
                  <ArrowSquareOut className="flex-shrink-0" />
                </div>
              </a>
            ) : (
              <h3 className="text-xl font-semibold text-white light:text-slate-900 overflow-hidden overflow-ellipsis whitespace-nowrap">
                {truncate(title, 45)}
              </h3>
            )}
          </div>
          {references > 1 && (
            <p className="text-xs text-zinc-400 light:text-slate-500 mt-2">
              Referenced {references} times.
            </p>
          )}
          {pageNumber && !isUrl && (
            <p className="text-xs text-zinc-400 light:text-slate-500 mt-1">
              Page {pageNumber}
            </p>
          )}
          {supersession?.displayStatus === "SUPERSEDED" && (
            <div className="flex flex-col gap-1 mt-2">
              <div className="flex items-center gap-2">
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold uppercase"
                  style={{
                    backgroundColor: "rgba(217,119,6,0.08)",
                    color: "#d97706",
                  }}
                >
                  <Warning size={12} weight="fill" />
                  {t("knowledge.superseded")}
                </span>
                <span
                  className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold uppercase"
                  style={{
                    backgroundColor: "rgba(59,130,246,0.08)",
                    color: "#3b82f6",
                  }}
                >
                  {t("explainability.historicalBadge")}
                </span>
              </div>
              {supersession.supersededByDocIds?.length > 0 && (
                <p className="text-[10px]" style={{ color: "#d97706" }}>
                  {t("knowledge.replacedBy")}{" "}
                  <button
                    type="button"
                    onClick={() => {
                      const focusId = supersession.supersededByDocIds[0];
                      if (focusId) {
                        onClose();
                        window.location.href =
                          paths.documents("circular") + `?focus=${focusId}`;
                      }
                    }}
                    className="underline hover:opacity-75 transition-opacity"
                  >
                    {t("knowledge.viewCurrent")}
                  </button>
                </p>
              )}
            </div>
          )}
          {supersession?.displayStatus === "CURRENT" && (
            <div className="flex items-center gap-2 mt-2">
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold uppercase"
                style={{
                  backgroundColor: "rgba(22,163,74,0.08)",
                  color: "#16a34a",
                }}
              >
                <CheckCircle size={12} weight="fill" />
                {t("knowledge.current")}
              </span>
            </div>
          )}
          {supersession?.effectiveDate && (
            <p className="text-xs text-zinc-400 light:text-slate-500 mt-1">
              {t("explainability.effectiveLabel")}: {supersession.effectiveDate}
            </p>
          )}
          {supersession?.currentInstruction && (
            <p className="text-xs text-zinc-400 light:text-slate-500 mt-1">
              {t("explainability.currentVerifiedInstruction")}:{" "}
              {supersession.currentInstruction.documentNumber ||
                supersession.currentInstruction.title}
            </p>
          )}
          {supersession?.reason && (
            <p className="text-xs italic text-zinc-500 light:text-slate-400 mt-1">
              {supersession.reason}
            </p>
          )}
          <button
            onClick={onClose}
            type="button"
            className="absolute top-4 right-4 transition-all duration-300 bg-transparent rounded-lg text-sm p-1 inline-flex items-center hover:bg-zinc-700 light:hover:bg-slate-200 border-transparent border"
          >
            <X
              size={24}
              weight="bold"
              className="text-white light:text-slate-900"
            />
          </button>
        </div>
        <div
          className="h-full w-full overflow-y-auto"
          style={{ maxHeight: "calc(100vh - 200px)" }}
        >
          <div className="py-7 px-9 space-y-2 flex-col">
            {chunks.map(({ text, score }, idx) => (
              <Fragment key={idx}>
                <div className="pt-6 text-white light:text-slate-900">
                  <div className="flex flex-col w-full justify-start pb-6 gap-y-1">
                    <p className="text-white light:text-slate-900 whitespace-pre-line">
                      {HTMLDecode(omitChunkHeader(text))}
                    </p>

                    {!!score && (
                      <div className="w-full flex items-center text-xs text-white/60 light:text-slate-500 gap-x-2 cursor-default">
                        <div
                          data-tooltip-id="similarity-score"
                          data-tooltip-content={`This is the semantic similarity score of this chunk of text compared to your query calculated by the vector database.`}
                          className="flex items-center gap-x-1"
                        >
                          <Info size={14} />
                          <p>
                            {toPercentString(score)}{" "}
                            {t("chat_window.similarity_match")}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                {idx !== chunks.length - 1 && (
                  <hr className="border-zinc-700 light:border-slate-300" />
                )}
              </Fragment>
            ))}
            {canOpenPDF && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={handleOpenPDF}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
                  style={{ backgroundColor: "#003087", color: "#fff" }}
                >
                  <FileText className="h-4 w-4" />
                  <span>Open PDF</span>
                </button>
              </div>
            )}
            <div className="mb-6"></div>
          </div>
        </div>
      </div>
    </ModalWrapper>
  );
}

const supportedSources = [
  "link://",
  "confluence://",
  "github://",
  "gitlab://",
  "drupalwiki://",
  "youtube://",
  "obsidian://",
  "paperless-ngx://",
  "gmail-thread://",
  "gmail-attachment://",
  "google-calendar://",
  "outlook-thread://",
  "outlook-attachment://",
];

/**
 * Parses the chunk source to get the correct title and/or display text for citations
 * which contain valid outbound links that can be clicked by the
 * user when viewing a citation. Optionally allows various icons
 * to show distinct types of sources.
 * @param {{title: string, chunks: {text: string, chunkSource: string}[]}} options
 * @returns {{isUrl: boolean, text: string, href: string, icon: string}}
 */
export function parseChunkSource({ title = "", chunks = [] }) {
  const nullResponse = {
    isUrl: false,
    text: null,
    href: null,
    icon: "file",
  };

  if (
    !chunks.length ||
    !supportedSources.some((source) =>
      chunks[0].chunkSource?.startsWith(source)
    )
  )
    return nullResponse;

  try {
    const sourceID = supportedSources.find((source) =>
      chunks[0].chunkSource?.startsWith(source)
    );
    let url, text, icon;

    // Try to parse the URL from the chunk source
    // If it fails, we'll use the title as the text and the link icon
    // but the document will not be linkable
    try {
      url = new URL(chunks[0].chunkSource.split(sourceID)[1]);
    } catch {}

    switch (sourceID) {
      case "link://":
        text = url.host + url.pathname;
        icon = "link";
        break;

      case "youtube://":
        text = title;
        icon = "youtube";
        break;

      case "github://":
        text = title;
        icon = "github";
        break;

      case "gitlab://":
        text = title;
        icon = "gitlab";
        break;

      case "confluence://":
        text = title;
        icon = "confluence";
        break;

      case "drupalwiki://":
        text = title;
        icon = "drupalwiki";
        break;

      case "obsidian://":
        text = title;
        icon = "obsidian";
        break;

      case "paperless-ngx://":
        text = title;
        icon = "paperlessNgx";
        break;

      case "gmail-thread://":
        text = title;
        icon = "gmailThread";
        break;
      case "gmail-attachment://":
        text = title;
        icon = "gmailAttachment";
        break;

      case "google-calendar://":
        text = title;
        icon = "googleCalendar";
        break;

      case "outlook-thread://":
        text = title;
        icon = "outlookThread";
        break;

      case "outlook-attachment://":
        text = title;
        icon = "outlookAttachment";
        break;

      default:
        text = url.host + url.pathname;
        icon = "link";
        break;
    }

    return {
      isUrl: !!url,
      href: url?.toString() ?? "#",
      text,
      icon,
    };
  } catch (err) {
    console.warn(`Unsupported source identifier ${chunks[0].chunkSource}`, err);
  }
  return nullResponse;
}
