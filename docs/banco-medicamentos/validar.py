"""Verificação estrutural do banco em revisão; não constitui validação clínica."""
import csv
import json
import re
from pathlib import Path
from urllib.parse import urlparse

BASE = Path(__file__).resolve().parent
rows = json.loads((BASE / "medicamentos.json").read_text(encoding="utf-8"))
with (BASE / "medicamentos.csv").open(encoding="utf-8-sig", newline="") as f:
    csv_rows = list(csv.DictReader(f))
assert rows == csv_rows, "CSV e JSON divergem"
assert len(rows) == len({(r["principio_ativo"].strip().casefold(), r["especie"]) for r in rows}), "Duplicação de princípio e espécie"
assert all(r["especie"] in {"cão", "gato"} for r in rows)
required = {"status_revisao", "uso_clinico", "dose_legada_nao_validada", "fonte_legada_url", "posologia_bula", "registro_mapa_bula", "dose_conferida", "dose_minima", "dose_maxima", "apresentacoes_status", "fonte_apresentacoes"}
assert all(required.issubset(r) for r in rows), "Campos de curadoria ou conferência ausentes"
assert all(set(r) == set(rows[0]) for r in rows), "Esquema inconsistente"
allowed = {"agener.com.br", "www.uniaoquimica.com.br", "www.zoetis.com.br", "www2.zoetis.com.br", "br.virbac.com", "www.msd-saude-animal.com.br"}
for r in rows:
    assert all(isinstance(v, str) for v in r.values()), r["principio_ativo"]
    assert r["uso_clinico"] in {"bloqueado", "liberado"}, r["principio_ativo"]
    if r["uso_clinico"] == "liberado":
        assert "bretas" in (r["fonte_dose_principal"] + r["dose_conferida"]).lower(), "Liberado sem Bretas: " + r["principio_ativo"]
    assert all(not re.search(r"[\u2013\u2014]", v) for v in r.values()), r["principio_ativo"]
    assert not r["fonte_url"] or urlparse(r["fonte_url"]).scheme == "https"
    comparacao = r["dose_conferida"]
    # Notas documentais do lote #499 não equivalem à aprovação de uma dose.
    pendencia_documental = comparacao.startswith(("OK alternativa:", "Sem dose felina.", "Sem dose felina conferida.", "Pendente:", "Sem fonte na entrada", "Corrigida unidade para ", "Corrigida dose perigosa da entrada.", "OK dose do estudo felino mantida,"))
    assert isinstance(comparacao, str)
    if pendencia_documental:
        assert r["status_revisao"] == "pendente_fonte_oficial" and not r["dose_mg_kg"] and r["uso_clinico"] == "bloqueado", "Nota documental não pode autorizar dose"
    if comparacao.startswith("DIVERGENCIA:"):
        assert not r["dose_mg_kg"], "Divergência não pode autorizar dose escalar"
    if r["status_revisao"].startswith(("pendente", "parcial")):
        assert not r["dose_mg_kg"], r["principio_ativo"]
    if r["data_revisao"] and r["fonte_url"]:
        assert urlparse(r["fonte_url"]).hostname
    if r["status_revisao"] == "bula_fabricante_mapa_identificado":
        assert r["registro_mapa_bula"] and r["posologia_bula"]
    if r["dose_mg_kg"]:
        assert re.fullmatch(r"[0-9]+([.,][0-9]+)?", r["dose_mg_kg"])
        assert float(r["dose_mg_kg"].replace(",", ".")) > 0
        assert r["status_revisao"] == "bula_fabricante_mapa_identificado" and r["posologia_bula"]

def one(a, e):
    return next(r for r in rows if r["principio_ativo"] == a and r["especie"] == e)

for e in ["cão", "gato"]:
    assert "ceftrat" not in one("Cefalexina", e)["nomes_comerciais"].lower()
    assert "endogard" not in one("Febantel + Pirantel + Praziquantel", e)["nomes_comerciais"].lower()
    assert not one("Insulina Suína Lenta", e)["dose_mg_kg"]
    assert "UI" in one("Insulina Suína Lenta", e)["posologia_bula"]
assert "Ceftrat" in one("Cefpodoxima", "cão")["nomes_comerciais"]
assert not one("Maropitant Injetável", "gato")["dose_mg_kg"]
assert not one("Carprofeno", "cão")["dose_mg_kg"]
assert "2,2 mg/kg" in one("Carprofeno", "cão")["posologia_bula"]
assert "0,05 mg/kg" in one("Meloxicam", "gato")["posologia_bula"]
assert not one("Gentamicina + Tiabendazol + Betametasona + Lidocaína", "gato")["dose_mg_kg"]
assert all(r["apresentacoes_status"] in {"completo", "parcial", "pendente", "nao_confirmada"} for r in rows), "Status de apresentações inválido"
assert all(r["dose_minima"] and r["dose_maxima"] for r in rows), "Dose mínima ou máxima vazia"
print(f"OK: {len(rows)} registros; CSV e JSON equivalentes; fontes e estados de revisão; bloqueio clínico; unidades e regressões de identidade.")
print("Conferência histórica: " + str(sum(r["dose_conferida"].startswith("OK:") for r in rows)) + " OK; " + str(sum(r["dose_conferida"].startswith("DIVERGENCIA:") for r in rows)) + " divergências; " + str(sum(not r["dose_conferida"] for r in rows)) + " sem marca.")
