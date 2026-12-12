import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SessionSummary } from "../types/document";
import { filterAndSortProjects, ProjectsDrawer } from "./ProjectsDrawer";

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
