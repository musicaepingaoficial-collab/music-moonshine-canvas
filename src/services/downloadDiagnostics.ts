export type DownloadStage = "preparing" | "downloading" | "saving";

export type DownloadErrorInfo = {
  code: string;
  message: string;
  technicalMessage: string;
};

function sanitizeTechnicalMessage(value: string) {
  return value
    .replace(/(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 <REDACTED>")
    .replace(/https?:\/\/\S+/gi, "<url>")
    .replace(/[A-Za-z]:\\[^\s]+/g, "<path>")
    .slice(0, 300);
}

export function classifyDownloadError(error: unknown, stage: DownloadStage): DownloadErrorInfo {
  const errorRecord = error && typeof error === "object"
    ? error as { name?: unknown; message?: unknown }
    : null;
  const errorName = typeof errorRecord?.name === "string" ? errorRecord.name : "UnknownError";
  const rawMessage = typeof errorRecord?.message === "string" ? errorRecord.message : String(error);
  const normalized = `${errorName} ${rawMessage}`.toLowerCase();
  const technicalMessage = sanitizeTechnicalMessage(`${errorName}: ${rawMessage}`);

  if (normalized.includes("limite de memória")) {
    return {
      code: "archive_memory_limit",
      message: "Este ZIP ficou grande demais para preparar na memória. Selecione uma pasta menor ou salve direto no disco pelo Chrome ou Edge.",
      technicalMessage,
    };
  }
  if (normalized.includes("não foi possível gravar no destino escolhido")) {
    return { code: "write_permission_denied", message: rawMessage, technicalMessage };
  }

  if (normalized.includes("quota") || normalized.includes("not enough space") || normalized.includes("disk full")) {
    return {
      code: "storage_full",
      message: "Não há espaço suficiente para salvar o ZIP. Libere espaço no disco e tente novamente.",
      technicalMessage,
    };
  }

  if (normalized.includes("failed to fetch") || normalized.includes("network") || normalized.includes("offline") || normalized.includes("stream_idle_timeout")) {
    return {
      code: "network_interrupted",
      message: "A conexão foi interrompida durante o download. Verifique a internet e tente novamente.",
      technicalMessage,
    };
  }

  if (stage === "saving" && (errorName === "NotAllowedError" || errorName === "SecurityError")) {
    return {
      code: "write_permission_denied",
      message: "O Chrome não conseguiu salvar o arquivo ZIP no local escolhido. Escolha outra pasta e tente novamente.",
      technicalMessage,
    };
  }

  if (stage === "saving") {
    return {
      code: "zip_save_failed",
      message: "O ZIP foi preparado, mas o Chrome não conseguiu finalizar o arquivo. Tente novamente e escolha outra pasta.",
      technicalMessage,
    };
  }

  if (stage === "downloading") {
    return {
      code: "file_download_failed",
      message: "Uma das músicas não pôde ser baixada. Verifique a conexão e tente novamente.",
      technicalMessage,
    };
  }

  return {
    code: "prepare_failed",
    message: "Não foi possível preparar o repertório para download. Tente novamente.",
    technicalMessage,
  };
}
