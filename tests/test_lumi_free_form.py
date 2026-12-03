"""Lumi round two: free-form proposals, saved cards, failed turns and the daily budget."""

import json
import os
import unittest
from datetime import date, timedelta
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.main import app
from backend.routers.lumi import get_lumi_orchestrator
from database.connection import get_connection
from services.categoria_service import criar_categoria_service
from services.civil_date import user_today
from services.conta_service import criar_conta_service
from services.lumi_action_proposal_service import criar_proposta_estruturada
from services.lumi_orchestrator import LumiOrchestrator, instrucoes_lumi
from services.lumi_provider import LumiModelResponse, LumiProviderTimeoutError, LumiToolCall, LumiUsage
from services.lumi_tool_service import listar_definicoes_tools_lumi
from services.lumi_usage_service import registrar_uso, tokens_usados
from tests.auth_support import authenticate_existing_user
from tests.db_support import remove_test_database, reset_test_database


ENV = {
    "LUMI_PUBLIC_ENABLED": "true",
    "LUMI_ROLLOUT_MODE": "all",
    "LUMI_ACTION_PROPOSALS_ENABLED": "true",
    "LUMI_ACTION_CONFIRMATION_TTL_SECONDS": "600",
    "LUMI_DAILY_TOKEN_BUDGET": "5000",
}


def draft_call(arguments, call_id="draft-1"):
    payload = json.dumps(arguments)
    return LumiModelResponse(
        tool_calls=(LumiToolCall(call_id, "draft_transaction_proposal", payload),),
        continuation_items=({"type": "function_call", "call_id": call_id, "name": "draft_transaction_proposal", "arguments": payload},),
        usage=LumiUsage(400, 40, 440),
    )


class ScriptedProvider:
    model_name = "fake-lumi"
    provider_name = "fake"

    def __init__(self, responses):
        self.responses = list(responses)
        self.requests = []

    def create_response(self, **kwargs):
        self.requests.append(kwargs)
        response = self.responses.pop(0)
        if isinstance(response, Exception):
            raise response
        return response


