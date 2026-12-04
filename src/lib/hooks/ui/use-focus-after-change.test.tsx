import { act, render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { useFocusAfterChange } from "./use-focus-after-change";

/** What the harness lets a test drive: the hook's `expect`, and the order. */
interface Drive {
  expect: (key: string, order: readonly number[]) => void;
}

/**
 * Two rows drawn in `order`, each with a button that passes the hook's
 * `target` as its ref; a third element, "Other", holds focus to start.
 */
function Rows({
  drive,
  order,
}: {
  drive: (api: Drive) => void;
  order: readonly number[];
}) {
  const focus = useFocusAfterChange();
  drive(focus);

  return (
    <div>
      <button type="button">Other</button>
      {order.map((id) => (
        <button
          key={id}
          ref={focus.target(`row:${String(id)}`, order)}
          type="button"
        >
          {`Row ${String(id)}`}
        </button>
      ))}
    </div>
  );
}

function setup() {
  const api: { current: Drive | null } = { current: null };
  const drive = (focus: Drive) => {
    api.current = focus;
  };
  const view = render(<Rows drive={drive} order={[1, 2]} />);
  screen.getByRole("button", { name: "Other" }).focus();

  return {
    expectFocus: (key: string, order: readonly number[]) => {
      api.current?.expect(key, order);
    },
    redraw: (order: readonly number[]) => {
      view.rerender(<Rows drive={drive} order={order} />);
    },
    row: (id: number) =>
      screen.getByRole("button", { name: `Row ${String(id)}` }),
  };
}

describe("useFocusAfterChange", () => {
  test("focuses the element named once the rows are drawn in the order it waits for", () => {
    const { expectFocus, redraw, row } = setup();

    expectFocus("row:1", [2, 1]);
    act(() => {
      redraw([2, 1]);
    });

    expect(row(1)).toHaveFocus();
  });

  test("a render still in the old order leaves it waiting, then the new order focuses it", () => {
    const { expectFocus, redraw, row } = setup();

    expectFocus("row:1", [2, 1]);
    act(() => {
      redraw([1, 2]);
    });
    expect(screen.getByRole("button", { name: "Other" })).toHaveFocus();

    act(() => {
      redraw([2, 1]);
    });
    expect(row(1)).toHaveFocus();
  });

  test("focuses once: a later render in that order leaves focus where it went", () => {
    const { expectFocus, redraw, row } = setup();

    expectFocus("row:1", [2, 1]);
    act(() => {
      redraw([2, 1]);
    });
    row(2).focus();
    act(() => {
      redraw([2, 1]);
    });

    expect(row(2)).toHaveFocus();
  });

  test("an element of another key is never focused", () => {
    const { expectFocus, redraw } = setup();

    expectFocus("row:9", [2, 1]);
    act(() => {
      redraw([2, 1]);
    });

    expect(screen.getByRole("button", { name: "Other" })).toHaveFocus();
  });
});
