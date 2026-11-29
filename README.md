# FOLIO — Biblioteca digital personal

Aplicación web para organizar y leer una biblioteca personal de PDFs: subir documentos, leerlos en el navegador, subrayar, anotar, marcar páginas, tomar notas y organizarlo todo por autores, materias, carpetas y etiquetas.

## Funcionalidades

- **Biblioteca**: subida de PDFs con generación automática de portada, vista en cuadrícula o lista, carpetas y etiquetas.
- **Lector**: visor de PDF con subrayados, anotaciones y marcadores.
- **Autores y materias**: fichas con portada y etiquetas, asociadas a los documentos.
- **Notas**: notas organizadas en carpetas, con grafo de relaciones entre notas.
- **Grafo y estadísticas**: visualización de la biblioteca como grafo y panel de estadísticas de lectura.
- **Autenticación**: registro e inicio de sesión con JWT.

## Stack

| Capa          | Tecnologías                                                            |
| ------------- | ---------------------------------------------------------------------- |
| Frontend      | React 18, TypeScript, Vite, Tailwind CSS, Zustand, react-pdf, Recharts |
| Backend       | Python 3.11, FastAPI, SQLAlchemy 2, Alembic, pypdf, pdf2image          |
| Base de datos | PostgreSQL 16                                                          |
| Despliegue    | Docker Compose, Nginx                                                  |

## Estructura

```
personal_library/
├── backend/            API FastAPI
│   ├── app/
│   │   ├── models/     Modelos SQLAlchemy
│   │   ├── routers/    Endpoints (/api/...)
│   │   ├── schemas/    Esquemas Pydantic
│   │   └── services/   Lógica de negocio (PDFs, portadas, auth...)
│   ├── alembic/        Migraciones de base de datos
│   └── storage/        PDFs y portadas subidos (se crea al usar la app)
├── frontend/           SPA React + Vite (servida con Nginx en Docker)
└── docker-compose.yml  Postgres + backend + frontend
```

---

## Opción 1: correr todo con Docker (recomendado)

**Requisitos:** [Docker Desktop](https://www.docker.com/products/docker-desktop/) (incluye Docker Compose).

1. Clonar el repositorio:

   ```bash
   git clone https://github.com/pablogzbustamante/personal_digital_library.git
   cd personal_digital_library
   ```

2. Crear el archivo de entorno del backend a partir del ejemplo y cambiar `SECRET_KEY` por un valor propio:

   ```bash
   cp backend/.env.example backend/.env
   ```

   En Docker no hace falta tocar `DATABASE_URL`: `docker-compose.yml` la sobrescribe para apuntar al contenedor `db`.

3. Levantar los servicios:

   ```bash
   docker compose up --build -d
   ```

4. Crear las tablas de la base de datos (solo la primera vez, y cada vez que haya migraciones nuevas):

   ```bash
   docker compose exec backend alembic upgrade head
   ```

5. Abrir **http://localhost**, crear una cuenta e iniciar sesión.

| Servicio            | URL                         |
| ------------------- | --------------------------- |
| Aplicación web      | http://localhost            |
| API                 | http://localhost:8000       |
| Documentación API   | http://localhost:8000/docs  |
| PostgreSQL (host)   | `localhost:5433` (usuario/clave/BD: `folio`) |

Para detener los servicios: `docker compose down`. Para borrar también la base de datos: `docker compose down -v`.

> Si el puerto 80 ya está en uso en tu máquina, cambia `"80:80"` por, por ejemplo, `"8080:80"` en `docker-compose.yml` y entra a http://localhost:8080.

---

## Opción 2: desarrollo local (sin Docker para backend y frontend)

**Requisitos:** Python 3.11+, Node.js 20+, y PostgreSQL (lo más simple es levantar solo el contenedor de la base de datos con Docker).

### 1. Base de datos

```bash
docker compose up -d db
```

Esto expone Postgres en `localhost:5433`. Si prefieres una instalación propia de PostgreSQL, crea una base de datos y ajusta `DATABASE_URL` en `backend/.env`.

### 2. Backend

```bash
cd backend
cp .env.example .env          # y edita SECRET_KEY

python -m venv .venv
# Windows (PowerShell):  .venv\Scripts\Activate.ps1
# macOS / Linux:         source .venv/bin/activate

pip install -r requirements.txt
alembic upgrade head
uvicorn app.app:app --reload --port 8000
```

La API queda en http://localhost:8000 y la documentación interactiva en http://localhost:8000/docs.

> **Portadas de PDFs:** la generación de portadas usa `pdf2image`, que necesita **Poppler** instalado en el sistema. Sin Poppler la app funciona igual, pero los documentos se suben sin portada.
> - Windows: descargar [Poppler for Windows](https://github.com/oschwartz10612/poppler-windows/releases) y añadir su carpeta `bin` al `PATH`.
> - macOS: `brew install poppler`
> - Debian/Ubuntu: `sudo apt install poppler-utils`
>
> En Docker ya viene instalado.

### 3. Frontend

En otra terminal:

```bash
cd frontend
npm install
npm run dev
```

Abrir **http://localhost:5173**. Vite redirige `/api` y `/storage` al backend en `localhost:8000`.

Para generar la build de producción: `npm run build` (se genera en `frontend/dist`).

---

## Variables de entorno (`backend/.env`)

| Variable                      | Descripción                                   | Ejemplo                                              |
| ----------------------------- | --------------------------------------------- | ---------------------------------------------------- |
| `DATABASE_URL`                | Cadena de conexión a PostgreSQL               | `postgresql://folio:folio@localhost:5433/folio`      |
| `SECRET_KEY`                  | Clave para firmar los JWT (debe ser secreta)  | cualquier cadena larga y aleatoria                   |
| `ALGORITHM`                   | Algoritmo de firma del JWT                    | `HS256`                                              |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Duración de la sesión en minutos              | `1440` (24 h)                                        |

Para generar una `SECRET_KEY`:

```bash
python -c "import secrets; print(secrets.token_hex(32))"
```

## Migraciones

Las migraciones están en `backend/alembic/versions`. Con el backend configurado:

```bash
alembic upgrade head                           # aplicar todas
alembic revision --autogenerate -m "mensaje"   # crear una nueva tras cambiar los modelos
```

(En Docker, anteponer `docker compose exec backend`.)
