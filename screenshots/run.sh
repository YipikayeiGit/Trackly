#!/usr/bin/env bash
# Se ejecuta dentro del emulador (android-emulator-runner). $1 = es | en
set -u
L="$1"
OUT="$PWD/out/$L"; mkdir -p "$OUT/shots"
cd "$OUT"
# Esperar a que Android esté del todo listo (justo tras arrancar, el gestor de paquetes falla)
wait_ready() {
  adb wait-for-device
  for i in $(seq 1 60); do
    [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && adb shell pm list packages >/dev/null 2>&1 && adb shell cmd package list packages >/dev/null 2>&1 && return 0
    sleep 5
  done
}
wait_ready
# Idioma del sistema (la app lo toma de ahí)
LOC=$([ "$L" = en ] && echo en-US || echo es-ES)
adb root >/dev/null; sleep 3; adb wait-for-device
adb shell "setprop persist.sys.locale $LOC; setprop ctl.restart zygote"
sleep 25; wait_ready
sleep 10
adb shell wm size 1080x1920
adb shell wm density 420
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
for i in 1 2 3 4 5; do adb install -r "$GITHUB_WORKSPACE/trackly.apk" && break; sleep 15; wait_ready; done
adb shell getprop persist.sys.locale
adb shell getprop ro.product.cpu.abilist
adb shell getprop ro.dalvik.vm.native.bridge
V_ES=(-e TAB_PROFILE=Perfil -e "CTA_ACCOUNT=Crear cuenta para no perder tus listas" -e "HAVE_ACCOUNT=(¿Ya tienes cuenta\\? Inicia Sesión|Already have an account\\? Login)" -e "LBL_EMAIL=(Correo electrónico|Email)" -e "LBL_PASSWORD=(Contraseña|Password)" -e "LOGIN=(Iniciar sesión|Login)" -e TAB_HOME=Inicio -e TAB_LIBRARY=Biblioteca -e TAB_SOCIAL=Social -e TAB_NEWS=Noticias -e "REWIND_BANNER=Tu Rebobinado 2026")
V_EN=(-e TAB_PROFILE=Profile -e TAB_HOME=Home -e TAB_LIBRARY=Library -e TAB_SOCIAL=Social -e TAB_NEWS=News -e "REWIND_BANNER=Your 2026 Rewind")
# La app 2.0.9 arranca siempre en español: se entra en español y, para el inglés, se cambia en Ajustes
V=("${V_ES[@]}")
M="$HOME/.maestro/bin/maestro"
F="$GITHUB_WORKSPACE/screenshots/flows"
for try in 1 2 3; do
  "$M" test "${V[@]}" -e "EMAIL=$DEMO_EMAIL" -e "PASSWORD=$DEMO_PASSWORD" "$F/login.yaml" && break
  echo "FLOW_FAILED login (intento $try)"
  adb exec-out screencap -p > "shots/dbg_login_$try.png"; "$M" hierarchy > "shots/dbg_login_$try.json" 2>/dev/null || true
  sleep 10
done
sleep 25
# Diagnóstico de red y de la app
{
  echo "== ping"; adb shell ping -c 2 -W 3 track-all-verce.vercel.app 2>&1 | tail -3
  adb shell ping -c 2 -W 3 firestore.googleapis.com 2>&1 | tail -3
  echo "== fecha"; adb shell date; date -u
  echo "== dns"; adb shell getprop net.dns1
} > shots/zz_diag.txt 2>&1
if [ "$L" = en ]; then
  "$M" test "${V[@]}" "$F/back.yaml" >/dev/null 2>&1 || true
  "$M" test "${V[@]}" "$F/set_english.yaml" || echo "FLOW_FAILED set_english"
  V=("${V_EN[@]}")
  sleep 10
  "$M" test "${V[@]}" "$F/tab_profile.yaml" >/dev/null 2>&1 || echo "FLOW_FAILED tab_profile"
  "$M" test "${V[@]}" "$F/open_rewind.yaml" || echo "FLOW_FAILED open_rewind"
  sleep 15
fi
shot() { sleep "${2:-3}"; adb exec-out screencap -p > "shots/$1.png"; "$M" hierarchy > "shots/h_$1.json" 2>/dev/null || true; }
step() { "$M" test "${V[@]}" "$F/$1.yaml" >/dev/null 2>&1 || echo "FLOW_FAILED $1"; }
# Pasos: nombre de flujo o "shot:nombre"
for s in shot:01_rewind rewind_next shot:02_rewind back \
         tab_home shot:10_inicio scroll shot:11_inicio \
         tab_library shot:20_biblioteca open_ficha shot:22_ficha 6 scroll shot:23_ficha back \
         tab_social shot:30_social scroll shot:31_social \
         tab_news shot:40_noticias \
         tab_profile shot:50_perfil scroll shot:51_perfil; do
  case "$s" in shot:*) shot "${s#shot:}";; [0-9]*) sleep "$s";; *) step "$s";; esac
done
ls shots
# Estado final siempre, para depurar (sin contraseñas: el campo va oculto)
adb exec-out screencap -p > shots/zz_final.png
"$HOME/.maestro/bin/maestro" hierarchy > shots/zz_hierarchy.json 2>/dev/null || true
{ adb logcat -d -b crash; P=$(adb shell pidof com.yipikayei.TrackApp | tr -d '\r'); [ -n "$P" ] && adb logcat -d --pid="$P" | grep -iE "ReactNativeJS|firestore|firebase|fetch|network|error|warn" | tail -400; } | grep -v -i "password\|contraseña" > shots/zz_logcat.txt || true
find shots -size 0 -delete
exit 0
