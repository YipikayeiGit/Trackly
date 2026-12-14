import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, Image, StyleSheet, Modal, useWindowDimensions, StatusBar,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { MaterialIcons } from '@expo/vector-icons';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, TYPE_META, openItem, normalizeItem } from '../../config/theme';
import { StatusBadge, TypeTag } from './UI';
import { useLibraryStatus } from '../../services/libraryStatus';
import { saveItem } from '../../services/storageService';
import { tr } from '../../i18n/tr';

// Reproductor de YouTube (API del iframe) para poder silenciar/activar el sonido desde la app
const playerHtml = (key, { muted, controls }) => `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>html,body{margin:0;padding:0;background:#000;height:100%;overflow:hidden}#p{position:absolute;inset:0;width:100%;height:100%}</style>
</head><body><div id="p"></div>
<script src="https://www.youtube.com/iframe_api"></script>
<script>
var player;
function onYouTubeIframeAPIReady(){
  player = new YT.Player('p', {
    width: '100%', height: '100%', videoId: '${key}',
    playerVars: { autoplay: 1, mute: ${muted ? 1 : 0}, controls: ${controls ? 1 : 0}, playsinline: 1, rel: 0, modestbranding: 1,
      loop: 1, playlist: '${key}', iv_load_policy: 3, fs: 0, disablekb: 1 },
    events: { onReady: function(e){ ${muted ? 'e.target.mute();' : 'e.target.unMute();'} e.target.playVideo(); } }
  });
}
</script></body></html>`;

function Player({ videoKey, muted, controls, playerRef, style }) {
  return (
    <View pointerEvents="none" style={style}>
    <WebView
      ref={playerRef}
      source={{ html: playerHtml(videoKey, { muted, controls }), baseUrl: 'https://trackly.app' }}
      style={{ flex: 1, backgroundColor: '#000' }}
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      javaScriptEnabled
      domStorageEnabled
      scrollEnabled={false}
      androidLayerType="hardware"
    />
    </View>
  );
}

// Vídeo en grande: debajo, el elemento (al tocarlo va a su ficha). Girando el móvil se ve a pantalla completa.
function BigPlayer({ item, onClose, navigation }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const statusOf = useLibraryStatus();
  const landscape = width > height;
  useEffect(() => {
    ScreenOrientation.unlockAsync().catch(() => {});
    return () => { ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {}); };
  }, []);
  if (!item) return null;
  const meta = TYPE_META[item.type];
  const year = String(item.raw?.release_date || item.raw?.first_air_date || item.raw?.released || '').slice(0, 4);
  const goFicha = () => { onClose(); setTimeout(() => openItem(navigation, item.type, item.raw), 250); };
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']} statusBarTranslucent>
      <StatusBar hidden={landscape} />
      <View style={styles.bigRoot}>
        <View style={landscape ? StyleSheet.absoluteFill : { marginTop: insets.top + 50, width, height: width * 9 / 16 }}>
          <WebView
            source={{ html: playerHtml(item.videoKey, { muted: false, controls: true }), baseUrl: 'https://trackly.app' }}
            style={{ flex: 1, backgroundColor: '#000' }}
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            javaScriptEnabled
            domStorageEnabled
            allowsFullscreenVideo
          />
        </View>
        <TouchableOpacity style={[styles.close, { top: landscape ? 14 : insets.top + 8 }]} onPress={onClose} hitSlop={12}>
          <MaterialIcons name="close" size={24} color="#fff" />
        </TouchableOpacity>
        {!landscape ? (
          <>
            <TouchableOpacity style={styles.itemRow} activeOpacity={0.85} onPress={goFicha}>
              {item.image ? <Image source={{ uri: item.image }} style={styles.itemPoster} /> : <View style={styles.itemPoster} />}
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.itemKicker}>{(meta?.label || '').toUpperCase()}{year ? ` · ${year}` : ''}</Text>
                <Text style={styles.itemTitle} numberOfLines={2}>{item.title}</Text>
                <Text style={styles.itemLink}>{tr('Ver ficha ›')}</Text>
              </View>
              <StatusBadge
                status={statusOf(item.type, item.id)}
                size={34}
                onAdd={() => saveItem(item.type, normalizeItem(item.type, item.raw), 'Watchlist').catch(() => {})}
              />
            </TouchableOpacity>
            <Text style={styles.rotateHint}>{tr('Gira el móvil para verlo a pantalla completa')}</Text>
          </>
        ) : null}
      </View>
    </Modal>
  );
}

