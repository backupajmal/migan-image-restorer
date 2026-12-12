import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { SessionSummary } from "../types/document";
import {
  resolveReturnFocusTarget,
  trapFocusOnTab,
  type FocusContainerLike,
  type TabKeyEventLike
} from "../utils/focusTrap";
import { isSafeRasterMimeType } from "../utils/projectArchive";
import { formatRelativeTime, formatStorageMb } from "../utils/sessionStorage";

export type ProjectSortMode = "recent" | "name" | "largest";

export function filterAndSortProjects(
  projects: SessionSummary[],
  query: string,
  sortMode: ProjectSortMode
): SessionSummary[] {
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = normalizedQuery
    ? projects.filter(project => project.fileName.toLowerCase().includes(normalizedQuery))
    : [...projects];

  filtered.sort((a, b) => {
    if (sortMode === "name") {
      const cmp = a.fileName.localeCompare(b.fileName, undefined, {
        sensitivity: "base",
        numeric: true
      });
      return cmp !== 0 ? cmp : b.savedAt - a.savedAt;
    }
    if (sortMode === "largest") {
      const diff = b.estimatedBytes - a.estimatedBytes;
      return diff !== 0 ? diff : b.savedAt - a.savedAt;
    }
    return b.savedAt - a.savedAt;
  });

  return filtered;
}

export interface ProjectsDrawerKeyEventLike extends TabKeyEventLike {
  stopPropagation: () => void;
}

export function handleProjectsDrawerKeyDown(
  e: ProjectsDrawerKeyEventLike,
  options: {
    renamingProjectId?: string | null;
    onCancelRename?: () => void;
    confirmingDeleteId: string | null;
    onCancelDelete: (projectId: string) => void;
    onClose: () => void;
    container: FocusContainerLike | null;
  }
): void {
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    if (options.renamingProjectId && options.onCancelRename) {
      options.onCancelRename();
      return;
    }
    if (options.confirmingDeleteId) {
      options.onCancelDelete(options.confirmingDeleteId);
      return;
    }
    options.onClose();
    return;
  }
  if (e.key === "Tab") {
    trapFocusOnTab(e, options.container);
  }
}

function ProjectThumbnail({
  blob,
  fileName,
  size = "drawer"
}: {
  blob?: Blob;
  fileName: string;
  size?: "drawer" | "strip";
}) {
  const [url, setUrl] = useState("");

  useEffect(() => {
    if (!blob || !isSafeRasterMimeType(blob.type)) {
      setUrl("");
      return;
    }
    const nextUrl = URL.createObjectURL(blob);
    setUrl(nextUrl);
    return () => URL.revokeObjectURL(nextUrl);
  }, [blob]);

  const cls = size === "strip" ? "recent-strip-thumb" : "project-card-thumb";

  if (url) {
    return <img src={url} alt={`Thumbnail for ${fileName}`} className={cls} />;
  }
  return (
    <div className={`${cls} project-thumb-fallback`} aria-hidden="true">
      ✦
    </div>
  );
}

interface ProjectsDrawerProps {
  open: boolean;
  projects: SessionSummary[];
  activeProjectId: string | null;
  totalBytes: number;
  budgetBytes: number;
  busyProjectId: string | null;
  importing: boolean;
  disabled: boolean;
  onClose: () => void;
  onOpenProject: (id: string) => void;
  onRenameProject: (id: string, newName: string) => Promise<boolean> | void;
  onDuplicateProject: (id: string) => void;
  onExportProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onImportClick: () => void;
  deletedProjectName?: string | null;
  onUndoDeleteProject?: () => void;
  onDismissDeleteUndo?: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
}

