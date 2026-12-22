# Sistema respuesta con IA Nahue

Plataforma web en **Next.js App Router + TypeScript + Tailwind CSS** para automatizar respuestas con IA (**Nahue**) mediante chat web, **Modo Administrador para Nahuel** (texto y audio con confirmación previa e historial reversible) y webhook de **WhatsApp Cloud API**.

## Flujo del Modo Administrador
1. **Validación del número de Nahuel**: el sistema verifica si el teléfono remitente pertenece a `NAHUE_ADMIN_PHONES` o a los números configurados en `settings.adminPhones` (soportando variantes de formato argentino `+54 9 ...`).
2. **Comandos o lenguaje natural (texto o audio)**: Nahuel puede escribir comandos (`/estado`, `/historial`, `/ayuda`, `/revertir`) o hablar en lenguaje natural por texto o nota de voz (transcripción automática vía **Gemini** u **OpenAI Whisper**).
3. **Resumen y confirmación previa**: antes de aplicar cualquier cambio, el bot muestra el resumen exacto y pide confirmación (**SÍ** / **NO**).
4. **Guardado inmediato en base de datos**: al confirmar, se persiste en `data/nahue-db.json` y la siguiente consulta de clientes ya responde con los precios, stock, horarios o reglas actualizados.
5. **Historial y reversión**: cada cambio confirmado queda registrado con código (`REV-001`, `REV-002`, ...) y snapshot previo para revertir desde WhatsApp/chat (`"Revertí el último cambio"`) o con un clic desde el panel web.

## Arquitectura principal
- `src/modules/ai/store.ts`: persistencia en JSON (`data/nahue-db.json`), validación de números autorizados, acciones pendientes, catálogo, FAQs, clientes pausados e historial con snapshots reversibles.
- `src/modules/ai/adminAgent.ts`: interpretación determinística + LLM (Gemini/OpenAI), resumen de cambios, flujo de confirmación `SÍ/NO` y reversión.
- `src/modules/ai/llm.ts`: clientes de texto y transcripción de audio para **Google Gemini** y **OpenAI**.
- `src/modules/ai/responder.ts`: motor de atención a clientes que consulta catálogo, horarios y FAQs vigentes.
- `src/app/api/admin-chat/route.ts`: validación de número (`GET`) y envío de texto o audio (`POST`) para el Modo Administrador web.
- `src/app/api/webhooks/whatsapp/route.ts`: enrutamiento automático por WhatsApp Cloud API entre Modo Administrador (Nahuel) y atención de clientes (incluye descarga y transcripción de audios).
- `src/components/NahueConsole.tsx`: consola interactiva con pestañas de **Modo Admin (Nahuel)**, **Chat Cliente**, **Catálogo y Base**, e **Historial & WhatsApp**.

## Puesta en marcha
```bash
cp .env.example .env.local
npm install
npm run dev
```

## Validación
```bash
npm run typecheck
npm run lint
npm test
npm run build
```