// Fila del Inicio: el vídeo que está a la vista se reproduce solo (sin sonido); al deslizar, el siguiente
export default function TrailersRow({ items, navigation, active }) {
  const { width } = useWindowDimensions();
  const statusOf = useLibraryStatus();
  const cardW = width - 56;
  const cardH = Math.round(cardW * 9 / 16);
  const [index, setIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const [big, setBig] = useState(null);
  const playerRef = useRef(null);

  const onViewable = useRef(({ viewableItems }) => {
    const first = viewableItems.find((v) => v.isViewable);
    if (first) setIndex(first.index);
  }).current;

  // Al cambiar de vídeo vuelve a empezar sin sonido
  useEffect(() => { setMuted(true); }, [index]);

  const toggleMute = useCallback(() => {
    playerRef.current?.injectJavaScript(`try{ if(player){ ${muted ? 'player.unMute();' : 'player.mute();'} } }catch(e){} true;`);
    setMuted((m) => !m);
  }, [muted]);

  if (!items?.length) return null;
  return (
    <>
      <FlatList
        horizontal
        data={items}
        keyExtractor={(x) => `${x.type}-${x.id}-${x.videoKey}`}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16 }}
        snapToInterval={cardW + 12}
        decelerationRate="fast"
        onViewableItemsChanged={onViewable}
        viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
        renderItem={({ item: x, index: i }) => {
          const playing = active && i === index && !big;
          return (
            <View style={{ width: cardW, marginRight: 12 }}>
              <TouchableOpacity activeOpacity={0.9} onPress={() => setBig(x)} style={[styles.video, { width: cardW, height: cardH }]}>
                <Image source={{ uri: `https://img.youtube.com/vi/${x.videoKey}/hqdefault.jpg` }} style={StyleSheet.absoluteFill} />
                {playing ? <Player videoKey={x.videoKey} muted playerRef={playerRef} style={StyleSheet.absoluteFill} /> : (
                  <View style={styles.playIcon}><MaterialIcons name="play-arrow" size={30} color="#fff" /></View>
                )}
                <TypeTag type={x.type} style={{ position: 'absolute', top: 8, left: 8 }} />
                {playing ? (
                  <TouchableOpacity style={styles.mute} onPress={toggleMute} hitSlop={10}>
                    <MaterialIcons name={muted ? 'volume-off' : 'volume-up'} size={18} color="#fff" />
                  </TouchableOpacity>
                ) : null}
                <StatusBadge
                  status={statusOf(x.type, x.id)}
                  size={30}
                  onAdd={() => saveItem(x.type, normalizeItem(x.type, x.raw), 'Watchlist').catch(() => {})}
                  style={{ position: 'absolute', right: 8, bottom: 8 }}
                />
              </TouchableOpacity>
              <Text style={styles.title} numberOfLines={1}>{x.title}</Text>
            </View>
          );
        }}
      />
      {big ? <BigPlayer item={big} navigation={navigation} onClose={() => setBig(null)} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  video: { borderRadius: 14, overflow: 'hidden', backgroundColor: '#000' },
  playIcon: { position: 'absolute', left: '50%', top: '50%', marginLeft: -24, marginTop: -24, width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(229,83,61,0.9)', alignItems: 'center', justifyContent: 'center' },
  mute: { position: 'absolute', top: 8, right: 8, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  title: { color: C.text, fontWeight: '700', fontSize: 14, marginTop: 7 },
  bigRoot: { flex: 1, backgroundColor: '#000' },
  close: { position: 'absolute', right: 14, width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  itemRow: { flexDirection: 'row', alignItems: 'center', margin: 16, padding: 12, borderRadius: 16, backgroundColor: C.surface },
  itemPoster: { width: 64, height: 96, borderRadius: 8, backgroundColor: C.surface2 },
  itemKicker: { color: C.accent, fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  itemTitle: { color: C.text, fontSize: 18, fontWeight: '800', marginTop: 2 },
  itemLink: { color: C.muted, fontSize: 13, fontWeight: '700', marginTop: 6 },
  rotateHint: { color: C.faint, fontSize: 12, textAlign: 'center', marginTop: 4 },
});
