import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { RouteTracker } from "./RouteTracker";

const mocks = vi.hoisted(() => ({ track: vi.fn(), kwai: vi.fn() }));

vi.mock("@/lib/pixels", () => ({
  usePixels: () => ({
    track: mocks.track,
    settings: { meta_enabled: true, kwai_enabled: false, kwai_pixel_id: null },
  }),
  trackKwaiPageView: mocks.kwai,
}));

function Navigation() {
  const navigate = useNavigate();
  return <button onClick={() => navigate("/termos")}>Termos</button>;
}

function App() {
  return <MemoryRouter initialEntries={["/"]}><RouteTracker /><Navigation /></MemoryRouter>;
}

beforeEach(() => vi.clearAllMocks());

it("envia um PageView por rota sem duplicar em re-render", async () => {
  const view = render(<App />);
  await waitFor(() => expect(mocks.track).toHaveBeenCalledTimes(1));
  expect(mocks.track).toHaveBeenLastCalledWith("page_view");

  view.rerender(<App />);
  expect(mocks.track).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole("button", { name: "Termos" }));
  await waitFor(() => expect(mocks.track).toHaveBeenCalledTimes(2));
});
