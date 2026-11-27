import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { StoreBadge, type StoreBadgeProps } from "./store-badge";

function setup(props: StoreBadgeProps = {}) {
  render(<StoreBadge {...props}>Nuevo</StoreBadge>);

  return { badge: screen.getByText("Nuevo") };
}

describe("StoreBadge", () => {
  test("is a white label in the display face, the foreground on it", () => {
    const { badge } = setup();

    expect(badge.tagName).toBe("SPAN");
    expect(badge).toHaveAttribute("data-slot", "store-badge");
    expect(badge).toHaveAttribute("data-tone", "plain");
    expect(badge).toHaveClass(
      "font-display",
      "uppercase",
      "bg-store-background",
      "text-store-foreground"
    );
  });

  test("in the accent, is a promotion's mark: the ink on the accent, never red", () => {
    const { badge } = setup({ tone: "accent" });

    expect(badge).toHaveAttribute("data-tone", "accent");
    expect(badge).toHaveClass(
      "font-display",
      "bg-store-accent",
      "text-store-foreground"
    );
    expect(badge).not.toHaveClass("bg-store-background");
  });

  test("keeps a caller's class", () => {
    const { badge } = setup({ className: "absolute top-2.5" });

    expect(badge).toHaveClass("absolute", "top-2.5", "font-display");
  });
});
