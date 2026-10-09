# Instalar Punto U en Android

## Archivo que debes pasar al celular

```text
PuntoU-debug.apk
```

Ruta en esta PC:

```text
C:\Users\bruni\OneDrive\Desktop\Programming Brunich\Punto U\PuntoU-debug.apk
```

## Cómo instalarlo

1. Pasa `PuntoU-debug.apk` al celular por cable USB, Google Drive, WhatsApp/Telegram o correo.
2. En el celular, abre el archivo APK.
3. Si Android bloquea la instalación, activa `Instalar apps desconocidas` para la app desde donde abriste el APK.
4. Instala y abre `Punto U`.

## Importante

Este APK es de prueba/debug. Funciona para probar en tu celular, pero para publicar formalmente en Play Store o entregar una versión final se debe generar un APK/AAB firmado.

## Supabase

Mientras `VITE_SUPABASE_ANON_KEY` esté vacío, cada celular guarda datos locales separados. Para que todos compartan usuarios, misiones, comentarios y chat, falta poner la anon key del proyecto Supabase:

```text
https://wugsixqhygqvamgywymn.supabase.co
```
