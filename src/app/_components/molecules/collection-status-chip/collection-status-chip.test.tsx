import { screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { renderWithI18n } from "@/test/i18n";

import { CollectionStatusChip } from "./collection-status-chip";

describe("CollectionStatusChip", () => {
  test.each([
    ["en", true, "Published", "published", "bg-emerald-100"],
    ["en", false, "Draft", "draft", "bg-muted"],
    ["es", true, "Publicada", "published", "bg-emerald-100"],
    ["es", false, "Borrador", "draft", "bg-muted"],
  ] as const)(
    "in %s, a list published %s says %s",
    (locale, isPublished, word, status, color) => {
      renderWithI18n(<CollectionStatusChip isPublished={isPublished} />, {
        locale,
      });

      const chip = screen.getByTestId("collection-status");
      expect(chip).toHaveTextContent(word);
      expect(chip).toHaveAttribute("data-status", status);
      expect(chip).toHaveClass(color);
    }
  );
});
