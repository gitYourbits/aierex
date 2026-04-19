import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { TrustBadge } from "@/components/shared/TrustBadge";
import { ConfidenceMeter } from "@/components/shared/ConfidenceMeter";
import { EvidenceCard } from "@/components/shared/EvidenceCard";
import type { Citation } from "@/types";

// ─── TrustBadge ───────────────────────────────────────────────────
describe("TrustBadge", () => {
  it("renders 'Verified' label for verified tier", () => {
    render(<TrustBadge tier="verified" />);
    expect(screen.getByText("Verified")).toBeTruthy();
  });

  it("renders 'Trusted' label for trusted tier", () => {
    render(<TrustBadge tier="trusted" />);
    expect(screen.getByText("Trusted")).toBeTruthy();
  });

  it("renders nothing for provisional tier (default untrusted state)", () => {
    const { container } = render(<TrustBadge tier="provisional" />);
    expect(container.textContent).toBe("");
  });

  it("renders 'Contested' label for contested tier", () => {
    render(<TrustBadge tier="contested" />);
    expect(screen.getByText("Contested")).toBeTruthy();
  });

  it("shows score when showScore=true and score is provided", () => {
    render(<TrustBadge tier="verified" score={94} showScore />);
    expect(screen.getByText(/94/)).toBeTruthy();
  });

  it("does not show score when showScore=false", () => {
    const { container } = render(<TrustBadge tier="verified" score={94} showScore={false} />);
    expect(container.textContent).not.toContain("94");
  });
});

// ─── ConfidenceMeter ──────────────────────────────────────────────
describe("ConfidenceMeter", () => {
  it("renders 'High Confidence' label at 0.87", () => {
    render(<ConfidenceMeter confidence={0.87} />);
    expect(screen.getByText("High Confidence")).toBeTruthy();
  });

  it("renders 'Medium Confidence' label at 0.55", () => {
    render(<ConfidenceMeter confidence={0.55} />);
    expect(screen.getByText("Medium Confidence")).toBeTruthy();
  });

  it("renders 'Low Confidence' label at 0.2", () => {
    render(<ConfidenceMeter confidence={0.2} />);
    expect(screen.getByText("Low Confidence")).toBeTruthy();
  });

  it("displays correct percentage value", () => {
    render(<ConfidenceMeter confidence={0.87} />);
    expect(screen.getByText("87%")).toBeTruthy();
  });

  it("renders progressbar with correct aria-valuenow", () => {
    render(<ConfidenceMeter confidence={0.63} />);
    const bar = screen.getByRole("progressbar");
    expect(bar.getAttribute("aria-valuenow")).toBe("63");
  });

  it("does not show label when showValue=false", () => {
    render(<ConfidenceMeter confidence={0.87} showValue={false} />);
    expect(screen.queryByText("High Confidence")).toBeNull();
  });
});

// ─── EvidenceCard ─────────────────────────────────────────────────
const MOCK_CITATION: Citation = {
  citation_id: "c-test",
  source_title: "NEJM Phase III Trial Results",
  source_type: "document",
  author: "Johnson et al.",
  kb_id: "kb-001",
  relevance_score: 0.97,
  excerpt: "Pembrolizumab demonstrated significantly improved OS.",
  page: 5,
  created_at: "2024-11-01T00:00:00Z",
};

describe("EvidenceCard", () => {
  it("renders the citation title", () => {
    render(<EvidenceCard citation={MOCK_CITATION} />);
    expect(screen.getByText("NEJM Phase III Trial Results")).toBeTruthy();
  });

  it("renders the author name", () => {
    render(<EvidenceCard citation={MOCK_CITATION} />);
    expect(screen.getByText("Johnson et al.")).toBeTruthy();
  });

  it("renders the excerpt in italics block", () => {
    render(<EvidenceCard citation={MOCK_CITATION} />);
    expect(screen.getByText(/Pembrolizumab demonstrated/)).toBeTruthy();
  });

  it("renders the rank badge when provided", () => {
    render(<EvidenceCard citation={MOCK_CITATION} rank={1} />);
    expect(screen.getByText("1")).toBeTruthy();
  });

  it("renders source type label", () => {
    render(<EvidenceCard citation={MOCK_CITATION} />);
    expect(screen.getByText("Document")).toBeTruthy();
  });

  it("renders relevance percentage", () => {
    render(<EvidenceCard citation={MOCK_CITATION} />);
    expect(screen.getByText("Relevance: 97%")).toBeTruthy();
  });

  it("renders page number when present", () => {
    render(<EvidenceCard citation={MOCK_CITATION} />);
    expect(screen.getByText("p. 5")).toBeTruthy();
  });

  it("renders thread type correctly", () => {
    const threadCitation: Citation = { ...MOCK_CITATION, source_type: "thread" };
    render(<EvidenceCard citation={threadCitation} />);
    expect(screen.getByText("Thread")).toBeTruthy();
  });
});
