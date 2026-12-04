import { useRef } from "react";

/**
 * Puts focus where the next press is once a list is drawn again after a
 * change made from one of its rows (FER-095): a browser takes focus off a
 * button the page moves or removes, and reordering rows moves theirs.
 * Before the change, `expect(key, order)` names the element to focus and
 * the rows' order it waits for (their ids); each candidate passes
 * `target(key, order)` as its `ref`, with the order it is drawn in. The
 * first render in that order focuses it, once: a render still in the old
 * order (the request's own state changing first) leaves it waiting.
 */
export function useFocusAfterChange() {
  const pending = useRef<{ key: string; order: string } | null>(null);

  return {
    expect: (key: string, order: readonly number[]) => {
      pending.current = { key, order: order.join(",") };
    },
    target:
      (key: string, order: readonly number[]) => (node: HTMLElement | null) => {
        const wanted = pending.current;

        if (
          node !== null &&
          wanted?.key === key &&
          wanted.order === order.join(",")
        ) {
          pending.current = null;
          node.focus();
        }
      },
  };
}
