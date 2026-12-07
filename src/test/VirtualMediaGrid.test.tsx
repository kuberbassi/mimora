import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VirtualMediaGrid } from "../components/VirtualMediaGrid";

afterEach(cleanup);

describe("VirtualMediaGrid", () => {
  it("mounts only the windowed subset of tiles and stays valid when items shrink", () => {
    const manyItems = Array.from({ length: 200 }, (_, i) => ({
      id: `item-${i}`,
      title: `Clip ${i}`,
    }));

    const { rerender } = render(
      <VirtualMediaGrid
        items={manyItems}
        variant="main"
        getKey={(item) => item.id}
        renderItem={(item) => <div data-testid="vtile">{item.title}</div>}
      />
    );

    const mounted = screen.getAllByTestId("vtile");
    expect(mounted.length).toBeGreaterThan(0);
    expect(mounted.length).toBeLessThan(60);

    // Simulate filtering down to 3 items while scrolled
    const fewItems = manyItems.slice(0, 3);
    rerender(
      <VirtualMediaGrid
        items={fewItems}
        variant="main"
        getKey={(item) => item.id}
        renderItem={(item) => <div data-testid="vtile">{item.title}</div>}
      />
    );

    expect(screen.getAllByTestId("vtile")).toHaveLength(3);
    expect(screen.getByText("Clip 0")).toBeInTheDocument();
    expect(screen.getByText("Clip 2")).toBeInTheDocument();
  });

  it("keeps spacer DOM structure stable and does not re-fire onEndReached for the same item count", () => {
    const items = Array.from({ length: 12 }, (_, i) => ({
      id: `clip-${i}`,
      title: `Clip ${i}`,
    }));
    const onEndReached = vi.fn();

    const { rerender } = render(
      <VirtualMediaGrid
        items={items}
        variant="main"
        hasMore
        onEndReached={onEndReached}
        getKey={(item) => item.id}
        renderItem={(item) => <div data-testid="vtile">{item.title}</div>}
      />
    );

    expect(onEndReached).toHaveBeenCalledTimes(1);

    // Re-rendering with same items count and hasMore must not fire duplicate pagination
    rerender(
      <VirtualMediaGrid
        items={[...items]}
        variant="main"
        hasMore
        onEndReached={onEndReached}
        getKey={(item) => item.id}
        renderItem={(item) => <div data-testid="vtile">{item.title}</div>}
      />
    );

    expect(onEndReached).toHaveBeenCalledTimes(1);
  });
});
