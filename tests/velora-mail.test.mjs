import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  brandedSender,
  dateOnlyISO,
  formatDateBR,
  formatCompetence,
  vacationEmail,
  renderVeloraMail,
} from "../lib/emails/velora-mail.mjs";
import { renderAuthEmail } from "../lib/emails/central-auth.js";
import { reminderEmail } from "../lib/emails/calendar-reminder.js";
import { sendCentralTeamInvite } from "../lib/emails/team-invite.js";
import { notifyLeaderDecision } from "../lib/emails/rh-decision.js";

test("datas SQL DATE e Date preservam dia e ano em português", () => {
  assert.equal(dateOnlyISO(new Date("2027-01-04T00:00:00Z")), "2027-01-04");
  assert.equal(formatDateBR(new Date("2027-01-04T00:00:00Z")), "04/01/2027");
  assert.equal(formatDateBR("2027-01-23"), "23/01/2027");
  assert.equal(dateOnlyISO("2027-02-30"), null);
  assert.equal(dateOnlyISO("2027-13-01"), null);
  assert.equal(dateOnlyISO(null), null);
  assert.equal(formatCompetence("2026-12"), "12/2026");
});

test("nome de remetente atualizado sem alterar endereço verificado", () => {
  assert.equal(
    brandedSender("26fit Central Comercial <notifica@example.com>"),
    "Velora One <notifica@example.com>",
  );
  assert.equal(brandedSender("notifica@example.com"), "Velora One <notifica@example.com>");
  assert.equal(brandedSender("name\r\nBcc: x@example.com"), "");
  assert.equal(brandedSender("invalid"), "");
});

test("todos os estados de férias, datas, links, HTML seguro e fallback texto", () => {
  for (const [event, label, color] of [
    ["submitted", "Em análise", "#8B480A"],
    ["approved", "Aprovada", "#17633C"],
    ["rejected", "Recusada", "#A3272C"],
  ]) {
    const mail = vacationEmail({
      event,
      unit: "Unidade <teste>",
      employee: "<script>alert(1)</script>",
      start: new Date("2027-01-04T00:00:00Z"),
      end: "2027-01-23",
      reason: "Rever & ajustar",
    });
    assert.match(mail.subject, /^Velora One \| RH/);
    assert.ok(mail.html.includes(label));
    assert.ok(mail.html.includes(color));
    assert.ok(mail.html.includes("04/01/2027 até 23/01/2027"));
    assert.ok(mail.html.includes("&lt;script&gt;"));
    assert.ok(!mail.html.includes("<script>"));
    assert.ok(mail.html.includes("Rever &amp; ajustar"));
    assert.ok(mail.html.includes("https://veloraone.com.br/rh"));
    assert.ok(mail.html.includes("https://veloraone.com.br/velora-one-email-symbol.png"));
    assert.ok(mail.text.includes("04/01/2027 até 23/01/2027"));
    assert.ok(!mail.html.includes("centralcomercial-eta"));
    assert.ok(mail.html.includes("prefers-color-scheme:dark"));
  }
  assert.deepEqual(
    [
      ...readFileSync(new URL("../public/velora-one-email-symbol.png", import.meta.url)).subarray(
        0,
        8,
      ),
    ],
    [137, 80, 78, 71, 13, 10, 26, 10],
  );
});

test("OTP e links de autenticação conservam códigos, destino e validações", () => {
  const code = renderAuthEmail({ kind: "email-verification", code: "123456", name: "<Teste>" });
  assert.ok(code.html.includes("123456"));
  assert.ok(code.text.includes("123456"));
  assert.ok(code.html.includes("&lt;Teste&gt;"));
  assert.throws(() => renderAuthEmail({ code: "invalido" }));
  assert.throws(() => renderAuthEmail({ url: "http://example.com" }));
  assert.throws(() => renderAuthEmail({ url: "https://user:password@example.com" }));
  const url = "https://example.com/verify?token=example&next=abc";
  const link = renderAuthEmail({ kind: "forget-password", url });
  assert.ok(link.html.includes("token=example&amp;next=abc"));
  assert.ok(link.text.includes(url));
  assert.match(link.subject, /Velora One/);
  assert.throws(() => renderVeloraMail({ title: "Teste", actionUrl: "javascript:alert(1)" }));
});

test("lembrete de calendário usa horário de Brasília e link da plataforma", () => {
  const mail = reminderEmail({
    title: "Reunião de teste",
    kind: "reuniao",
    startsAt: "2027-01-05T15:00:00Z",
    unitName: "Unidade de teste",
    when: "amanha",
  });
  assert.match(mail.text, /12:00/);
  assert.match(mail.text, /janeiro de 2027/);
  assert.ok(mail.html.includes("https://veloraone.com.br/comercial?section=calendar"));
});

test("envios simulados localmente: convite e decisão preservam destinatário e payload", async (t) => {
  const previousKey = process.env.RESEND_API_KEY;
  const previousFrom = process.env.AUTH_EMAIL_FROM;
  process.env.RESEND_API_KEY = "test-not-a-real-key";
  process.env.AUTH_EMAIL_FROM = "Antigo <notifica@example.com>";
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, req) => {
    calls.push({ url, req, body: JSON.parse(req.body) });
    return new Response(JSON.stringify({ id: "fake-id" }), { status: 200 });
  });
  try {
    const invite = {
      email: "teste@example.com",
      name: "Teste",
      role: "lider",
      url: "https://veloraone.com.br/convite/" + "a".repeat(32),
      tokenHash: "test-hash",
    };
    assert.deepEqual(await sendCentralTeamInvite(invite), { status: "accepted" });
    assert.deepEqual(
      await sendCentralTeamInvite({
        ...invite,
        url: "https://veloraone.com.br.evil.example/convite/" + "a".repeat(32),
      }),
      { status: "invalid_link" },
    );
    assert.equal(
      await notifyLeaderDecision({
        email: invite.email,
        title: "Atestado",
        unit: "Unidade de teste",
        person: "Pessoa de teste",
        status: "approved",
      }),
      "sent",
    );
    assert.equal(calls.length, 2);
    for (const { body } of calls) {
      assert.deepEqual(body.to, [invite.email]);
      assert.equal(body.from, "Velora One <notifica@example.com>");
      assert.match(body.subject, /Velora One/);
      assert.ok(body.text && body.html);
    }
    assert.ok(calls[0].req.headers["Idempotency-Key"].startsWith("26fit-team-"));
    assert.ok(calls[0].body.html.includes(invite.url));
  } finally {
    if (previousKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previousKey;
    if (previousFrom === undefined) delete process.env.AUTH_EMAIL_FROM;
    else process.env.AUTH_EMAIL_FROM = previousFrom;
  }
});
