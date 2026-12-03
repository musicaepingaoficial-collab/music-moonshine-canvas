import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface CatalogRow {
  artista_nome: string;
  genero: string;
  urls: string[];
}

interface SeedRow {
  artista_nome: string;
  genero: string;
  imagem_url: string;
  links: { label: string; url: string }[];
}

// Data only: extracted from the supplied HTML without running its scripts.
const source: CatalogRow[] = JSON.parse(
  readFileSync("src/test/fixtures/discografias-source-catalog.json", "utf8"),
);
const migrationName = "20261204150000_reconcile_discografias_source_catalog.sql";
const migration = readFileSync(`supabase/migrations/${migrationName}`, "utf8");
const normalization = readFileSync(
  "supabase/migrations/20261204152000_merge_forro_discography_duplicates.sql",
  "utf8",
);
const key = (row: Pick<CatalogRow, "artista_nome" | "genero">) =>
  JSON.stringify([row.artista_nome.toLocaleLowerCase("pt-BR"), row.genero.toLocaleLowerCase("pt-BR")]);

function readInserts(sql: string): SeedRow[] {
  const inserts = /INSERT INTO (?:public\.)?discografias \(artista_nome, imagem_url, genero, links\) VALUES \('((?:''|[^'])*)', '((?:''|[^'])*)', '((?:''|[^'])*)', '((?:''|[^'])*)'(?:\:\:jsonb)?\)/g;
  return Array.from(sql.matchAll(inserts), (match) => {
    const [artista_nome, imagem_url, genero, links] = match.slice(1).map((value) => value.split("''").join("'"));
    return { artista_nome, imagem_url, genero, links: JSON.parse(links) };
  });
}

const original = new Map<string, SeedRow>();
for (const file of readdirSync("supabase/migrations").filter((name) => name < migrationName && name.endsWith(".sql")).sort()) {
  for (const row of readInserts(readFileSync(`supabase/migrations/${file}`, "utf8"))) {
    original.set(key(row), row);
  }
}
const corrections = readInserts(migration);
const reconciled = new Map(original);
for (const row of corrections) reconciled.set(key(row), row);

describe("catálogo de discografias reconciliado com a fonte", () => {
  it("inclui os 36 artistas sertanejos ausentes sem duplicar os outros gêneros", () => {
    expect(source).toHaveLength(229);
    expect(new Set(source.map(key)).size).toBe(229);
    expect(original.size).toBe(193);
    expect(source.filter((row) => !original.has(key(row)))).toHaveLength(36);
    expect(source.filter((row) => !original.has(key(row))).every((row) => row.genero === "Sertanejo")).toBe(true);
    expect(corrections).toHaveLength(228);
    expect(new Set(corrections.map(key)).size).toBe(corrections.length);
    expect(reconciled.size).toBe(229);
    expect([...reconciled.keys()].sort()).toEqual(source.map(key).sort());
  });

  it("mantém todas as 316 URLs válidas e as partes na ordem da fonte", () => {
    let urls = 0;
    for (const row of source) {
      if (row.urls.includes("#")) continue;
      const actual = reconciled.get(key(row))!;
      expect(actual.links.map((link) => link.url), `${row.artista_nome}/${row.genero}`).toEqual(row.urls);
      expect(new Set(actual.links.map((link) => link.label)).size).toBe(actual.links.length);
      for (const link of actual.links) {
        const url = new URL(link.url);
        expect(url.protocol).toBe("https:");
        expect(url.hostname).toBe("discografias-antiga.edsonesso.workers.dev");
        expect(url.pathname).toMatch(/\.rar$/);
        expect(link.url).not.toMatch(/[\s<>"\x00-\x1f]/);
        urls++;
      }
    }
    expect(urls).toBe(316);
  });

  it("preserva o registro sem URL utilizável e as chaves e imagens existentes", () => {
    const unavailable = source.filter((row) => row.urls.includes("#"));
    expect(unavailable).toEqual([{ artista_nome: "Michael Jackson", genero: "Black music", urls: ["#"] }]);
    expect(corrections.some((row) => key(row) === key(unavailable[0]))).toBe(false);
    expect(reconciled.get(key(unavailable[0]))?.links).toEqual([]);
    for (const row of corrections) {
      const old = original.get(key(row));
      if (!old) continue;
      expect([row.artista_nome, row.genero, row.imagem_url]).toEqual([old.artista_nome, old.genero, old.imagem_url]);
    }
    expect(migration.match(/DO UPDATE SET links = EXCLUDED\.links;/g)).toHaveLength(228);
    expect(migration).not.toContain("Parte ?nica");
    expect(migration).not.toMatch(/\b(?:DELETE|TRUNCATE|DROP)\b/i);
  });

  it("mescla o gênero FORRÓ nos registros Forró já existentes", () => {
    expect(normalization).toContain("original.genero = 'Forró'");
    expect(normalization).toContain("imported.genero = 'FORRÓ'");
    expect(normalization).toContain("set links = imported.links");
    expect(normalization).toContain("where genero = 'FORRÓ'");
  });
});
