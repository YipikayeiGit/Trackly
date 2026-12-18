#!/usr/bin/env bash
# Se ejecuta dentro del emulador (android-emulator-runner). $1 = es | en
set -u
L="$1"
OUT="$PWD/out/$L"; mkdir -p "$OUT/shots"
cd "$OUT"
adb shell wm size 1080x1920
adb shell wm density 420
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
adb install -r "$GITHUB_WORKSPACE/trackly.apk"
if [ "$L" = en ]; then
  V=(-e TAB_PROFILE=Profile -e "CTA_ACCOUNT=Create an account so you don't lose your lists" -e "HAVE_ACCOUNT=Already have an account? Login" -e LBL_EMAIL=Email -e LBL_PASSWORD=Password -e LOGIN=Login)
else
  V=(-e TAB_PROFILE=Perfil -e "CTA_ACCOUNT=Crear cuenta para no perder tus listas" -e "HAVE_ACCOUNT=¿Ya tienes cuenta? Inicia Sesión" -e "LBL_EMAIL=Correo electrónico" -e "LBL_PASSWORD=Contraseña" -e "LOGIN=Iniciar sesión")
fi
"$HOME/.maestro/bin/maestro" test "${V[@]}" -e "EMAIL=$DEMO_EMAIL" -e "PASSWORD=$DEMO_PASSWORD" "$GITHUB_WORKSPACE/screenshots/flows/login.yaml" || echo "FLOW_FAILED"
# Estado final siempre, para depurar (sin contraseñas: el campo va oculto)
adb exec-out screencap -p > shots/zz_final.png
"$HOME/.maestro/bin/maestro" hierarchy > shots/zz_hierarchy.json 2>/dev/null || true
adb logcat -d -s ReactNativeJS:V | tail -300 | grep -v -i "password\|contraseña" > shots/zz_logcat.txt || true
exit 0