class LumiFreeFormTests(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, ENV)
        self.env.start()
        reset_test_database()
        conn = get_connection()
        try:
            conn.execute("INSERT INTO usuarios (id, usuario, email, senha) VALUES (1, 'Ana', 'ana-free@example.com', 'hash')")
            conn.execute("INSERT INTO usuarios (id, usuario, email, senha) VALUES (2, 'Beto', 'beto-free@example.com', 'hash')")
            conn.commit()
        finally:
            conn.close()
        self.account = criar_conta_service("Nubank", "digital", 0, 1)
        criar_conta_service("Conta Secreta B", "digital", 0, 2)
        criar_categoria_service("Mercado", 1)
        criar_categoria_service("Lazer", 1)
        self.client = TestClient(app)
        authenticate_existing_user(self.client, 1)
        self.headers = {"X-CSRF-Token": "csrf-token-for-tests"}
        self.yesterday = (user_today(1) - timedelta(days=1)).isoformat()

    def tearDown(self):
        self.client.close()
        app.dependency_overrides.clear()
        remove_test_database()
        self.env.stop()

    def _use(self, provider):
        app.dependency_overrides[get_lumi_orchestrator] = lambda: LumiOrchestrator(provider)

    def _conversation(self):
        return self.client.post("/api/lumi/conversations", headers=self.headers, json={}).json()["id"]

    def _count(self, sql, params=()):
        conn = get_connection()
        try:
            return conn.execute(sql, params).fetchone()[0]
        finally:
            conn.close()

    def test_builder_resolves_names_defaults_the_account_and_never_matches_other_users(self):
        decision, note = criar_proposta_estruturada(1, {"acao": "criar_despesa", "valor": "50", "descricao": "Mercado", "categoria": "mercado", "data": self.yesterday})
        self.assertEqual(note["status"], "ready")
        self.assertIsNotNone(decision.confirmation)
        self.assertEqual(decision.payload["account"]["name"], "Nubank", "conta única vira a padrão")
        self.assertEqual(decision.payload["category"]["name"], "Mercado")
        self.assertEqual(decision.payload["amount"], "50.00")

        foreign, note = criar_proposta_estruturada(1, {"acao": "criar_despesa", "valor": "50", "descricao": "X", "categoria": "Mercado", "conta": "Conta Secreta B"})
        self.assertIsNone(foreign.confirmation)
        self.assertEqual(note["status"], "needs_info")
        self.assertNotIn("Conta Secreta B", json.dumps(note, ensure_ascii=False))
        self.assertIn("Nubank", note["options"]["accounts"])

        missing, note = criar_proposta_estruturada(1, {"acao": "criar_despesa", "valor": "50", "descricao": "Cinema"})
        self.assertIsNone(missing.confirmation)
        self.assertIn("categoria", note["missing_fields"])
        self.assertEqual(self._count("SELECT COUNT(*) FROM transacoes"), 0)

    def test_tools_and_instructions_follow_the_proposal_flag(self):
        self.assertNotIn("draft_transaction_proposal", [tool["name"] for tool in listar_definicoes_tools_lumi()])
        self.assertIn("draft_transaction_proposal", [tool["name"] for tool in listar_definicoes_tools_lumi(include_actions=True)])
        self.assertIn("somente leitura", instrucoes_lumi(actions_enabled=False))
        self.assertNotIn("somente leitura", instrucoes_lumi(actions_enabled=True))

    def test_free_text_becomes_a_card_that_survives_reopening_without_the_token(self):
        provider = ScriptedProvider([
            draft_call({"acao": "criar_despesa", "valor": "50.00", "descricao": "Mercado", "categoria": "Mercado", "data": self.yesterday}),
            LumiModelResponse(text="Preparei a proposta para você revisar.", usage=LumiUsage(100, 10, 110)),
        ])
        self._use(provider)
        conversation = self._conversation()
        response = self.client.post("/api/lumi/message", headers=self.headers, json={"message": "gastei 50 no mercado ontem", "conversation_id": conversation})
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(body["type"], "action_proposal")
        self.assertEqual(body["payload"]["date"], self.yesterday)
        token = body["confirmation"]["confirmation_id"]
        self.assertEqual(self._count("SELECT COUNT(*) FROM transacoes"), 0, "nada é registrado sem confirmação")
        self.assertIn("draft_transaction_proposal", [tool["name"] for tool in provider.requests[0]["tools"]])
        self.assertEqual(tokens_usados(1, user_today(1)), 550)

        reopened = self.client.get(f"/api/lumi/conversations/{conversation}").json()["messages"]
        self.assertEqual([message["role"] for message in reopened], ["user", "assistant"])
        card = reopened[1]["proposal"]
        self.assertEqual(card["status"], "pending")
        self.assertEqual(card["payload"]["amount"], "50.00")
        self.assertNotIn(token, json.dumps(reopened))
        self.assertNotIn("token_hash", card)

        cancelled = self.client.post("/api/lumi/actions/cancel", headers=self.headers, json={"confirmation_id": token})
        self.assertEqual(cancelled.status_code, 200, cancelled.text)
        reopened = self.client.get(f"/api/lumi/conversations/{conversation}").json()["messages"]
        self.assertEqual(reopened[1]["proposal"]["status"], "cancelled")

    def test_limits_run_before_saving_and_failures_stay_out_of_the_context(self):
        self._use(ScriptedProvider([LumiProviderTimeoutError("lenta")]))
        conversation = self._conversation()
        failed = self.client.post("/api/lumi/message", headers=self.headers, json={"message": "quanto gastei?", "conversation_id": conversation})
        self.assertEqual(failed.status_code, 504, failed.text)
        messages = self.client.get(f"/api/lumi/conversations/{conversation}").json()["messages"]
        self.assertEqual([(m["role"], m["status"]) for m in messages], [("user", "failed")])

        registrar_uso(1, user_today(1), 4000, 1000)
        self._use(ScriptedProvider([]))
        refused = self.client.post("/api/lumi/message", headers=self.headers, json={"message": "e agora?", "conversation_id": conversation})
        self.assertEqual(refused.status_code, 429, refused.text)
        self.assertIn("limite diário", refused.json()["detail"])
        self.assertGreaterEqual(int(refused.headers["retry-after"]), 60)
        messages = self.client.get(f"/api/lumi/conversations/{conversation}").json()["messages"]
        self.assertEqual(len(messages), 1, "pedido recusado pelo limite não deixa mensagem órfã")


if __name__ == "__main__":
    unittest.main()
