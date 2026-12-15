# `@jaalorsa/j5-transcribe`

Aplicación web para transcribir reuniones en video o audio, aclarar las voces reduciendo el ruido de fondo, identificar a cada participante por separado y navegar por el minuto y segundo exacto (`MM:SS` / `HH:MM:SS`) de cada intervención.

Construida en **TypeScript** con **Arquitectura Hexagonal (Puertos y Adaptadores)**, procesamiento asíncrono persistente y compatibilidad con servidores de IA bajo el estándar **OpenAI** (como **oMLX** en local/LAN u OpenAI en la nube).

---

## Prerrequisitos

Antes de instalar y ejecutar la aplicación, asegúrate de contar con:

1. **Node.js 22.5 o superior**
   - Requerido para el soporte nativo de `node:sqlite` (base de datos local persistente sin necesidad de instalar motores externos) y streaming de archivos con `openAsBlob`.
   - Verifica tu versión con:
     ```bash
     node -v
     ```
2. **pnpm** (gestor de paquetes del workspace)
   ```bash
   pnpm -v
   ```
3. **FFmpeg y FFprobe** instalados en el equipo donde corre el servidor de la aplicación
   - Se utilizan para leer cualquier formato de video/audio (`.mp4`, `.mkv`, `.mov`, `.webm`, `.mp3`, `.m4a`, `.wav`, `.ogg`, `.flac`), extraer la pista de voz, limpiar ruido de fondo y dividir grabaciones muy largas en pausas naturales.
   - Instalación rápida:
     - **Ubuntu / Debian:** `sudo apt update && sudo apt install ffmpeg`
     - **macOS (Homebrew):** `brew install ffmpeg`
     - **Windows (Winget):** `winget install Gyan.FFmpeg`
   - Verifica que estén disponibles:
     ```bash
     ffmpeg -version && ffprobe -version
     ```
4. **Servidor de IA compatible con OpenAI** (local/LAN como **oMLX** o proveedor en la nube como OpenAI)
   - Debe exponer `/v1/audio/transcriptions` (y opcionalmente `/v1/chat/completions` para sugerir nombres de participantes).

### Modelos recomendados (entorno `oMLX` / Apple Silicon)

| Capacidad | Modelo recomendado | Alternativas | Notas |
| :--- | :--- | :--- | :--- |
| **Transcripción + separación de voces (`diarized_json`)** | `mlx-community/VibeVoice-ASR-8bit` (~9.5 GB) | `mlx-community/VibeVoice-ASR-4bit` (~5.8 GB) o `gpt-4o-transcribe-diarize` (OpenAI Cloud) | `8bit` ofrece mejor fidelidad en español que `4bit`. |
| **Transcripción de respaldo (sin separación de voces)** | `whisper-large-v3-turbo` (~1.7 GB) | `mlx-community/cohere-transcribe-2.0-8bit` (~2.4 GB), `Qwen3-ASR-1.7B-8bit` | Se usa automáticamente si el modelo diarizado principal no está disponible. |
| **Sugerencia de nombres por contexto (opcional)** | `Qwen3.5-9B-MLX-4bit` (~6.2 GB) | `gemma-4-E4B-it-qat-8bit` (~9.3 GB) | Lee el diálogo para sugerir nombres reales si los participantes se mencionan entre sí. |
| **Limpieza de ruido** | Filtro vocal local integrado (automático) | Modelo STS en `/v1/audio/process` (si el servidor lo expone en raíz) | No requiere descargar modelos extra para funcionar. |

---

## Instalación y Configuración

1. **Instalar dependencias desde la raíz del workspace:**
   ```bash
   pnpm install
   ```

2. **Crear el archivo de variables de entorno:**
   ```bash
   cd j5-transcribe
   cp .env.example .env
   ```

3. **Configurar `.env` según tu servidor de IA:**
   ```dotenv
   PORT=3500
   HOST=0.0.0.0
   DATA_DIR=./data

   # URL del servidor compatible con OpenAI (local, LAN o nube)
   AI_BASE_URL=http://mac-mini-de-jaime.local:8000/v1
   # Si lo dejas vacío, leerá automáticamente MAC_LLM_API_KEY del entorno del sistema
   AI_API_KEY=

   # Modelos activos
   AI_TRANSCRIBE_MODEL=VibeVoice-ASR-4bit
   AI_TRANSCRIBE_FALLBACK_MODEL=whisper-large-v3-turbo
   AI_ACTOR_LLM_MODEL=Qwen3.5-9B-MLX-4bit
   AI_ENABLE_ACTOR_NAME_INFERENCE=true
   ```

4. **Ejecutar la aplicación:**
   - **Modo desarrollo** (API en `:3500` + Interfaz en `:5173`):
     ```bash
     pnpm --filter @jaalorsa/j5-transcribe dev
     ```
     Abre `http://localhost:5173` en tu navegador.
   - **Modo producción** (un solo servidor unificado en `:3500`, accesible desde cualquier navegador en tu red local sin instalar `.exe`):
     ```bash
     pnpm --filter @jaalorsa/j5-transcribe build
     pnpm --filter @jaalorsa/j5-transcribe start
     ```
     Abre `http://localhost:3500` (o `http://<IP-de-tu-equipo>:3500` desde otro dispositivo en la red).

