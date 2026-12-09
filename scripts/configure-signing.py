"""Configura la firma de release en android/app/build.gradle tras `expo prebuild`.

Las rutas y contraseñas se leen de variables de entorno que el workflow
rellena desde el secret TRACKLY_SECRETS. Aquí no hay ningún valor real.
"""
import re
import sys

path = "android/app/build.gradle"
src = open(path, encoding="utf-8").read()

release_cfg = """
        release {
            storeFile file(System.getenv("TRACKLY_KEYSTORE_PATH"))
            storePassword System.getenv("KEYSTORE_PASSWORD")
            keyAlias System.getenv("KEY_ALIAS")
            keyPassword System.getenv("KEY_PASSWORD")
        }"""

# 1) Añadir signingConfigs.release justo después del bloque debug
m = re.search(r"signingConfigs\s*\{\s*debug\s*\{[^}]*\}", src)
if not m:
    sys.exit("No se encontró signingConfigs.debug en build.gradle")
src = src[: m.end()] + release_cfg + src[m.end():]

# 2) Usarlo en buildTypes.release
m = re.search(r"(buildTypes\s*\{.*?release\s*\{)(.*?)(signingConfig\s+signingConfigs\.debug)", src, re.S)
if not m:
    sys.exit("No se encontró la firma del buildType release")
src = src[: m.start(3)] + "signingConfig signingConfigs.release" + src[m.end(3):]

open(path, "w", encoding="utf-8").write(src)
print("Firma de release configurada")
