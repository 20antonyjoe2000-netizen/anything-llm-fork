import React, { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { isMobile } from "react-device-detect";
import Sidebar, { SidebarMobileHeader } from "@/components/Sidebar";
import WorkspaceDocuments from "@/models/workspaceDocuments";
import { GLOBAL_WORKSPACE_SLUG } from "@/utils/constants";
import { useTranslation } from "react-i18next";
import KnowledgeHeader from "@/components/knowledge/KnowledgeHeader";
import KnowledgeTabs from "@/components/knowledge/KnowledgeTabs";
import KnowledgeSearch from "@/components/knowledge/KnowledgeSearch";
import KnowledgeFilters from "@/components/knowledge/KnowledgeFilters";
import DocumentRow from "@/components/knowledge/DocumentRow";
import DocumentEmptyState from "@/components/knowledge/DocumentEmptyState";
import DocumentSkeletonRows from "@/components/knowledge/DocumentSkeletonRows";
import paths from "@/utils/paths";

const VALID_TYPES = ["circular", "sop", "cbs_manual", "form"];

function normalizeType(raw) {
  if (!raw || raw === "all") return "all";
  const normalized = raw.replace(/-/g, "_");
  return VALID_TYPES.includes(normalized) ? normalized : "all";
}

export default function KnowledgeLibrary() {
  const { t } = useTranslation();
  const { documentType: rawType } = useParams();
  const activeType = normalizeType(rawType);
  const [searchParams] = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [docs, setDocs] = useState([]);
  const [query, setQuery] = useState("");
  const [downloadingId, setDownloadingId] = useState(null);
  const [selectedDepartment, setSelectedDepartment] = useState(null);
  const [selectedYear, setSelectedYear] = useState(null);
  const [selectedStatus, setSelectedStatus] = useState(null);
  const [focusedDocId, setFocusedDocId] = useState(null);
  const [notFoundFocus, setNotFoundFocus] = useState(null);

  useEffect(() => {
    let alive = true;
    WorkspaceDocuments.list(GLOBAL_WORKSPACE_SLUG).then((documents) => {
      if (!alive) return;
      setDocs(documents);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Build allDocsById lookup for DocumentRow
  const allDocsById = useMemo(() => {
    const map = {};
    for (const d of docs) map[d.docId] = d;
    return map;
  }, [docs]);

  // Handle ?focus= param: reset filters, set focused doc
  useEffect(() => {
    const focusId = searchParams.get("focus");
    if (!focusId || loading || docs.length === 0) return;

    const doc = docs.find((d) => d.docId === focusId);
    if (!doc) {
      setNotFoundFocus(focusId);
      return;
    }

    setSelectedStatus(null);
    setSelectedDepartment(null);
    setSelectedYear(null);
    setQuery("");
    setFocusedDocId(focusId);
  }, [searchParams, docs, loading]);

  // Scroll focused doc into view and clear highlight after 2s
  useEffect(() => {
    if (!focusedDocId || loading) return;

    const timer = setTimeout(() => {
      const el = document.getElementById(`doc-row-${focusedDocId}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 200);

    const clearTimer = setTimeout(() => {
      setFocusedDocId(null);
    }, 2200);

    return () => {
      clearTimeout(timer);
      clearTimeout(clearTimer);
    };
  }, [focusedDocId, loading]);

  const { departments, years } = useMemo(() => {
    const deptSet = new Set();
    const yearSet = new Set();
    for (const d of docs) {
      if (d.department) deptSet.add(d.department);
      if (d.issueDate) {
        const y = new Date(d.issueDate).getFullYear();
        if (!Number.isNaN(y)) yearSet.add(String(y));
      }
    }
    return {
      departments: [...deptSet].sort(),
      years: [...yearSet].sort((a, b) => b - a),
    };
  }, [docs]);

  const statuses = useMemo(() => {
    const set = new Set();
    for (const d of docs) {
      if (d.displayStatus) set.add(d.displayStatus);
    }
    return [...set];
  }, [docs]);

  // Pre-compute instruction chains for circulars
  const chainMap = useMemo(() => {
    const map = {};
    if (docs.length === 0) return map;

    const docById = {};
    for (const d of docs) docById[d.docId] = d;

    // Build reverse lookup: docId → [newer docIds that supersede this doc]
    const supersededBy = {};
    for (const d of docs) {
      if (d.supersedesDocId && docById[d.supersedesDocId]) {
        if (!supersededBy[d.supersedesDocId]) {
          supersededBy[d.supersedesDocId] = [];
        }
        supersededBy[d.supersedesDocId].push(d.docId);
      }
    }

    for (const d of docs) {
      // Walk backward to find root (oldest)
      let root = d.docId;
      const visitedBack = new Set([root]);
      while (docById[root]?.supersedesDocId) {
        const prev = docById[root].supersedesDocId;
        if (!docById[prev] || visitedBack.has(prev)) break;
        visitedBack.add(prev);
        root = prev;
      }

      // Walk forward from root to build chain
      const chain = [];
      let walker = root;
      const visited = new Set();
      let ambiguous = false;

      while (docById[walker]) {
        if (visited.has(walker)) {
          ambiguous = true;
          break;
        }
        visited.add(walker);

        const w = docById[walker];
        chain.push({
          docId: w.docId,
          documentNumber: w.documentNumber,
          title: w.title,
          issueDate: w.issueDate,
          displayStatus: w.displayStatus,
        });

        const successors = supersededBy[walker] || [];
        if (successors.length === 0) break;
        if (successors.length > 1) {
          ambiguous = true;
          break;
        }
        walker = successors[0];
      }

      if (chain.length >= 2) {
        map[d.docId] = { chain, ambiguous };
      }
    }

    return map;
  }, [docs]);

  const filtered = useMemo(() => {
    let result =
      activeType === "all"
        ? docs
        : docs.filter((d) => d.documentType === activeType);

    const q = query.trim().toLowerCase();
    if (q) {
      result = result.filter(
        (d) =>
          (d.title || "").toLowerCase().includes(q) ||
          (d.filename || "").toLowerCase().includes(q) ||
          (d.documentNumber || "").toLowerCase().includes(q) ||
          (d.department || "").toLowerCase().includes(q)
      );
    }

    if (selectedDepartment) {
      result = result.filter((d) => d.department === selectedDepartment);
    }
    if (selectedYear) {
      result = result.filter((d) => {
        if (!d.issueDate) return false;
        const y = String(new Date(d.issueDate).getFullYear());
        return !Number.isNaN(y) && y === selectedYear;
      });
    }
    if (selectedStatus) {
      result = result.filter((d) => d.displayStatus === selectedStatus);
    }

    result.sort((a, b) => {
      const aDate = a.issueDate ? new Date(a.issueDate).getTime() : 0;
      const bDate = b.issueDate ? new Date(b.issueDate).getTime() : 0;
      return (bDate || 0) - (aDate || 0);
    });

    return result;
  }, [
    docs,
    activeType,
    query,
    selectedDepartment,
    selectedYear,
    selectedStatus,
  ]);

  async function handleDownload(docId, filename) {
    if (downloadingId) return;
    setDownloadingId(docId);
    try {
      const blob = await WorkspaceDocuments.download(
        GLOBAL_WORKSPACE_SLUG,
        docId
      );
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = (filename || "document").replace(/\.json$/i, "");
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingId(null);
    }
  }

  const pageTitle =
    activeType === "all"
      ? t("knowledge.title")
      : t(`knowledge.tabs.${activeType}`) || t("knowledge.title");

  async function handleView(doc) {
    const blob = await WorkspaceDocuments.download(
      GLOBAL_WORKSPACE_SLUG,
      doc.docId
    );
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank");
  }

  function handleFocusNavigate(docId) {
    window.location.href = paths.documents("circular") + `?focus=${docId}`;
  }

  return (
    <div className="w-screen h-screen overflow-hidden bg-zinc-950 light:bg-slate-50 flex">
      {!isMobile ? <Sidebar /> : <SidebarMobileHeader />}
      <div
        className="flex-1 min-w-0 relative md:ml-[2px] md:mr-[16px] md:my-[16px] md:rounded-[16px] overflow-hidden flex flex-col border-none light:border light:border-theme-modal-border"
        style={{ height: isMobile ? "100%" : "calc(100% - 32px)" }}
      >
        <div
          className="flex-1 overflow-y-auto"
          style={{ background: "#FFFBF2" }}
        >
          <div className="max-w-[1100px] mx-auto px-6 md:px-10 py-8 md:py-12 w-full">
            <KnowledgeHeader
              title={pageTitle}
              subtitle={t("knowledge.subtitle")}
            />

            <KnowledgeTabs activeType={activeType} />

            <KnowledgeSearch
              value={query}
              onChange={setQuery}
              placeholder={t("knowledge.searchPlaceholder")}
            />

            <KnowledgeFilters
              departments={selectedDepartment ? departments : departments}
              selectedDepartment={selectedDepartment}
              onDepartmentChange={setSelectedDepartment}
              years={selectedYear ? years : years}
              selectedYear={selectedYear}
              onYearChange={setSelectedYear}
              statuses={statuses}
              selectedStatus={selectedStatus}
              onStatusChange={setSelectedStatus}
            />

            {notFoundFocus && (
              <p
                className="text-xs mb-4 py-2 px-3 rounded-lg"
                style={{
                  color: "#d97706",
                  backgroundColor: "rgba(217,119,6,0.08)",
                }}
              >
                {t("knowledge.linkedCircularNotFound")}
              </p>
            )}

            {loading ? (
              <DocumentSkeletonRows />
            ) : filtered.length === 0 ? (
              <DocumentEmptyState
                title={
                  query || selectedDepartment || selectedYear || selectedStatus
                    ? t("knowledge.noResultsTitle")
                    : t("knowledge.emptyTitle")
                }
                body={
                  query || selectedDepartment || selectedYear || selectedStatus
                    ? t("knowledge.noResultsBody")
                    : t("knowledge.emptyBody")
                }
              />
            ) : (
              <ul className="flex flex-col gap-3">
                {filtered.map((doc) => (
                  <DocumentRow
                    key={doc.docId}
                    doc={doc}
                    onDownload={handleDownload}
                    downloadingId={downloadingId}
                    onView={handleView}
                    focusedDocId={focusedDocId}
                    chainData={chainMap[doc.docId] || null}
                    getDocById={allDocsById}
                    onFocusNavigate={handleFocusNavigate}
                  />
                ))}
              </ul>
            )}

            {!loading && filtered.length > 0 && (
              <p
                className="mt-6 text-xs text-center"
                style={{ color: "#9aa3b2" }}
              >
                {filtered.length} document{filtered.length !== 1 ? "s" : ""}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
