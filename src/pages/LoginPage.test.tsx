import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import LoginPage from "./LoginPage";

vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/lib/referrals", () => ({ registerPendingReferral: vi.fn() }));
vi.mock("@/components/auth/ForgotPasswordDialog", () => ({ ForgotPasswordDialog: () => null }));

function SalesDestination() {
  const location = useLocation();
  return <p>Página de vendas {location.hash}</p>;
}

describe("cadastro a partir do login", () => {
  it("envia quem não tem conta para os planos da página de vendas", () => {
    render(
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<SalesDestination />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));
    expect(screen.getByText("Página de vendas #planos")).toBeInTheDocument();
  });
});