export function ProjectsDrawer({
  open,
  projects,
  activeProjectId,
  totalBytes,
  budgetBytes,
  busyProjectId,
  importing,
  disabled,
  onClose,
  onOpenProject,
  onRenameProject,
  onDuplicateProject,
  onExportProject,
  onDeleteProject,
  onImportClick,
  deletedProjectName,
  onUndoDeleteProject,
  onDismissDeleteUndo,
  returnFocusRef
}: ProjectsDrawerProps) {
  const [now, setNow] = useState<number>(() => Date.now());
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortMode, setSortMode] = useState<ProjectSortMode>("recent");
  const [renamingProjectId, setRenamingProjectId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [savingRename, setSavingRename] = useState(false);
  const drawerRef = useRef<HTMLElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const confirmCancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const deleteBtnRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map());
  const restoreDeleteFocusIdRef = useRef<string | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  const visibleProjects = useMemo(
    () => filterAndSortProjects(projects, searchQuery, sortMode),
    [projects, searchQuery, sortMode]
  );

  const cancelDeleteConfirmation = useCallback((projectId: string) => {
    restoreDeleteFocusIdRef.current = projectId;
    setConfirmingDeleteId(null);
  }, []);

  const cancelRename = useCallback(() => {
    setRenamingProjectId(null);
    setRenameDraft("");
  }, []);

  useEffect(() => {
    if (!open) {
      restoreDeleteFocusIdRef.current = null;
      setConfirmingDeleteId(null);
      setRenamingProjectId(null);
      setRenameDraft("");
      setSavingRename(false);
      setSearchQuery("");
      setSortMode("recent");
      return;
    }
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [open]);

  useEffect(() => {
    if (open) {
      if (!wasOpenRef.current) {
        const active = document.activeElement;
        previousFocusRef.current = active instanceof HTMLElement ? active : null;
        wasOpenRef.current = true;
        const target = closeBtnRef.current ?? drawerRef.current;
        target?.focus();
      }
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      const returnTarget = resolveReturnFocusTarget(
        previousFocusRef.current,
        returnFocusRef?.current
      );
      previousFocusRef.current = null;
      returnTarget?.focus();
    }
  }, [open, returnFocusRef]);

  useEffect(() => {
    if (!open) return;
    closeBtnRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (confirmingDeleteId) {
      restoreDeleteFocusIdRef.current = null;
      confirmCancelBtnRef.current?.focus();
      return;
    }
    const restoreId = restoreDeleteFocusIdRef.current;
    if (restoreId) {
      restoreDeleteFocusIdRef.current = null;
      deleteBtnRefs.current.get(restoreId)?.focus();
    }
  }, [open, confirmingDeleteId]);

  useEffect(() => {
    if (disabled) {
      restoreDeleteFocusIdRef.current = null;
      setConfirmingDeleteId(null);
      setRenamingProjectId(null);
      setRenameDraft("");
      return;
    }
    if (confirmingDeleteId && !projects.some(project => project.id === confirmingDeleteId)) {
      restoreDeleteFocusIdRef.current = null;
      setConfirmingDeleteId(null);
    }
    if (renamingProjectId && !projects.some(project => project.id === renamingProjectId)) {
      setRenamingProjectId(null);
      setRenameDraft("");
    }
  }, [disabled, projects, confirmingDeleteId, renamingProjectId]);

  useEffect(() => {
    if (!renamingProjectId) return;
    const input = renameInputRef.current;
    if (input) {
      input.focus();
      input.select();
    }
  }, [renamingProjectId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      handleProjectsDrawerKeyDown(e, {
        renamingProjectId,
        onCancelRename: cancelRename,
        confirmingDeleteId,
        onCancelDelete: cancelDeleteConfirmation,
        onClose,
        container: drawerRef.current
      });
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, renamingProjectId, cancelRename, confirmingDeleteId, cancelDeleteConfirmation, onClose]);

  if (!open) return null;

  const startRename = (project: SessionSummary) => {
    setConfirmingDeleteId(null);
    setRenamingProjectId(project.id);
    setRenameDraft(project.fileName);
  };

  const commitRename = async (project: SessionSummary) => {
    const trimmed = renameDraft.trim();
    if (!trimmed || savingRename) return;
    if (trimmed === project.fileName) {
      cancelRename();
      return;
    }
    setSavingRename(true);
    try {
      const ok = await onRenameProject(project.id, trimmed);
      if (ok !== false) {
        setRenamingProjectId(null);
        setRenameDraft("");
      }
    } finally {
      setSavingRename(false);
    }
  };

  const safeBudget = Math.max(1, budgetBytes);
  const usedPct = Math.min(100, (totalBytes / safeBudget) * 100);
  const nearLimit = usedPct >= 85;
  const budgetMb = Math.round(safeBudget / (1024 * 1024));

  return (
    <div
      className="projects-drawer-backdrop"
      onClick={e => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <aside
        ref={drawerRef}
        id="projects-drawer"
        className="projects-drawer"
        aria-labelledby="projects-drawer-title"
        aria-modal="true"
        role="dialog"
        tabIndex={-1}
      >
        <div className="projects-drawer-head">
          <h2 id="projects-drawer-title">Recent Projects</h2>
          <div className="projects-drawer-head-actions">
            <button
              type="button"
              className="projects-import-btn"
              onClick={onImportClick}
              disabled={disabled || importing}
            >
              {importing ? "Importing…" : "Import .kroma"}
            </button>
            <button
              ref={closeBtnRef}
              type="button"
              className="projects-close-btn"
              onClick={onClose}
              aria-label="Close Recent Projects"
            >
              ×
            </button>
          </div>
        </div>

        <div className="projects-storage-bar">
          <div className="projects-storage-label">
            Local storage · {formatStorageMb(totalBytes)} of {budgetMb} MB used
          </div>
          <div
            className="projects-storage-track"
            role="progressbar"
            aria-label="Local project storage usage"
            aria-valuenow={Math.round(usedPct)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={`projects-storage-fill${nearLimit ? " warning" : ""}`}
              style={{ width: `${usedPct.toFixed(1)}%` }}
            />
          </div>
        </div>

        <div className="projects-toolbar">
          <div className="projects-search-wrap">
            <svg
              className="projects-search-icon"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              ref={searchInputRef}
              type="text"
              className="projects-search-input"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search projects…"
              aria-label="Search projects"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                className="projects-search-clear"
                onClick={() => {
                  setSearchQuery("");
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear search"
                title="Clear search"
              >
                ×
              </button>
            )}
          </div>
          <div className="projects-sort-wrap">
            <select
              className="projects-sort-select"
              value={sortMode}
              onChange={e => setSortMode(e.target.value as ProjectSortMode)}
              aria-label="Sort projects"
            >
              <option value="recent">Sort: Recent</option>
              <option value="name">Sort: Name</option>
              <option value="largest">Sort: Largest</option>
            </select>
            <svg
              className="projects-sort-chevron"
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M19 9l-7 7-7-7" />
            </svg>
          </div>
        </div>

        {deletedProjectName && (
          <div
            className="projects-undo-banner"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            <div className="undo-toast-msg">
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
              <span className="undo-toast-name">
                Deleted <strong>{deletedProjectName}</strong>
              </span>
            </div>
            <div className="undo-toast-actions">
              <button
                type="button"
                className="undo-toast-btn"
                onClick={() => {
                  onUndoDeleteProject?.();
                  closeBtnRef.current?.focus();
                }}
              >
                Undo
              </button>
              <button
                type="button"
                className="undo-toast-dismiss-btn"
                onClick={() => {
                  onDismissDeleteUndo?.();
                  closeBtnRef.current?.focus();
                }}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <div className="projects-drawer-list">
          {projects.length === 0 ? (
            <div className="projects-empty">
              <strong>No saved projects yet</strong>
              <p>
                Open an image to start an auto-saved project, or import a portable{" "}
                <code>.kroma</code> archive from another device.
              </p>
            </div>
          ) : visibleProjects.length === 0 ? (
            <div className="projects-empty">
              <strong>No matching projects</strong>
              <p>
                No saved projects match &ldquo;{searchQuery.trim()}&rdquo;.
              </p>
              <button
                type="button"
                className="projects-empty-clear-btn"
                onClick={() => {
                  setSearchQuery("");
                  searchInputRef.current?.focus();
                }}
              >
                Clear search
              </button>
            </div>
          ) : (
            visibleProjects.map(project => {
              const isActive = project.id === activeProjectId;
              const isBusy = busyProjectId === project.id;
              const isConfirming = confirmingDeleteId === project.id;
              const isRenaming = renamingProjectId === project.id;
              const strokeLabel =
                project.maskActionCount === 1
                  ? "1 mask stroke"
                  : `${project.maskActionCount} mask strokes`;
              const savedLabel = formatRelativeTime(project.savedAt, now);

              return (
                <article
                  key={project.id}
                  className={`project-card${isActive ? " active" : ""}`}
                >
                  <div className="project-card-top">
                    <ProjectThumbnail
                      blob={project.thumbnailBlob}
                      fileName={project.fileName}
                      size="drawer"
                    />
                    <div className="project-card-meta">
                      {isRenaming ? (
                        <div className="project-rename-row">
                          <input
                            ref={renameInputRef}
                            type="text"
                            className="project-rename-input"
                            aria-label={`Project name for ${project.fileName}`}
                            value={renameDraft}
                            onChange={e => setRenameDraft(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void commitRename(project);
                              } else if (e.key === "Escape") {
                                e.preventDefault();
                                e.stopPropagation();
                                cancelRename();
                              }
                            }}
                            disabled={disabled || isBusy || savingRename}
                          />
                          <button
                            type="button"
                            className="primary project-rename-save-btn"
                            onClick={() => void commitRename(project)}
                            disabled={disabled || isBusy || savingRename || renameDraft.trim().length === 0}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            className="project-rename-cancel-btn"
                            onClick={cancelRename}
                            disabled={savingRename}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="project-card-title-row">
                          <div className="project-card-title-main">
                            <h3 className="project-card-name" title={project.fileName}>
                              {project.fileName}
                            </h3>
                            {isActive && <span className="project-active-badge">Active</span>}
                          </div>
                          <button
                            type="button"
                            className="project-rename-btn"
                            onClick={() => startRename(project)}
                            disabled={disabled || isBusy}
                            aria-label={`Rename ${project.fileName}`}
                            title={`Rename ${project.fileName}`}
                          >
                            <svg
                              width="13"
                              height="13"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <path d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                            </svg>
                          </button>
                        </div>
                      )}
                      <p className="project-card-details">
                        {project.width.toLocaleString()} × {project.height.toLocaleString()} ·{" "}
                        <span className="project-card-size">
                          {formatStorageMb(project.estimatedBytes)}
                        </span>{" "}
                        · {strokeLabel} · Saved {savedLabel}
                      </p>
                    </div>
                  </div>
                  {isConfirming ? (
                    <div className="project-card-confirm">
                      {isActive && (
                        <p className="project-confirm-warning">
                          Active project: autosave will pause until your next edit.
                        </p>
                      )}
                      <div className="project-confirm-actions">
                        <button
                          type="button"
                          className="project-confirm-delete-btn"
                          onClick={() => {
                            restoreDeleteFocusIdRef.current = null;
                            setConfirmingDeleteId(null);
                            onDeleteProject(project.id);
                          }}
                          disabled={disabled || isBusy}
                        >
                          Confirm delete
                        </button>
                        <button
                          ref={confirmCancelBtnRef}
                          type="button"
                          className="project-confirm-cancel-btn"
                          onClick={() => cancelDeleteConfirmation(project.id)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="project-card-actions">
                      <button
                        type="button"
                        className="primary project-open-btn"
                        onClick={() => onOpenProject(project.id)}
                        disabled={disabled || isBusy || isActive}
                        aria-label={`${isBusy ? "Opening…" : isActive ? "Current" : "Open"} ${project.fileName}`}
                      >
                        {isBusy ? "Opening…" : isActive ? "Current" : "Open"}
                      </button>
                      <button
                        type="button"
                        className="project-duplicate-btn"
                        onClick={() => onDuplicateProject(project.id)}
                        disabled={disabled || isBusy}
                        aria-label={`Duplicate ${project.fileName}`}
                      >
                        Duplicate
                      </button>
                      <button
                        type="button"
                        className="project-export-btn"
                        onClick={() => onExportProject(project.id)}
                        disabled={disabled || isBusy}
                        aria-label={`Export .kroma for ${project.fileName}`}
                      >
                        Export .kroma
                      </button>
                      <button
                        ref={el => {
                          if (el) {
                            deleteBtnRefs.current.set(project.id, el);
                          } else {
                            deleteBtnRefs.current.delete(project.id);
                          }
                        }}
                        type="button"
                        className="project-delete-btn"
                        onClick={() => {
                          if (isRenaming) cancelRename();
                          setConfirmingDeleteId(project.id);
                        }}
                        disabled={disabled || isBusy}
                        aria-label={`Delete ${project.fileName}`}
                        title={`Delete ${project.fileName}`}
                      >
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}

interface RecentProjectsStripProps {
  projects: SessionSummary[];
  busyProjectId: string | null;
  disabled: boolean;
  onOpenProject: (id: string) => void;
  onOpenDrawer: () => void;
  onImportClick: () => void;
}

export function RecentProjectsStrip({
  projects,
  busyProjectId,
  disabled,
  onOpenProject,
  onOpenDrawer,
  onImportClick
}: RecentProjectsStripProps) {
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  if (projects.length === 0) return null;

  const visible = projects.slice(0, 3);

  return (
    <section
      className="recent-strip"
      aria-label="Recent Saved Projects"
      role="region"
    >
      <div className="recent-strip-head">
        <span className="recent-strip-label">Recent projects</span>
        <div className="recent-strip-head-actions">
          <button
            type="button"
            className="subtle small-btn"
            onClick={onImportClick}
            disabled={disabled}
          >
            Import .kroma
          </button>
          <button
            type="button"
            className="subtle small-btn"
            onClick={onOpenDrawer}
          >
            View all ({projects.length})
          </button>
        </div>
      </div>
      <div className="recent-strip-items">
        {visible.map(project => {
          const isBusy = busyProjectId === project.id;
          return (
            <button
              key={project.id}
              type="button"
              className="recent-strip-card"
              onClick={() => onOpenProject(project.id)}
              disabled={disabled || isBusy}
            >
              <ProjectThumbnail
                blob={project.thumbnailBlob}
                fileName={project.fileName}
                size="strip"
              />
              <span className="recent-strip-meta">
                <strong title={project.fileName}>{project.fileName}</strong>
                <span>
                  {project.width.toLocaleString()} × {project.height.toLocaleString()} ·{" "}
                  {formatRelativeTime(project.savedAt, now)}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