---

## Manual de Usuario

### 1. Verificar el estado del Asistente de IA
En la esquina superior derecha verás un indicador (**Asistente de IA listo** / **Sin conexión con IA**). Haz clic sobre él para desplegar el resumen de capacidades activas y volver a comprobar la conexión cuando cambies modelos en tu servidor.

### 2. Subir una grabación (video o audio)
1. En la pantalla principal, arrastra tu archivo a la zona de carga o haz clic para seleccionarlo desde tu equipo (soporta videos `.mp4`, `.mkv`, `.mov`, `.webm` y audios `.mp3`, `.m4a`, `.wav`, `.ogg`, `.flac` sin límite arbitrario de tamaño).
2. Selecciona el **Idioma de la reunión** (`Español`, `Inglés` o `Detectar automáticamente`).
3. Elige la **Claridad de voz**:
   - **Limpieza automática (recomendado):** reduce ruido de fondo y nivela el volumen de las voces.
   - **Limpieza estándar rápida:** aplica el filtro vocal local directamente.
   - **Mantener audio original:** procesa sin modificar el sonido.
4. Haz clic en **Comenzar transcripción**. El archivo se sube por streaming y se procesa en segundo plano mostrando el avance paso a paso.

### 3. Explorar el Estudio de Transcripción
Al finalizar el procesamiento, se abrirá el estudio dividido en dos áreas:

- **Reproductor sincronizado (panel izquierdo):**
  - Alterna en cualquier momento entre **Video/Audio original** y **Voces claras** manteniendo exactamente el mismo segundo de reproducción.
- **Participantes y mapa de minutos (panel izquierdo):**
  - Cada persona aparece con su color, tiempo total hablado, porcentaje de participación y una **barra horizontal con sus intervalos de intervención**.
  - **Saltar al momento exacto:** haz clic en cualquier bloque de color en la barra para ir directo a ese minuto y segundo.
  - **Filtrar por persona:** haz clic sobre el avatar o nombre de uno o varios participantes para ver solo sus intervenciones.
  - **Renombrar participantes:** pulsa **Editar** junto a `Actor 1`, escribe su nombre real y guarda. Si la IA detectó un nombre en la conversación, verás el botón **Usar nombre** para aplicarlo en un clic.
  - **Unir voces duplicadas:** si una misma persona apareció dividida en dos voces, pulsa **Unir voces**, elige cuál unir dentro de cuál y confirma; los tiempos y porcentajes se recalcularán automáticamente.
- **Transcripción completa (panel derecho):**
  - Cada intervención muestra el participante, la marca clicable **`MM:SS – MM:SS`** y el texto completo.
  - Usa el buscador para encontrar palabras o nombres, y los campos **Desde** / **Hasta** (`MM:SS`) para enfocarte en un tramo específico de la reunión.
  - Mientras reproduces el video o audio, la intervención activa se resalta automáticamente.

### 4. Descargar la transcripción
En la barra superior del estudio puedes descargar el resultado en:
- **Documento (`.md`)**: incluye tabla de participación por persona y transcripción con marcas de tiempo.
- **Texto (`.txt`)**: formato plano `[MM:SS - MM:SS] Participante: texto`.
- **Subtítulos (`.srt`)**: listo para importar en editores o reproductores de video.
- **JSON (`.json`)**: datos estructurados con participantes, segundos exactos y turnos.

### 5. Historial persistente y eliminación segura
- Todas las grabaciones, audios aclarados y transcripciones se guardan de forma persistente en la base de datos local SQLite (`data/j5-transcribe.sqlite`) y en la carpeta `data/jobs/`. Sobreviven reinicios del servidor y del navegador.
- Para borrar una grabación y liberar espacio en disco, haz clic en **Eliminar** en su tarjeta y confirma en **Sí, eliminar**.

---

## Comandos de Desarrollo y Pruebas

```bash
pnpm --filter @jaalorsa/j5-transcribe typecheck # Verificación estricta TypeScript (Frontend + Backend)
pnpm --filter @jaalorsa/j5-transcribe test      # Pruebas unitarias e integración (Vitest)
pnpm --filter @jaalorsa/j5-transcribe build     # Compilación de producción (Vite + esbuild)
```

---

## Arquitectura

El backend sigue **Arquitectura Hexagonal estricta**:
- `src/backend/domain/`: puertos funcionales (`interface`), servicios puros (formateo `MM:SS`, reconciliación de actores en grabaciones largas, métricas y exportación) y tipos de negocio sin dependencias externas.
- `src/backend/application/`: casos de uso puros que orquestan el pipeline asíncrono.
- `src/backend/infrastructure/`: adaptadores intercambiables (`FFmpeg`, cliente OpenAI-compatible, repositorio `node:sqlite`, cola FIFO y servidor `Express 5`) cableados en `src/backend/infrastructure/config/container.config.ts`.

---

## Licencia

Este proyecto está distribuido bajo la **Licencia MIT**. Consulta el archivo [LICENSE](./LICENSE) para más detalles.
