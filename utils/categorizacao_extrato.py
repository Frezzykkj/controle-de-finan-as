"""Who a bank/statement line is about, and a careful first guess of its category.

`chave_estabelecimento` turns a bank description into a stable merchant key:
the kind prefix ("Compra no débito - ", "Transferência enviada pelo Pix - ")
and everything after the name (documents, bank, branch) are dropped, accents
and digits removed. Two lines from the same merchant share the key, which is
what a user's category rule matches.

`categoria_sugerida` only guesses for spending, from whole words that leave
little doubt (SUPERMERCADO, PIZZARIA, SPOTIFY...). Anything else stays as the
bank sent it, so a wrong guess is rare and a user rule always wins.
"""

from __future__ import annotations

import re
import unicodedata


_KIND_PREFIXES = (
    "COMPRA NO DEBITO",
    "COMPRA NO CREDITO",
    "COMPRA",
    "TRANSFERENCIA ENVIADA",
    "TRANSFERENCIA RECEBIDA",
    "PAGAMENTO DE BOLETO",
    "PAGAMENTO EFETUADO",
    "PAGAMENTO RECEBIDO",
    "DEBITO EM CONTA",
    "REEMBOLSO RECEBIDO",
    "PIX ENVIADO",
    "PIX RECEBIDO",
)
_REFUND_PREFIX = "ESTORNO - "
_MAX_KEY = 120


def _normalizar(texto: str) -> str:
    sem_acentos = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode("ascii")
    return re.sub(r"\s+", " ", sem_acentos.upper()).strip()


def chave_estabelecimento(descricao: str | None) -> str | None:
    """Merchant key for a bank description, or None when nothing is left."""
    texto = _normalizar(descricao or "")
    if texto.startswith(_REFUND_PREFIX):
        texto = texto[len(_REFUND_PREFIX):]
    partes = [parte.strip() for parte in texto.split(" - ")]
    nome = partes[0]
    if len(partes) >= 2 and partes[0].startswith(_KIND_PREFIXES):
        nome = partes[1]
    nome = re.sub(r"[^A-Z ]+", " ", nome)
    nome = re.sub(r"\s+", " ", nome).strip()
    return nome[:_MAX_KEY] or None


# Order matters: the first group with a matching word wins (subscriptions
# before shopping so "AMAZON PRIME" is not a purchase). A trailing "*" means
# "word starting with".
_PALAVRAS_POR_CATEGORIA: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("subscriptions", ("SPOTIFY", "NETFLIX", "DEEZER", "YOUTUBE", "DISNEY", "HBO", "AMAZON PRIME", "PRIME VIDEO",
                       "APPLE COM BILL", "GOOGLE ONE", "CRUNCHYROLL", "TIM S A", "VIVO", "CLARO")),
    ("groceries", ("SUPERMERCADO*", "SUPERMECADO*", "MERCADINHO", "ATACAD*", "ATACADAO", "CARREFOUR", "ASSAI",
                   "HORTIFRUTI", "SACOLAO", "EMPORIO")),
    ("food", ("LANCHONETE*", "PIZZARIA", "RESTAURANTE", "DELIVERY", "KEETA*", "IFOOD", "POPEYES", "BURGER*",
              "MCDONALDS", "MC DONALDS", "BK", "SUBWAY", "ACAI*", "SORVETE*", "SORVETERIA", "PADARIA", "PANIFICADORA",
              "PASTELARIA", "CAFETERIA", "CHURRASCARIA", "BAR", "HAMBURGUERIA", "DOCERIA")),
    ("pets", ("PET", "PETSHOP", "PET SHOP", "ANIMAL", "VETERINARI*", "COBASI", "PETZ")),
    ("health", ("FARMACIA", "DROGARIA", "DROGASIL", "RAIA", "PAGUE MENOS", "HOSPITAL", "CLINICA", "LABORATORIO",
                "ODONTO*")),
    ("transport", ("UBER", "CABIFY", "METRO", "SPTRANS", "BILHETE UNICO", "ONIBUS", "PASSAGEM*")),
    ("vehicle", ("POSTO", "COMBUSTIVEL*", "ESTACIONAMENTO", "PEDAGIO", "AUTO PECAS")),
    ("leisure", ("CINEMA*", "INGRESSO*", "PARQUE*", "EVENTO*", "STEAM", "PLAYSTATION", "XBOX", "NINTENDO")),
    ("education", ("ESCOLA", "COLEGIO", "FACULDADE", "UNIVERSIDADE", "CURSO*", "LIVRARIA", "UDEMY", "ALURA")),
    ("shopping", ("SHOPEE", "SHEIN", "MERCADOLIVRE", "MERCADO LIVRE", "AMAZON", "MAGALU", "MAGAZINE", "LOJAS",
                  "LOJAO*", "UTILIDADES", "INFORMATICA", "TERABYTE*", "PICHAU", "KABUM", "ALIEXPRESS", "RENNER",
                  "RIACHUELO", "CENTAURO", "DECATHLON")),
)


def _padrao(palavra: str) -> str:
    if palavra.endswith("*"):
        return rf"\b{re.escape(palavra[:-1])}\w*"
    return rf"\b{re.escape(palavra)}\b"


_REGRAS_PALAVRAS = tuple(
    (categoria, re.compile("|".join(_padrao(palavra) for palavra in palavras)))
    for categoria, palavras in _PALAVRAS_POR_CATEGORIA
)


def categoria_sugerida(chave: str | None, tipo: str) -> str | None:
    """Default category key for spending from a merchant key, or None."""
    if not chave or tipo != "saida":
        return None
    for categoria, padrao in _REGRAS_PALAVRAS:
        if padrao.search(chave):
            return categoria
    return None
