import { describe, expect, it } from "vitest";
import {
  buildKnowledgeFallbackReply,
  matchKnowledgeFaq,
} from "../src/modules/ai/responder";
import { getNahueState } from "../src/modules/ai/store";

describe("Sistema respuesta con IA Nahue", () => {
  it("encuentra respuestas en la base de conocimiento y mantiene continuidad en repreguntas", () => {
    const state = getNahueState();
    const matched = matchKnowledgeFaq("¿A qué hora están abiertos?", state.faqs);
    expect(matched?.id).toBe("faq-horarios");

    const followUp = buildKnowledgeFallbackReply({
      messages: [
        { role: "assistant", content: state.settings.greeting },
        { role: "user", content: "¿Cómo son los envíos?" },
        {
          role: "assistant",
          content: "Lucas, hacemos envíos en el día...",
        },
        { role: "user", content: "y cómo sigo el paquete?" },
      ],
      settings: state.settings,
      faqs: state.faqs,
      customerName: "Lucas",
    });

    expect(followUp.reply).not.toContain("¡Hola");
    expect(followUp.reply).toContain("Lucas,");
    expect(followUp.matchedFaqId).toBe("faq-envios");
  });

  it("deriva a atención humana cuando el cliente solicita hablar con una persona", () => {
    const state = getNahueState();
    const escalated = buildKnowledgeFallbackReply({
      messages: [{ role: "user", content: "Quiero hablar con un asesor humano" }],
      settings: state.settings,
      faqs: state.faqs,
      customerName: "Sofía",
    });

    expect(escalated.needsHuman).toBe(true);
    expect(escalated.reply).toContain(state.settings.escalationContact);
  });
});
