# Punto U

[Portafolio de Bruno Salas](https://bruno-portfolio-azure.vercel.app)

App de favores entre estudiantes de Ciudad Universitaria (UANL): publicas una misión, alguien la acepta, se ponen de acuerdo por chat y quien ayuda gana puntos. Web en React y Vite, con versión de Android por Capacitor.

- Demo: https://punto-u-app.vercel.app
- Acceso con correo universitario: https://punto-u-app.vercel.app/acceso

*A favour-swapping app for university students: post a task on the campus map, someone takes it, you chat and they earn points. React, Vite, Supabase and Capacitor. The demo runs without a backend.*

## Correr en local

```bash
npm install
npm run dev -- --mode demo --port 5261 --strictPort
```

La demo no usa base de datos: los cambios se guardan en el navegador y se puede alternar entre dos perfiles, Ana y Luis. Con ella abierta, `node scripts/test-demo.mjs` recorre publicación, chat y cierre en Edge.

Para el acceso por correo, `npm run dev -- --port 5263 --strictPort`.

`npm run build:web` genera las dos cosas: la demo en la raíz y el acceso en `/acceso/`.

## Icono de inicio

En Chrome para Android, abre la demo o el acceso por correo y elige «Añadir a pantalla de inicio». Cada entrada conserva su ruta gracias a las rutas relativas de `public/punto-u.webmanifest`. Si un acceso anterior mantiene la imagen vieja, retira solo el acceso directo y créalo de nuevo.

El original está en `public/icons/punto-u-v2.svg`. La imagen adaptable de Android conserva el fondo hasta el borde para que el sistema pueda recortarla. Se revisaron los tamaños de ambas entradas y los recortes en navegador. Falta comprobar la instalación en un teléfono físico.

## Supabase

Copia `.env.example` a `.env` con la URL y la clave pública del proyecto. Nunca la clave de servicio.

1. En una instalación nueva, ejecuta `supabase-schema.sql` y luego `supabase-auth.sql`. Si el esquema ya existe, sólo el segundo, y antes una copia: cambia los permisos de las tablas.
2. Punto U 2 ya usa confirmación por correo, códigos de ocho dígitos y `public.pu_before_signup` para altas de `@uanl.edu.mx`. El dominio no acredita inscripción vigente. Las dos plantillas usan `email-code.html` con `{{ .Token }}`. Revisa los cambios en `supabase/config.toml` con `supabase config diff` antes de aplicarlos.
3. Para enviar códigos a estudiantes fuera del equipo, configura [SMTP](https://supabase.com/docs/guides/auth/auth-smtp) en el panel. Mantén las credenciales fuera del repositorio.

`scripts/test-auth.sql` es para una base local de pruebas.

## Android

```bash
npm run android:add
npm run android:sync
npm run android:apk
```

Necesita `JAVA_HOME` y `ANDROID_HOME`. El APK que sale es de pruebas, sin firma de tienda. Pasos para el celular en `INSTALAR_ANDROID.md`.

## Falta

El formulario publicado pasó las pruebas a 320, 390 y 1366 px. Falta verificar la entrega de códigos, el alta y el reingreso con dos cuentas reales y probar el teclado y los gestos en Android físico.

Mapa: [OpenStreetMap](https://www.openstreetmap.org/copyright).
