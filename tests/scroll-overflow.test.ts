import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { act, render, waitFor } from "@testing-library/react";
import { cleanup, fireEvent } from "./helpers/render";
import { useScrollOverflow } from "../hooks/use-scroll-overflow";

/**
 * The scroll container mounts after the hook (like a Radix dialog rendering its
 * children only while open), which is exactly the case a ref object would miss.
 */
function Harness({ mounted }: { mounted: boolean }) {
  const { ref, hasOverflow } = useScrollOverflow<HTMLDivElement>();

  return createElement(
    "div",
    null,
    mounted ? createElement("div", { ref, "data-testid": "scroller" }) : null,
    hasOverflow ? createElement("span", { "data-testid": "hint" }) : null,
  );
}

const stubScrollMetrics = (
  element: HTMLElement,
  { scrollHeight, clientHeight, scrollTop }: Record<string, number>,
) => {
  Object.defineProperty(element, "scrollHeight", {
    value: scrollHeight,
    configurable: true,
  });
  Object.defineProperty(element, "clientHeight", {
    value: clientHeight,
    configurable: true,
  });
  Object.defineProperty(element, "scrollTop", {
    value: scrollTop,
    writable: true,
    configurable: true,
  });
};

test.afterEach(() => cleanup());

test("hints while content remains below and clears at the bottom", async () => {
  const view = render(createElement(Harness, { mounted: false }));
  view.rerender(createElement(Harness, { mounted: true }));

  const scroller = view.getByTestId("scroller");
  stubScrollMetrics(scroller, {
    scrollHeight: 500,
    clientHeight: 200,
    scrollTop: 0,
  });

  await waitFor(() => assert.ok(view.queryByTestId("hint")));

  await act(async () => {
    stubScrollMetrics(scroller, {
      scrollHeight: 500,
      clientHeight: 200,
      scrollTop: 300,
    });
    fireEvent.scroll(scroller);
  });

  assert.equal(view.queryByTestId("hint"), null);
});

test("hides the hint when the content fits", async () => {
  const view = render(createElement(Harness, { mounted: false }));
  view.rerender(createElement(Harness, { mounted: true }));

  stubScrollMetrics(view.getByTestId("scroller"), {
    scrollHeight: 200,
    clientHeight: 200,
    scrollTop: 0,
  });

  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

  assert.equal(view.queryByTestId("hint"), null);
});
