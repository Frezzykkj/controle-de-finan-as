import unittest
from decimal import Decimal

from pydantic import ValidationError

from backend.schemas.accounts import AccountCreate, TransferCreate
from backend.schemas.cards import CardCreate, CardPurchaseCreate
from backend.schemas.sales import InstallmentCreate, SaleCreate
from backend.schemas.transactions import TransactionCreate


class MoneyValidationTests(unittest.TestCase):
    def _payloads(self, value: str):
        return (
            lambda: AccountCreate(nome="Conta", saldo_inicial=value),
            lambda: TransferCreate(
                conta_origem_id=1,
                conta_destino_id=2,
                valor=value,
                data="2026-01-01",
            ),
            lambda: TransactionCreate(
                valor=value,
                tipo="saida",
                data="2026-01-01",
            ),
            lambda: CardCreate(
                nome="Cartao",
                limite_total=value,
                dia_fechamento=10,
                dia_vencimento=20,
            ),
            lambda: CardPurchaseCreate(
                cartao_id=1,
                valor=value,
                descricao="Compra",
                categoria_id=1,
                data="2026-01-01",
            ),
            lambda: SaleCreate(
                cliente="Cliente",
                tipo="servico",
                valor_total=value,
                data="2026-01-01",
            ),
            lambda: InstallmentCreate(
                venda_id=1,
                quantidade=1,
                valor=value,
                status="pendente",
                data="2026-01-01",
            ),
        )

    def test_money_inputs_preserve_decimal_values(self):
        models = [factory() for factory in self._payloads("123456789.01")]

        values = [
            model.saldo_inicial
            if hasattr(model, "saldo_inicial")
            else model.limite_total
            if hasattr(model, "limite_total")
            else model.valor_total
            if hasattr(model, "valor_total")
            else model.valor
            for model in models
        ]
        self.assertTrue(all(value == Decimal("123456789.01") for value in values))
        self.assertTrue(all(isinstance(value, Decimal) for value in values))

    def test_money_inputs_reject_fractional_cents(self):
        for factory in self._payloads("1.001"):
            with self.subTest(factory=factory):
                with self.assertRaises(ValidationError):
                    factory()


if __name__ == "__main__":
    unittest.main()
