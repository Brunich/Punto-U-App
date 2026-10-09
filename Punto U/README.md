# Punto U

Proyecto React/Vite de Punto U, preparado para web, Vercel y Android con Capacitor.

## Correr local

```bash
npm install
npm run dev
```

## Supabase

El proyecto está apuntado a:

```text
https://wugsixqhygqvamgywymn.supabase.co
```

Para una instalación nueva, coloca la anon key pública en `.env` (no se sube a Git):

```text
VITE_SUPABASE_ANON_KEY=...
```

La publicación actual ya tiene las variables configuradas. Para otro proyecto de Vercel, agrega esa misma variable:

```bash
vercel env add VITE_SUPABASE_ANON_KEY production
vercel env add VITE_SUPABASE_ANON_KEY development
```

O usa el script interactivo:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/configure-supabase-key.ps1
```

El archivo `supabase-schema.sql` es una migración segura: crea lo que falte y agrega columnas nuevas sin borrar datos existentes.

## Android

```bash
npm run android:sync
npm run android:apk
npm run android:open
```

Herramientas instaladas en esta PC:

```text
JAVA_HOME=C:\Users\bruni\AndroidDev\jdk
ANDROID_HOME=C:\Users\bruni\AndroidDev\Sdk
```

APK debug generado:

```text
android\app\build\outputs\apk\debug\app-debug.apk
PuntoU-debug.apk
```

Ese APK sirve para pruebas. Para publicación formal se necesita generar una firma/release.

## Vercel

El proyecto local está enlazado con Vercel:

```text
prj_ACy00tl02Kq4zdYIzuEokEzA12jJ
```

La integración de GitHub usa `Brunich/Punto-U-App`, rama `Courses`, con directorio raíz `Punto U`, framework Vite, comando `npm run build` y salida `dist`. Publica desde el clon de ese repositorio:

```bash
git push origin Courses
```

## Recuperación del 09-10-2026

- Supabase estaba `INACTIVE`; se solicitó su restauración. Las consultas a usuarios y misiones vuelven a responder HTTP 200 y las cinco tablas conservan datos.
- Vercel servía 404 tras publicar el repositorio desde su raíz, con archivos esenciales vacíos en `Punto U`. Se publicó la copia local verificada en https://punto-u-app.vercel.app y se corrigió el directorio de compilación.
- Validación: compilación Vite correcta, web HTTP 200, pantalla de acceso visible y consultas SQL/API correctas. La copia para GitHub también compiló desde una instalación limpia (`npm ci` y `npm run build`).
- Si Supabase vuelve a pausarse, restaurar el proyecto `wugsixqhygqvamgywymn` desde su panel; no se añadieron tareas de actividad artificial ni se cambiaron planes de pago.
