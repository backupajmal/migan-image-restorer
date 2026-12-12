import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { SessionSummary } from "../types/document";
import {
  filterAndSortProjects,
  handleProjectsDrawerKeyDown,
  ProjectsDrawer,
  type ProjectsDrawerKeyEventLike
} from "./ProjectsDrawer";

const SAMPLE_PROJECTS: SessionSummary[] = [
  {
    id: "p1",
    fileName: "vintage-portrait.png",
    width: 3200,
    height: 2400,
    maskActionCount: 6,
    editCount: 2,
    savedAt: 1_700_000_300_000,
    workspace: "restore",
    estimatedBytes: Math.round(14.2 * 1024 * 1024)
  },
  {
    id: "p2",
    fileName: "hero-banner-v1.png",
    width: 2560,
    height: 1440,
    maskActionCount: 3,
    editCount: 1,
    savedAt: 1_700_000_200_000,
    workspace: "edit",
    estimatedBytes: Math.round(12.6 * 1024 * 1024)
  },
  {
    id: "p3",
    fileName: "pasted-image.png",
    width: 1920,
    height: 1080,
    maskActionCount: 1,
    editCount: 0,
    savedAt: 1_700_000_100_000,
    workspace: "restore",
    estimatedBytes: Math.round(8.0 * 1024 * 1024)
  }
];

const SAMPLE_PROJECT: SessionSummary = {
  id: "proj-1",
  fileName: "portrait.png",
  width: 1024,
  height: 768,
  savedAt: Date.now() - 60_000,
  maskActionCount: 2,
  editCount: 3,
  workspace: "restore",
  estimatedBytes: 120_000
};

function makeKeyEvent(key: string): ProjectsDrawerKeyEventLike & {
  preventDefault: ReturnType<typeof vi.fn<() => void>>;
  stopPropagation: ReturnType<typeof vi.fn<() => void>>;
} {
  return {
    key,
    shiftKey: false,
    preventDefault: vi.fn<() => void>(),
    stopPropagation: vi.fn<() => void>()
  };
}

describe("ProjectsDrawer filtering, sorting, and markup", () => {
  it("filters case-insensitively by fileName and sorts by recent, name, and largest", () => {
    expect(filterAndSortProjects(SAMPLE_PROJECTS, "PORTRAIT", "recent").map(p => p.id)).toEqual(["p1"]);
    expect(filterAndSortProjects(SAMPLE_PROJECTS, "nonexistent", "recent")).toEqual([]);

    expect(filterAndSortProjects(SAMPLE_PROJECTS, "", "recent").map(p => p.id)).toEqual([
      "p1",
      "p2",
      "p3"
    ]);
    expect(filterAndSortProjects(SAMPLE_PROJECTS, "", "name").map(p => p.id)).toEqual([
      "p2",
      "p3",
      "p1"
    ]);
    expect(filterAndSortProjects(SAMPLE_PROJECTS, "", "largest").map(p => p.id)).toEqual([
      "p1",
      "p2",
      "p3"
    ]);
  });

  it("renders search input, sort select, size badges, rename buttons, and duplicate buttons", () => {
    const html = renderToStaticMarkup(
      <ProjectsDrawer
        open={true}
        projects={SAMPLE_PROJECTS}
        activeProjectId="p1"
        totalBytes={Math.round(34.8 * 1024 * 1024)}
        budgetBytes={50 * 1024 * 1024}
        busyProjectId={null}
        importing={false}
        disabled={false}
        onClose={() => {}}
        onOpenProject={() => {}}
        onRenameProject={() => Promise.resolve(true)}
        onDuplicateProject={() => {}}
        onExportProject={() => {}}
        onDeleteProject={() => {}}
        onImportClick={() => {}}
      />
    );

    expect(html).toContain('placeholder="Search projects…"');
    expect(html).toContain('aria-label="Search projects"');
    expect(html).toContain('aria-label="Sort projects"');
    expect(html).toContain("Sort: Recent");
    expect(html).toContain("Sort: Name");
    expect(html).toContain("Sort: Largest");
    expect(html).toContain("14.2 MB");
    expect(html).toContain("12.6 MB");
    expect(html).toContain("8.0 MB");
    expect(html).toContain('aria-label="Rename vintage-portrait.png"');
    expect(html).toContain('aria-label="Duplicate vintage-portrait.png"');
    expect(html).toContain("Duplicate");
  });
});

