# Sistema respuesta con IA Nahue

Plataforma web en **Next.js App Router + TypeScript + Tailwind CSS** para automatizar respuestas con IA (**Nahue**) mediante chat web y webhook de **WhatsApp Cloud API**.

## Funciones principales
- **Motor conversacional (`src/modules/ai/responder.ts`)**: usa **Google Gemini** (`GEMINI_API_KEY`) con contexto de conversación, base de conocimiento editable y respaldo inteligente por reglas.
- **Consola interactiva (`src/components/NahueConsole.tsx`)**: simulador de chat en vivo con depuración automática configurable, editor de FAQs/reglas/tono y monitor de actividad.
- **Webhook WhatsApp (`src/app/api/webhooks/whatsapp/route.ts`)**: listo para verificar y responder mensajes entrantes vía Meta Cloud API.

## Puesta en marcha
```bash
cp .env.example .env.local
npm install
npm run dev
```
