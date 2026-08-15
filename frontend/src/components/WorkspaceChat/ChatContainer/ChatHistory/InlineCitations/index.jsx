import { useEffect, useRef } from "react";
import { useSourcesSidebar } from "../../ChatSidebar";

const CITATION_EVENT = "anythingllm:focus-citation";
const CITATION_RE = /\[(\d+)\]/g;

export default function InlineCitations({ sources = [], children }) {
  const containerRef = useRef(null);
  const sourcesRef = useRef(sources);
  const { openSidebar } = useSourcesSidebar();

  useEffect(() => {
    sourcesRef.current = sources;
  }, [sources]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !sources.length) return;

    // Walk all text nodes inside the container, skipping <code>/<pre> subtrees.
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (parent && (parent.tagName === "CODE" || parent.tagName === "PRE"))
          return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    const textNodes = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode);

    for (const textNode of textNodes) {
      const text = textNode.textContent;
      let match;
      let lastIndex = 0;
      const fragments = [];

      CITATION_RE.lastIndex = 0;

      while ((match = CITATION_RE.exec(text)) !== null) {
        const n = parseInt(match[1], 10);
        if (n < 1 || n > sources.length) continue;

        const source = sourcesRef.current[n - 1];
        if (!source) continue;

        const tooltip = source.pageNumber
          ? `${source.title} — Page ${source.pageNumber}`
          : source.title;

        // Text before the marker
        if (match.index > lastIndex) {
          fragments.push(
            document.createTextNode(text.slice(lastIndex, match.index))
          );
        }

        const span = document.createElement("span");
        span.className = "inline-citation";
        span.setAttribute("data-citation-index", String(n));
        span.setAttribute("title", tooltip);
        span.setAttribute("role", "button");
        span.setAttribute("tabindex", "0");
        span.setAttribute("aria-label", `View source ${n}: ${tooltip}`);
        span.textContent = match[0];

        span.addEventListener("click", (e) => {
          e.stopPropagation();
          handleCitationClick(n, sourcesRef.current, openSidebar);
        });
        span.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleCitationClick(n, sourcesRef.current, openSidebar);
          }
        });

        fragments.push(span);
        lastIndex = match.index + match[0].length;
      }

      if (fragments.length === 0) continue;

      // Add any remaining text after the last match
      if (lastIndex < text.length) {
        fragments.push(document.createTextNode(text.slice(lastIndex)));
      }

      // Replace the original text node with the fragments
      const parent = textNode.parentNode;
      if (!parent) continue;
      for (const frag of fragments) {
        parent.insertBefore(frag, textNode);
      }
      parent.removeChild(textNode);
    }
  }, [sources, openSidebar]);

  return <span ref={containerRef}>{children}</span>;
}

function handleCitationClick(n, sources, openSidebar) {
  const source = sources[n - 1];
  if (!source) return;

  // Open SourcesSidebar with the full sources array (no-op if already open)
  openSidebar(sources);

  // Dispatch citation focus event for SourcesSidebar to consume
  window.dispatchEvent(
    new CustomEvent(CITATION_EVENT, {
      detail: {
        sourceId: source.id,
        workspaceDocId: source.workspaceDocId,
        pageNumber: source.pageNumber,
        citationIndex: n,
      },
    })
  );
}
