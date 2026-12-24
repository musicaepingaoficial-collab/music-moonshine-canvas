import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ArchiveDownloadOptions } from "./ArchivePartPicker";

vi.mock("@/services/zipService", () => ({ hasFileSystemAccess: () => true }));

const items = [
  { id: "a", fileSize: 600_000_000 },
  { id: "b", fileSize: 600_000_000 },
];

it("baixa apenas a parte escolhida após confirmação explícita", () => {
  const onComplete = vi.fn();
  const onDownload = vi.fn();
  render(<ArchiveDownloadOptions items={items} name="Repertório" onComplete={onComplete} onDownload={onDownload} />);

  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("radio", { name: /Baixar em partes/ }));
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "1" } });
  expect(onDownload).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /parte 2/ }));
  expect(onDownload).toHaveBeenCalledWith([items[1]], "Repertório - parte 2 de 2");
  expect(onComplete).not.toHaveBeenCalled();
});

it("confirma o arquivo completo sem chamar o download por partes", () => {
  const onComplete = vi.fn();
  const onDownload = vi.fn();
  render(<ArchiveDownloadOptions items={items} name="Repertório" onComplete={onComplete} onDownload={onDownload} />);

  fireEvent.click(screen.getByRole("radio", { name: /ZIP completo/ }));
  expect(onComplete).not.toHaveBeenCalled();
  expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Baixar ZIP completo" }));
  expect(onComplete).toHaveBeenCalledTimes(1);
  expect(onDownload).not.toHaveBeenCalled();
});