describe("ProjectsDrawer", () => {
  it("renders the persistent in-drawer Undo banner inside the modal dialog with Undo and Dismiss controls", () => {
    const html = renderToStaticMarkup(
      <ProjectsDrawer
        open={true}
        projects={[SAMPLE_PROJECT]}
        activeProjectId={null}
        totalBytes={120_000}
        budgetBytes={100 * 1024 * 1024}
        busyProjectId={null}
        importing={false}
        disabled={false}
        deletedProjectName="archived-photo.jpg"
        onUndoDeleteProject={() => {}}
        onDismissDeleteUndo={() => {}}
        onClose={() => {}}
        onOpenProject={() => {}}
        onRenameProject={() => Promise.resolve(true)}
        onDuplicateProject={() => {}}
        onExportProject={() => {}}
        onDeleteProject={() => {}}
        onImportClick={() => {}}
      />
    );

    const dialogStart = html.indexOf('id="projects-drawer"');
    const bannerStart = html.indexOf('class="projects-undo-banner"');
    const dialogEnd = html.lastIndexOf("</aside>");

    expect(dialogStart).toBeGreaterThan(-1);
    expect(bannerStart).toBeGreaterThan(dialogStart);
    expect(bannerStart).toBeLessThan(dialogEnd);

    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("Deleted <strong>archived-photo.jpg</strong>");
    expect(html).toContain('class="undo-toast-btn">Undo</button>');
    expect(html).toContain('class="undo-toast-dismiss-btn">Dismiss</button>');
    expect(html).not.toContain("undo-toast-progress");
  });

  it("omits the in-drawer Undo banner when no deleted project is pending undo", () => {
    const html = renderToStaticMarkup(
      <ProjectsDrawer
        open={true}
        projects={[SAMPLE_PROJECT]}
        activeProjectId={null}
        totalBytes={120_000}
        budgetBytes={100 * 1024 * 1024}
        busyProjectId={null}
        importing={false}
        disabled={false}
        deletedProjectName={null}
        onUndoDeleteProject={() => {}}
        onDismissDeleteUndo={() => {}}
        onClose={() => {}}
        onOpenProject={() => {}}
        onRenameProject={() => Promise.resolve(true)}
        onDuplicateProject={() => {}}
        onExportProject={() => {}}
        onDeleteProject={() => {}}
        onImportClick={() => {}}
      />
    );

    expect(html).not.toContain("projects-undo-banner");
  });

  it("cancels an active inline rename on Escape before closing the drawer", () => {
    const onCancelRename = vi.fn<() => void>();
    const onCancelDelete = vi.fn<(projectId: string) => void>();
    const onClose = vi.fn<() => void>();
    const event = makeKeyEvent("Escape");

    handleProjectsDrawerKeyDown(event, {
      renamingProjectId: "proj-1",
      onCancelRename,
      confirmingDeleteId: null,
      onCancelDelete,
      onClose,
      container: null
    });

    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(event.stopPropagation).toHaveBeenCalledTimes(1);
    expect(onCancelRename).toHaveBeenCalledTimes(1);
    expect(onCancelDelete).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("cancels an active delete confirmation on Escape before closing the drawer", () => {
    const onCancelDelete = vi.fn<(projectId: string) => void>();
    const onClose = vi.fn<() => void>();
    const event = makeKeyEvent("Escape");

    handleProjectsDrawerKeyDown(event, {
      confirmingDeleteId: "proj-1",
      onCancelDelete,
      onClose,
      container: null
    });

    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(event.stopPropagation).toHaveBeenCalledTimes(1);
    expect(onCancelDelete).toHaveBeenCalledWith("proj-1");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes the drawer on Escape when no delete confirmation is active", () => {
    const onCancelDelete = vi.fn<(projectId: string) => void>();
    const onClose = vi.fn<() => void>();
    const event = makeKeyEvent("Escape");

    handleProjectsDrawerKeyDown(event, {
      confirmingDeleteId: null,
      onCancelDelete,
      onClose,
      container: null
    });

    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(event.stopPropagation).toHaveBeenCalledTimes(1);
    expect(onCancelDelete).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not schedule an auto-cancel timeout for delete confirmation", () => {
    const source = readFileSync(
      resolve(process.cwd(), "src/components/ProjectsDrawer.tsx"),
      "utf8"
    );
    expect(source).not.toMatch(/setTimeout\s*\([^)]*setConfirmingDeleteId/);
  });
});
