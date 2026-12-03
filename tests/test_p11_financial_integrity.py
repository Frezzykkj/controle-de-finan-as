import unittest
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from decimal import Decimal

from pydantic import ValidationError

from tests.db_support import remove_test_database, reset_test_database

from backend.schemas.transactions import TransactionCreate
from database.connection import _normalizar_valor, get_connection
from services.cartao_service import (
    atualizar_cartao_service,
    atualizar_compra_service,
    criar_cartao_service,
    criar_compra_service,
    deletar_compra_service,
    listar_cartoes_formatados,
    obter_fatura_service,
    pagar_fatura_service,
)
from services.budget_service import create_budget_service, get_budget_service
from services.categoria_service import criar_categoria_service
from services.conta_service import criar_conta_service, listar_contas_formatadas
from services.goal_service import add_goal_movement_service, create_goal_service, get_goal_service
from services.transacao_service import criar_transacao_service, obter_resumo_financeiro
from services.transferencia_service import (
    atualizar_transferencia_service,
    criar_transferencia_service,
)
from services.vendas_service import adicionar_parcelas_para_venda, criar_venda_service


class MoneyBoundaryContractTests(unittest.TestCase):
    def test_money_schema_rejects_fractional_cents_and_preserves_decimal(self):
        for value in ("0.01", "0.10", "999.99", "1000000.00"):
            with self.subTest(value=value):
                payload = TransactionCreate(
                    valor=value,
                    tipo="entrada",
                    data="2026-10-17",
                )
                self.assertIsInstance(payload.valor, Decimal)
                self.assertEqual(payload.valor, Decimal(value))

        for value in ("0", "-1", "1.005", "1000000000000", "invalid"):
            with self.subTest(value=value), self.assertRaises(ValidationError):
                TransactionCreate(valor=value, tipo="entrada", data="2026-10-17")

        database_value = _normalizar_valor(Decimal("1234567890.10"))
        self.assertIsInstance(database_value, Decimal)
        self.assertEqual(database_value, Decimal("1234567890.10"))


