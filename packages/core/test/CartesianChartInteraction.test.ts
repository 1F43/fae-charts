/** Checks that cartesian chart interaction routes drag and wheel gestures through the financial chart interaction stack. */

import { afterEach, describe, expect, it, vi } from "vitest";
import { CartesianChartInteraction, type CartesianNavigationTarget } from '../src/interaction/CartesianChartInteraction.js';

describe("CartesianChartInteraction", () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it("routes drag and wheel gestures through the financial chart interaction stack", () => {
    const element = document.createElement("div");
    document.body.appendChild(element);
    const model = {
      panHorizontal: vi.fn(() => true),
      panVertical: vi.fn(() => true),
      zoomHorizontalAt: vi.fn(() => true),
      getInteractionLayout: vi.fn(() => interactionLayout()),
    } as unknown as CartesianNavigationTarget;
    const requestRender = vi.fn();
    const frame = vi.spyOn(window, "requestAnimationFrame").mockReturnValue(1);
    const interaction = new CartesianChartInteraction(
      element,
      model,
      requestRender,
      {
        allowPan: true,
        allowZoom: true,
      },
    );

    element.dispatchEvent(
      new MouseEvent("mousedown", {
        button: 0,
        buttons: 1,
        clientX: 30,
        clientY: 20,
        bubbles: true,
      }),
    );
    window.dispatchEvent(
      new MouseEvent("mousemove", { buttons: 1, clientX: 50, clientY: 30 }),
    );
    element.dispatchEvent(
      new WheelEvent("wheel", {
        clientX: 40,
        clientY: 30,
        deltaY: -100,
        cancelable: true,
        bubbles: true,
      }),
    );

    frame.mock.calls.at(-1)?.[0](window.performance.now() + 1000);
    expect(model.panHorizontal).toHaveBeenCalledWith(20);
    expect(model.panVertical).toHaveBeenCalledWith(10);
    expect(model.zoomHorizontalAt).toHaveBeenCalledWith(40, expect.closeTo(1));
    expect(requestRender).toHaveBeenCalledTimes(2);

    interaction.destroy();
  });

  it("scales axes without routing their drags through plot panning", () => {
    const element = document.createElement("div");
    vi.spyOn(element, "getBoundingClientRect").mockReturnValue({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 100,
      bottom: 100,
      width: 100,
      height: 100,
      toJSON: () => ({}),
    });
    document.body.appendChild(element);
    const model = {
      panHorizontal: vi.fn(() => true),
      panVertical: vi.fn(() => true),
      zoomHorizontalAt: vi.fn(() => true),
      zoomVerticalAt: vi.fn(() => true),
      getInteractionLayout: vi.fn(() => interactionLayout()),
      setInteractionDomains: vi.fn(),
    } as unknown as CartesianNavigationTarget;
    const interaction = new CartesianChartInteraction(element, model, vi.fn(), {
      allowPan: true,
      allowZoom: true,
    });

    element.dispatchEvent(
      new MouseEvent("mousedown", {
        button: 0,
        buttons: 1,
        clientX: 95,
        clientY: 40,
        bubbles: true,
      }),
    );
    window.dispatchEvent(
      new MouseEvent("mousemove", { buttons: 1, clientX: 95, clientY: 45 }),
    );
    window.dispatchEvent(
      new MouseEvent("mousemove", { buttons: 1, clientX: 95, clientY: 55 }),
    );
    window.dispatchEvent(
      new MouseEvent("mouseup", { button: 0, clientX: 95, clientY: 55 }),
    );

    expect(model.setInteractionDomains).toHaveBeenCalledWith(
      expect.objectContaining({ y: expect.any(Object) }),
    );
    expect(model.panHorizontal).not.toHaveBeenCalled();
    expect(model.panVertical).not.toHaveBeenCalled();

    vi.mocked(model.setInteractionDomains).mockClear();
    element.dispatchEvent(
      new MouseEvent("mousedown", {
        button: 0,
        buttons: 1,
        clientX: 45,
        clientY: 95,
        bubbles: true,
      }),
    );
    window.dispatchEvent(
      new MouseEvent("mousemove", { buttons: 1, clientX: 40, clientY: 95 }),
    );
    expect(model.setInteractionDomains).toHaveBeenLastCalledWith({ x: { min: 1.25, max: 10 } });
    window.dispatchEvent(
      new MouseEvent("mousemove", { buttons: 1, clientX: 30, clientY: 95 }),
    );

    expect(model.setInteractionDomains).toHaveBeenCalledWith(
      expect.objectContaining({ x: expect.any(Object) }),
    );
    expect(model.panHorizontal).not.toHaveBeenCalled();
    expect(model.panVertical).not.toHaveBeenCalled();

    interaction.destroy();
  });

  it('lets the page scroll outside the plot and scale strips', () => {
    const element = document.createElement('div');
    document.body.appendChild(element);
    const model = { getInteractionLayout: interactionLayout, zoomHorizontalAt: vi.fn() } as unknown as CartesianNavigationTarget;
    const interaction = new CartesianChartInteraction(element, model, vi.fn(), { allowPan: true, allowZoom: true });
    const wheel = new WheelEvent('wheel', { clientX: 5, clientY: 5, deltaY: -100, cancelable: true });
    element.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(false);
    expect(model.zoomHorizontalAt).not.toHaveBeenCalled();
    interaction.destroy();
  });
});

function interactionLayout() {
  return {
    width: 100,
    height: 100,
    left: 20,
    right: 80,
    top: 10,
    bottom: 80,
    xAxisPosition: 'bottom' as const,
    yAxisPosition: 'right' as const,
    x: { min: 0, max: 10 },
    xType: "linear" as const,
    y: { min: 0, max: 10 },
    yType: "linear" as const,
    yRight: null,
    yRightType: null,
  };
}
