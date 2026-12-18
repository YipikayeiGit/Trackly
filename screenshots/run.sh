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
if [ "$L" = en ]; then
  V=(-e TAB_PROFILE=Profile -e "CTA_ACCOUNT=Create an account so you don't lose your lists" -e "HAVE_ACCOUNT=Already have an account? Login" -e LBL_EMAIL=Email -e LBL_PASSWORD=Password -e LOGIN=Login -e TAB_HOME=Home -e TAB_LIBRARY=Library -e TAB_SOCIAL=Social -e TAB_NEWS=News)
else
  V=(-e TAB_PROFILE=Perfil -e "CTA_ACCOUNT=Crear cuenta para no perder tus listas" -e "HAVE_ACCOUNT=¿Ya tienes cuenta? Inicia Sesión" -e "LBL_EMAIL=Correo electrónico" -e "LBL_PASSWORD=Contraseña" -e "LOGIN=Iniciar sesión" -e TAB_HOME=Inicio -e TAB_LIBRARY=Biblioteca -e TAB_SOCIAL=Social -e TAB_NEWS=Noticias)
fi
M="$HOME/.maestro/bin/maestro"
F="$GITHUB_WORKSPACE/screenshots/flows"
"$M" test "${V[@]}" -e "SHOTS=$OUT/shots" -e "EMAIL=$DEMO_EMAIL" -e "PASSWORD=$DEMO_PASSWORD" "$F/login.yaml" || echo "FLOW_FAILED login"
sleep 20
adb exec-out screencap -p > shots/dbg_06_after_login.png
"$M" hierarchy > shots/h_after_login.json 2>/dev/null || true
for st in s1_rewind s2_inicio s3_biblioteca s4_social s5_perfil s6_noticias; do
  "$M" test "${V[@]}" -e "SHOTS=$OUT/shots" "$F/$st.yaml" || echo "FLOW_FAILED $st"
  "$M" hierarchy > "shots/h_$st.json" 2>/dev/null || true
done
# Maestro guarda las capturas junto a los flujos: se recogen todas aquí
find "$GITHUB_WORKSPACE/screenshots" "$HOME/.maestro" -name '*.png' -newer "$GITHUB_WORKSPACE/trackly.apk" -not -path "$OUT/*" -exec cp {} shots/ \; 2>/dev/null || true
ls shots
# Estado final siempre, para depurar (sin contraseñas: el campo va oculto)
adb exec-out screencap -p > shots/zz_final.png
"$HOME/.maestro/bin/maestro" hierarchy > shots/zz_hierarchy.json 2>/dev/null || true
{ adb logcat -d -b crash; adb logcat -d -s AndroidRuntime:E ReactNativeJS:V | tail -300; } | grep -v -i "password\|contraseña" > shots/zz_logcat.txt || true
find shots -size 0 -delete
exit 0