class FinancialIntegrityRegressionTests(unittest.TestCase):
    def setUp(self):
        reset_test_database()
        conn = get_connection()
        conn.execute(
            "INSERT INTO usuarios (id, usuario, email, senha) "
            "VALUES (1, 'Auditoria', 'auditoria@example.com', 'hash')"
        )
        conn.commit()
        conn.close()

    def tearDown(self):
        remove_test_database()

    def test_future_transfer_only_affects_balances_on_its_date(self):
        source = criar_conta_service("Origem", "digital", Decimal("1000.00"), 1)
        destination = criar_conta_service("Destino", "corrente", Decimal("500.00"), 1)
        tomorrow = (date.today() + timedelta(days=1)).isoformat()
        today = date.today().isoformat()

        transfer = criar_transferencia_service(
            source["id"], destination["id"], Decimal("300.00"), "Reserva", tomorrow, 1
        )
        balances = {item["nome"]: item["saldo_atual"] for item in listar_contas_formatadas(1)}
        self.assertEqual(balances, {"Destino": 500.0, "Origem": 1000.0})

        atualizar_transferencia_service(
            transfer["id"],
            source["id"],
            destination["id"],
            Decimal("300.00"),
            "Reserva",
            today,
            1,
        )
        balances = {item["nome"]: item["saldo_atual"] for item in listar_contas_formatadas(1)}
        self.assertEqual(balances, {"Destino": 800.0, "Origem": 700.0})
        self.assertEqual(sum(balances.values()), 1500.0)

    def test_transfer_idempotency_reuses_result_and_rejects_payload_change(self):
        source = criar_conta_service("Origem", "digital", Decimal("1000.00"), 1)
        destination = criar_conta_service("Destino", "corrente", Decimal("500.00"), 1)
        key = "p11-transfer-attempt-0001"
        payload = (
            source["id"],
            destination["id"],
            Decimal("125.50"),
            "Reserva",
            date.today().isoformat(),
            1,
        )

        first = criar_transferencia_service(*payload, idempotency_key=key)
        second = criar_transferencia_service(*payload, idempotency_key=key)
        self.assertEqual(first["id"], second["id"])

        conn = get_connection()
        count = conn.execute(
            "SELECT COUNT(*) FROM transferencias WHERE usuario_id = ?", (1,)
        ).fetchone()[0]
        conn.close()
        self.assertEqual(count, 1)

        with self.assertRaisesRegex(ValueError, "idempotencia"):
            criar_transferencia_service(
                source["id"],
                destination["id"],
                Decimal("126.00"),
                "Reserva",
                date.today().isoformat(),
                1,
                idempotency_key=key,
            )

    def test_concurrent_transfer_replay_persists_one_row(self):
        source = criar_conta_service("Origem", "digital", Decimal("1000.00"), 1)
        destination = criar_conta_service("Destino", "corrente", Decimal("500.00"), 1)
        barrier = threading.Barrier(2)

        def create(_index: int) -> int:
            barrier.wait(timeout=10)
            result = criar_transferencia_service(
                source["id"],
                destination["id"],
                Decimal("100.00"),
                "Concorrente",
                date.today().isoformat(),
                1,
                idempotency_key="p11-concurrent-transfer",
            )
            return result["id"]

        with ThreadPoolExecutor(max_workers=2) as executor:
            ids = list(executor.map(create, range(2)))

        self.assertEqual(ids[0], ids[1])
        conn = get_connection()
        count = conn.execute("SELECT COUNT(*) FROM transferencias").fetchone()[0]
        conn.close()
        self.assertEqual(count, 1)

    def test_budget_reference_scenario_updates_without_duplication(self):
        account = criar_conta_service("Principal", "digital", Decimal("2000.00"), 1)
        category = criar_categoria_service("Alimentacao", 1)
        period = date.today().strftime("%Y-%m")
        budget = create_budget_service(
            1, category["id"], period, Decimal("1000.00"), today=date.today()
        )
        criar_transacao_service(
            Decimal("800.00"), "saida", category["id"], "Base", date.today().isoformat(), 1, account["id"]
        )
        state = get_budget_service(budget["id"], 1, today=date.today())
        self.assertEqual(state["usage_percentage"], Decimal("80.00"))

        criar_transacao_service(
            Decimal("250.00"), "saida", category["id"], "Excesso", date.today().isoformat(), 1, account["id"]
        )
        state = get_budget_service(budget["id"], 1, today=date.today())
        self.assertEqual(state["spent"], Decimal("1050.00"))
        self.assertEqual(state["usage_percentage"], Decimal("105.00"))

    def test_goal_reference_scenario_reaches_exact_balance_and_progress(self):
        goal = create_goal_service(
            1,
            "Reserva",
            "Meta auditada",
            Decimal("5000.00"),
            None,
            today=date.today(),
        )
        for kind, amount, key in (
            ("contribution", "1000.00", "p11-goal-contribution-1"),
            ("contribution", "500.00", "p11-goal-contribution-2"),
            ("withdrawal", "200.00", "p11-goal-withdrawal-1"),
        ):
            add_goal_movement_service(
                1,
                goal["id"],
                kind,
                Decimal(amount),
                date.today().isoformat(),
                None,
                key,
                today=date.today(),
            )
        state = get_goal_service(goal["id"], 1, today=date.today())
        self.assertEqual(state["saved_amount"], Decimal("1300.00"))
        self.assertEqual(state["progress_percentage"], Decimal("26.00"))

    def test_future_invoice_payment_is_rejected_before_any_balance_change(self):
        account = criar_conta_service("Principal", "digital", Decimal("1000.00"), 1)
        category = criar_categoria_service("Mercado", 1)
        card = criar_cartao_service(1, "Cartao", Decimal("1000.00"), 20, 27)
        purchase = criar_compra_service(
            card["id"],
            1,
            Decimal("250.00"),
            "Compra auditada",
            category["id"],
            date.today().isoformat(),
        )

        with self.assertRaisesRegex(ValueError, "futura"):
            pagar_fatura_service(
                purchase["fatura_id"],
                account["id"],
                1,
                (date.today() + timedelta(days=1)).isoformat(),
            )
        self.assertEqual(listar_contas_formatadas(1)[0]["saldo_atual"], 1000.0)

        pagar_fatura_service(
            purchase["fatura_id"], account["id"], 1, date.today().isoformat()
        )
        self.assertEqual(listar_contas_formatadas(1)[0]["saldo_atual"], 750.0)
        self.assertEqual(obter_resumo_financeiro(1)["saidas"], 250.0)

    def test_concurrent_card_purchases_cannot_exceed_limit(self):
        category = criar_categoria_service("Mercado", 1)
        card = criar_cartao_service(1, "Cartao", Decimal("1000.00"), 20, 27)
        barrier = threading.Barrier(2)

        def purchase(index: int) -> str:
            barrier.wait(timeout=10)
            try:
                criar_compra_service(
                    card["id"],
                    1,
                    Decimal("600.00"),
                    f"Compra {index}",
                    category["id"],
                    date.today().isoformat(),
                )
                return "created"
            except ValueError as exc:
                self.assertIn("Limite insuficiente", str(exc))
                return "rejected"

        with ThreadPoolExecutor(max_workers=2) as executor:
            outcomes = list(executor.map(purchase, range(2)))
        self.assertEqual(sorted(outcomes), ["created", "rejected"])

        conn = get_connection()
        count, total = conn.execute(
            "SELECT COUNT(*), SUM(valor) FROM compras_cartao WHERE cartao_id = ?",
            (card["id"],),
        ).fetchone()
        conn.close()
        self.assertEqual(count, 1)
        self.assertEqual(total, Decimal("600.00"))

    def test_concurrent_purchase_updates_cannot_exceed_limit(self):
        category = criar_categoria_service("Mercado", 1)
        card = criar_cartao_service(1, "Cartao", Decimal("1000.00"), 20, 27)
        purchases = [
            criar_compra_service(
                card["id"],
                1,
                Decimal("400.00"),
                f"Compra {index}",
                category["id"],
                date.today().isoformat(),
            )
            for index in range(2)
        ]
        barrier = threading.Barrier(2)

        def update(purchase: dict) -> str:
            barrier.wait(timeout=10)
            try:
                atualizar_compra_service(
                    purchase["id"],
                    card["id"],
                    1,
                    Decimal("600.00"),
                    purchase["descricao"],
                    category["id"],
                    date.today().isoformat(),
                )
                return "updated"
            except ValueError as exc:
                self.assertIn("Limite insuficiente", str(exc))
                return "rejected"

        with ThreadPoolExecutor(max_workers=2) as executor:
            outcomes = list(executor.map(update, purchases))
        self.assertEqual(sorted(outcomes), ["rejected", "updated"])

        conn = get_connection()
        total = conn.execute(
            "SELECT SUM(valor) FROM compras_cartao WHERE cartao_id = ?",
            (card["id"],),
        ).fetchone()[0]
        conn.close()
        self.assertEqual(total, Decimal("1000.00"))

    def test_concurrent_limit_reduction_and_purchase_preserve_limit(self):
        category = criar_categoria_service("Mercado", 1)
        card = criar_cartao_service(1, "Cartao", Decimal("1000.00"), 20, 27)
        criar_compra_service(
            card["id"],
            1,
            Decimal("400.00"),
            "Compra inicial",
            category["id"],
            date.today().isoformat(),
        )
        barrier = threading.Barrier(2)

        def lower_limit() -> str:
            barrier.wait(timeout=10)
            try:
                atualizar_cartao_service(
                    card["id"], 1, "Cartao", Decimal("500.00"), 20, 27
                )
                return "limit-updated"
            except ValueError:
                return "limit-rejected"

        def purchase() -> str:
            barrier.wait(timeout=10)
            try:
                criar_compra_service(
                    card["id"],
                    1,
                    Decimal("200.00"),
                    "Compra concorrente",
                    category["id"],
                    date.today().isoformat(),
                )
                return "purchase-created"
            except ValueError:
                return "purchase-rejected"

        with ThreadPoolExecutor(max_workers=2) as executor:
            outcomes = [executor.submit(lower_limit), executor.submit(purchase)]
            outcomes = [future.result() for future in outcomes]

        self.assertIn(
            outcomes,
            (
                ["limit-updated", "purchase-rejected"],
                ["limit-rejected", "purchase-created"],
            ),
        )
        current = listar_cartoes_formatados(1)[0]
        self.assertLessEqual(current["limite_utilizado"], current["limite_total"])

    def test_invoice_payment_and_purchase_deletion_are_serialized(self):
        account = criar_conta_service("Principal", "digital", Decimal("1000.00"), 1)
        category = criar_categoria_service("Mercado", 1)
        card = criar_cartao_service(1, "Cartao", Decimal("1000.00"), 20, 27)
        purchase = criar_compra_service(
            card["id"],
            1,
            Decimal("100.00"),
            "Compra inicial",
            category["id"],
            date.today().isoformat(),
        )
        barrier = threading.Barrier(2)

        def delete() -> bool:
            barrier.wait(timeout=10)
            try:
                return deletar_compra_service(purchase["id"], 1)
            except ValueError:
                return False

        def pay() -> bool:
            barrier.wait(timeout=10)
            try:
                pagar_fatura_service(
                    purchase["fatura_id"], account["id"], 1, date.today().isoformat()
                )
                return True
            except ValueError:
                return False

        with ThreadPoolExecutor(max_workers=2) as executor:
            outcomes = [executor.submit(delete), executor.submit(pay)]
            deleted, paid = [future.result() for future in outcomes]

        self.assertNotEqual(deleted, paid)
        invoice = obter_fatura_service(purchase["fatura_id"], 1)
        if deleted:
            self.assertEqual(invoice["valor_total"], 0.0)
            self.assertEqual(invoice["valor_pago"], 0.0)
            self.assertEqual(listar_contas_formatadas(1)[0]["saldo_atual"], 1000.0)
        else:
            self.assertEqual(invoice["valor_total"], 100.0)
            self.assertEqual(invoice["valor_pago"], 100.0)
            self.assertEqual(listar_contas_formatadas(1)[0]["saldo_atual"], 900.0)

    def test_invoice_payment_and_purchase_are_serialized(self):
        account = criar_conta_service("Principal", "digital", Decimal("1000.00"), 1)
        category = criar_categoria_service("Mercado", 1)
        card = criar_cartao_service(1, "Cartao", Decimal("1000.00"), 20, 27)
        first = criar_compra_service(
            card["id"],
            1,
            Decimal("100.00"),
            "Compra inicial",
            category["id"],
            date.today().isoformat(),
        )
        barrier = threading.Barrier(2)

        def purchase() -> bool:
            barrier.wait(timeout=10)
            try:
                criar_compra_service(
                    card["id"],
                    1,
                    Decimal("50.00"),
                    "Compra concorrente",
                    category["id"],
                    date.today().isoformat(),
                )
                return True
            except ValueError:
                return False

        def pay() -> None:
            barrier.wait(timeout=10)
            pagar_fatura_service(
                first["fatura_id"], account["id"], 1, date.today().isoformat()
            )

        with ThreadPoolExecutor(max_workers=2) as executor:
            purchase_future = executor.submit(purchase)
            payment_future = executor.submit(pay)
            purchase_created = purchase_future.result()
            payment_future.result()

        invoice = obter_fatura_service(first["fatura_id"], 1)
        expected_total = 150.0 if purchase_created else 100.0
        self.assertEqual(invoice["valor_total"], expected_total)
        self.assertEqual(invoice["valor_pago"], expected_total)
        self.assertEqual(
            listar_contas_formatadas(1)[0]["saldo_atual"], 1000.0 - expected_total
        )

    def test_installments_created_as_paid_generate_income_exactly_once(self):
        sale = criar_venda_service(
            "Cliente",
            "servico",
            Decimal("100.00"),
            "Venda auditada",
            date.today().isoformat(),
            1,
        )
        adicionar_parcelas_para_venda(
            sale["id"],
            2,
            Decimal("50.00"),
            "pago",
            date.today().isoformat(),
            1,
        )

        summary = obter_resumo_financeiro(1)
        self.assertEqual(summary["entradas"], 100.0)
        conn = get_connection()
        count, total = conn.execute(
            "SELECT COUNT(*), SUM(valor) FROM transacoes "
            "WHERE usuario_id = ? AND tipo = 'entrada'",
            (1,),
        ).fetchone()
        conn.close()
        self.assertEqual(count, 2)
        self.assertEqual(total, Decimal("100.00"))


if __name__ == "__main__":
    unittest.main()
