import { screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { renderWithI18n } from "@/test/i18n";

import { PromotionStateChip } from "./promotion-state-chip";

describe("PromotionStateChip", () => {
  test.each([
    ["en", "running", "Active", "bg-emerald-100"],
    ["en", "scheduled", "Scheduled", "bg-sky-100"],
    ["en", "paused", "Paused", "bg-muted"],
    ["en", "ended", "Ended", "bg-muted"],
    ["es", "running", "Activa", "bg-emerald-100"],
    ["es", "paused", "Pausada", "bg-muted"],
  ] as const)("in %s, %s says %s", (locale, state, word, color) => {
    renderWithI18n(<PromotionStateChip state={state} />, { locale });

    const chip = screen.getByTestId("promotion-state");
    expect(chip).toHaveTextContent(word);
    expect(chip).toHaveAttribute("data-state", state);
    expect(chip).toHaveClass(color);
  });
});
