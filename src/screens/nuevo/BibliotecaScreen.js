import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { getTvShape, tvProgressFromCount } from '../../services/catalogService';
import {
  View, Text, ScrollView, TouchableOpacity, Image, StyleSheet, Modal, TextInput, Alert, RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { C, TYPE_META, imageOfItem, titleOfItem, yearOfItem, openItem, imageUrl } from '../../config/theme';
import { getEnabledTypes } from '../../services/socialService';
import { getMyLocalData, getFollowedLists, getPublicLists } from '../../services/discoverService';
import { FIELD_BY_TYPE, DONE_STATUS, doneTime, completedOf, normTitle } from '../../shared/missionsEngine';
import customListsService from '../../services/customListsService';
import { Chips, Poster, StarsView } from '../../components/nuevo/UI';
import { tr, locale, loc } from '../../i18n/tr';
import { useZap } from '../../services/zapService';
import ZapIcon from '../../components/zap/ZapIcon';

const DOING = { tv: 'Watching', game: 'Playing', book: 'Reading' };
const DOING_LABEL = { tv: 'Viendo', game: 'Jugando', book: 'Leyendo' };

export default function BibliotecaScreen({ navigation }) {
  const [types, setTypes] = useState([]);
  const [mine, setMine] = useState({});
  const [cat, setCat] = useState('all');
  const [tab, setTab] = useState('doing');
  const [customLists, setCustomLists] = useState([]);
  const [followed, setFollowed] = useState([]);
  const [publicLists, setPublicLists] = useState({});
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('date');
  // Episodios por temporada de las series en curso, para la barra y "T2 · E5"
  const [tvShapes, setTvShapes] = useState({});
  useEffect(() => {
    const arr = Array.isArray(mine?.watchedTVShows) ? mine.watchedTVShows : [];
    arr.filter((it) => it && it.status === 'Watching' && !tvShapes[it.id]).forEach((it) => {
      getTvShape(it.id).then((shape) => setTvShapes((prev) => ({ ...prev, [it.id]: shape }))).catch(() => {});
    });
  }, [mine]);
  const [showAll, setShowAll] = useState(false);
  const [period, setPeriod] = useState('all');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const [t, m, cl, f, pl] = await Promise.all([
      getEnabledTypes(),
      getMyLocalData(),
      customListsService.getLists().catch(() => []),
      getFollowedLists(),
      getPublicLists(),
    ]);
    setTypes(t);
    setMine(m);
    setCustomLists(Array.isArray(cl) ? cl : []);
    setFollowed(f);
    setPublicLists(pl || {});
    setRefreshing(false);
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const visible = cat === 'all' ? types : [cat];
  const all = useMemo(() => {
    const out = [];
    for (const type of visible) {
      for (const it of mine[FIELD_BY_TYPE[type]] || []) {
        if (it && it.id !== undefined) out.push({ type, it, t: doneTime(it) });
      }
    }
    return out.sort((a, b) => b.t - a.t);
  }, [mine, cat, types.join(',')]);

  const groups = {
    doing: all.filter((x) => x.it.status === DOING[x.type]),
    pending: all.filter((x) => x.it.status === 'Watchlist'),
    done: all.filter((x) => x.it.status === DONE_STATUS[x.type]),
    abandoned: all.filter((x) => x.it.status === 'Abandoned'),
  };
  const now = new Date();
  const inPeriod = (x) => {
    if (period === 'all') return true;
    if (period === 'old') return !x.t;
    if (!x.t) return false;
    const d = new Date(x.t);
    if (period === 'month') return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    if (period === 'year') return d.getFullYear() === now.getFullYear();
    return period === `y${d.getFullYear()}`;
  };
  // Años con algo terminado, para saltar directamente a ellos
  const doneYears = [...new Set(groups.done.filter((x) => x.t).map((x) => new Date(x.t).getFullYear()))].sort((a, b) => b - a);
  const periodChips = [
    ['month', tr("Este mes")],
    ...doneYears.map((y) => [y === now.getFullYear() ? 'year' : `y${y}`, String(y)]),
    ...(groups.done.some((x) => !x.t) ? [['old', tr("Hace tiempo")]] : []),
    ['all', tr("Todo")],
  ];
  // Terminados: los "vistos hace tiempo" (sin fecha) van al final
  groups.done.sort((a, b) => (b.t || 0) - (a.t || 0));
  const monthLabel = (t) => {
    if (!t) return tr("Hace tiempo (sin fecha)");
    const d = new Date(t);
    if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) return tr("Este mes");
    const s = d.toLocaleDateString(locale(), { month: 'long', year: 'numeric' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const year = new Date().getFullYear();
  const yearStats = types.map((t) => ({
    type: t,
    n: (mine[FIELD_BY_TYPE[t]] || []).filter((it) => it && it.status === DONE_STATUS[t] && new Date(doneTime(it)).getFullYear() === year).length,
  }));

  // Buscador de la biblioteca: busca en todo (cualquier estado) sin tener que hacer scroll
  const norm = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const q = norm(query.trim());
  const searching = q.length > 0;
  const SORTS = { date: tr("Fecha"), rating: tr("Tu nota"), title: tr("A-Z") };
  const sorted = (arr) => {
    if (sort === 'rating') return [...arr].sort((a, b) => (Number(b.it.userRating) || 0) - (Number(a.it.userRating) || 0));
    if (sort === 'title') return [...arr].sort((a, b) => titleOfItem(a.it).localeCompare(titleOfItem(b.it), 'es'));
    return arr;
  };
  const list = searching
    ? all.filter((x) => norm(titleOfItem(x.it)).includes(q))
    : sorted(tab === 'done' ? groups.done.filter(inPeriod) : groups[tab]);
  const shown = showAll || searching ? list : list.slice(0, 30);
  const STATUS_TEXT = { Watchlist: tr("Pendiente"), Watching: tr("En curso"), Playing: tr("En curso"), Reading: tr("En curso"), Abandoned: tr("Abandonado"), Watched: tr("Terminado"), Played: tr("Terminado"), Read: tr("Terminado") };

  const create = async () => {
    const name = newName.trim();
    if (!name) return;
    try {
      await customListsService.createList(name);
      setNewOpen(false);
      setNewName('');
      load();
    } catch (e) {
      Alert.alert(tr("No se pudo crear la lista"), tr("Inténtalo de nuevo."));
    }
  };

  const tabs = [
    { id: 'doing', label: tr("En curso"), n: groups.doing.length },
    { id: 'pending', label: tr("Pendientes"), n: groups.pending.length },
    { id: 'done', label: tr("Terminados"), n: groups.done.length },
    ...(groups.abandoned.length ? [{ id: 'abandoned', label: tr("Abandonados"), n: groups.abandoned.length }] : []),
  ];

  // Progreso de cada lista: cuántos de sus títulos has terminado
  const doneSets = useMemo(() => {
    const out = {};
    for (const t of ['movie', 'tv', 'game', 'book']) {
      const c = completedOf(mine, t);
      out[t] = { ids: new Set(c.map((x) => x.id)), titles: new Set(c.map((x) => x.n)) };
    }
    return out;
  }, [mine]);
  const typeOf = (x) => {
    const v = String(x || '').toLowerCase();
    if (v.startsWith('movie') || v === 'film') return 'movie';
    if (v.startsWith('tv') || v.startsWith('serie') || v === 'show') return 'tv';
    if (v.startsWith('game') || v.startsWith('juego')) return 'game';
    if (v.startsWith('book') || v.startsWith('libro')) return 'book';
    return null;
  };
  const isDoneIn = (t, it) => {
    const set = doneSets[t];
    if (!set || !it) return false;
    if (t === 'book') return set.titles.has(normTitle(it.title || it.name)) || set.ids.has(String(it.id));
    return set.ids.has(String(it.id));
  };
  const progressOf = (items, fixedType) => {
    const arr = items || [];
    const done = arr.filter((it) => isDoneIn(fixedType || typeOf(it.type || it.mediaType), it)).length;
    return { done, total: arr.length };
  };
  const ProgressBar = ({ p }) => (p.total ? (
    <View style={styles.listBarRow}>
      <View style={styles.listBar}><View style={{ width: `${(p.done / p.total) * 100}%`, height: 4, borderRadius: 2, backgroundColor: p.done === p.total ? C.green : C.accent }} /></View>
      <Text style={styles.listBarText}>{p.done}/{p.total}</Text>
    </View>
  ) : null);

  const zap = useZap();
  const tile = (img, k) => (img ? <Image key={k} source={{ uri: img }} style={styles.tile} /> : <View key={k} style={[styles.tile, { backgroundColor: C.surface2 }]} />);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.topBar}>
        <Text style={styles.screenTitle}>{tr("Biblioteca")}</Text>
        <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.navigate('Search')}>
          <MaterialIcons name="add" size={24} color={C.text} />
        </TouchableOpacity>
      </View>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.accent} colors={[C.accent]} onRefresh={() => { setRefreshing(true); load(); }} />}
      >
        <Chips items={[{ id: 'all', label: tr("Todo") }, ...types.map((t) => ({ id: t, label: TYPE_META[t].plural }))]} value={cat} onChange={(v) => { setCat(v); setShowAll(false); }} style={{ marginTop: 4 }} />

        <View style={styles.searchBox}>
          <MaterialIcons name="search" size={20} color={C.faint} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={tr("Buscar en tu biblioteca")}
            placeholderTextColor={C.faint}
            style={styles.searchInput}
            returnKeyType="search"
          />
          {query ? (
            <TouchableOpacity onPress={() => setQuery('')} hitSlop={8}><MaterialIcons name="close" size={18} color={C.muted} /></TouchableOpacity>
          ) : null}
        </View>

        {searching ? <Text style={styles.searchCount}>{list.length ? `${list.length} ${list.length === 1 ? 'resultado' : 'resultados'}` : tr("No hay nada con ese nombre en tu biblioteca")}</Text> : null}

        {!searching ? (
          <View style={styles.tabs}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingRight: 16 }}>
              {tabs.map((t) => (
                <TouchableOpacity key={t.id} style={[styles.tab, tab === t.id && styles.tabOn]} onPress={() => { setTab(t.id); setShowAll(false); }}>
                  <Text style={[styles.tabText, tab === t.id && styles.tabTextOn]}>{t.label} <Text style={styles.tabNum}>{t.n}</Text></Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        ) : null}

        {!searching && tab === 'done' ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.periods}>
            {periodChips.map(([id, label]) => (
              <TouchableOpacity key={id} onPress={() => { setPeriod(id); setShowAll(false); }} style={[styles.period, period === id && styles.periodOn]}>
                <Text style={[styles.periodText, period === id && { color: C.bg }]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        ) : null}
        {!searching && list.length > 1 ? (
          <View style={styles.sortRow}>
            <Text style={styles.periodCount}>{list.length}</Text>
            <TouchableOpacity style={styles.sortBtn} onPress={() => setSort(sort === 'date' ? 'rating' : sort === 'rating' ? 'title' : 'date')} hitSlop={6}>
              <MaterialIcons name="sort" size={16} color={C.muted} />
              <Text style={styles.sortText}>{SORTS[sort]}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {searching && !list.length ? null : shown.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>
              {tab === 'doing' ? tr("No tienes nada en curso.") : tab === 'pending' ? tr("No tienes pendientes.") : tab === 'done' && period !== 'all' ? tr("Nada terminado en este periodo.") : tr("Aún no has terminado nada.")}
            </Text>
            <TouchableOpacity style={styles.emptyBtn} onPress={() => navigation.navigate('Search')}>
              <Text style={styles.emptyBtnText}>{tr("Buscar algo")}</Text>
            </TouchableOpacity>
          </View>
        ) : shown.map(({ type, it, t }, idx) => {
          const header = !searching && sort === 'date' && tab === 'done' && (idx === 0 || monthLabel(shown[idx - 1].t) !== monthLabel(t)) ? monthLabel(t) : null;
          const eps = Array.isArray(it.additionalInfo?.watchedEpisodes) ? it.additionalInfo.watchedEpisodes.length : 0;
          const shape = type === 'tv' ? tvShapes[it.id] : null;
          const total = shape?.total || Number(it.number_of_episodes) || 0;
          const pos = type === 'tv' ? (it.tvProgress?.season ? it.tvProgress : tvProgressFromCount(shape, eps)) : null;
          let sub = [TYPE_META[type].label, yearOfItem(it)].filter(Boolean).join(' · ');
          if (searching) sub = [TYPE_META[type].label, STATUS_TEXT[it.status], it.status === DONE_STATUS[type] ? (t ? new Date(t).toLocaleDateString(locale(), { month: 'short', year: 'numeric' }) : tr("hace tiempo")) : null].filter(Boolean).join(' · ');
          else if (tab === 'doing' && type === 'tv') sub = [pos ? tr("T{0} · E{1}", [pos.season, pos.episode]) : tr("Serie"), total ? tr("{0} de {1} episodios", [eps, total]) : tr("{0} episodios vistos", [eps])].join(' · ');
          else if (tab === 'doing') sub = `${TYPE_META[type].label} · ${tr(DOING_LABEL[type])}`;
          else if (tab === 'done') sub = `${TYPE_META[type].label} · ${t ? tr("terminado el {0}", [
            new Date(t).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })
          ]) : tr("hace tiempo")}`;
          return (
            <React.Fragment key={`${type}-${it.id}`}>
            {header ? <Text style={styles.monthHead}>{header}</Text> : null}
            <TouchableOpacity style={styles.row} onPress={() => openItem(navigation, type, it)} activeOpacity={0.85}>
              <Poster uri={imageOfItem(it, 'w154')} type={type} width={48} height={68} radius={8} />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.rowTitle} numberOfLines={1}>{titleOfItem(it)}</Text>
                <Text style={styles.rowMeta} numberOfLines={1}>{sub}</Text>
                {!searching && tab === 'doing' && type === 'tv' && total ? (
                  <View style={styles.bar}><View style={{ width: `${Math.min(100, (eps / total) * 100)}%`, height: 6, borderRadius: 3, backgroundColor: C.accent }} /></View>
                ) : null}
                {(tab === 'done' || searching) && Number(it.userRating) > 0 ? <StarsView value={Number(it.userRating)} size={13} style={{ marginTop: 4 }} /> : null}
              </View>
              <MaterialIcons name="chevron-right" size={22} color={C.faint} />
            </TouchableOpacity>
            </React.Fragment>
          );
        })}
        {list.length > shown.length ? (
          <TouchableOpacity onPress={() => setShowAll(true)} style={{ alignSelf: 'center', padding: 10 }}>
            <Text style={styles.link}>{tr("Ver los {0}", [list.length])}</Text>
          </TouchableOpacity>
        ) : null}

        {/* Mis listas */}
        <View style={styles.listsHead}>
          <Text style={styles.secTitle}>{tr("Mis listas")}</Text>
          <TouchableOpacity onPress={() => navigation.navigate('PublicLists')}><Text style={styles.link}>{tr("Explorar listas")}</Text></TouchableOpacity>
          <TouchableOpacity onPress={() => setNewOpen(true)} style={{ marginLeft: 16 }}><Text style={styles.link}>{tr("+ Nueva")}</Text></TouchableOpacity>
        </View>
        {zap.links.length ? (
          <TouchableOpacity style={[styles.listRow, { borderWidth: 1, borderColor: C.gold }]} onPress={() => navigation.navigate('ZapList')} activeOpacity={0.85}>
            <View style={styles.tiles}>{[0, 1, 2].map((k) => tile(imageUrl(zap.list[k]?.poster, 'w154'), k))}</View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <ZapIcon size={20} radius={5} />
                <Text style={[styles.rowTitle, { marginLeft: 6 }]} numberOfLines={1}>{tr("Tu lista Zap")}</Text>
              </View>
              <Text style={styles.rowMeta}>{(() => {
                const off = zap.list.filter((x) => !x.src).length;
                return off ? tr("{0} títulos · {1} sin fuentes todavía", [zap.list.length, off]) : tr("{0} títulos", [zap.list.length]);
              })()}</Text>
            </View>
            <MaterialIcons name="chevron-right" size={22} color={C.faint} />
          </TouchableOpacity>
        ) : null}
        {followed.map((lid) => publicLists[lid]).filter(Boolean).map((l) => (
          <TouchableOpacity key={l.id} style={styles.listRow} onPress={() => navigation.navigate('PublicList', { listId: l.id })} activeOpacity={0.85}>
            <View style={styles.tiles}>{(l.items || []).slice(0, 3).map((i, k) => tile(imageUrl(i.image, 'w154'), k))}</View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.rowTitle} numberOfLines={1}>{loc(l, 'title')}</Text>
              <Text style={styles.rowMeta}>{tr("{0} títulos · lista pública", [(l.items || []).length])}</Text>
              <ProgressBar p={progressOf(l.items, l.type)} />
            </View>
            <MaterialIcons name="public" size={18} color={C.muted} />
          </TouchableOpacity>
        ))}
        {customLists.map((l) => (
          <TouchableOpacity key={l.id} style={styles.listRow} onPress={() => navigation.navigate('CustomList', { listId: l.id })} activeOpacity={0.85}>
            <View style={styles.tiles}>{[0, 1, 2].map((k) => tile(imageOfItem((l.items || [])[k], 'w154'), k))}</View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.rowTitle} numberOfLines={1}>{l.name}</Text>
              <Text style={styles.rowMeta}>{tr("{0} títulos", [(l.items || []).length])}</Text>
              <ProgressBar p={progressOf(l.items)} />
            </View>
            <MaterialIcons name="chevron-right" size={22} color={C.faint} />
          </TouchableOpacity>
        ))}
        {!customLists.length && !followed.length && !zap.links.length ? (
          <Text style={[styles.emptyText, { marginHorizontal: 16 }]}>{tr(
            "Crea tus propias listas o añade listas públicas como las 100 mejor valoradas."
          )}</Text>
        ) : null}
      </ScrollView>

      <Modal visible={newOpen} transparent animationType="fade" onRequestClose={() => setNewOpen(false)}>
        <View style={styles.modalBg}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>{tr("Nueva lista")}</Text>
            <TextInput style={styles.input} value={newName} onChangeText={setNewName} placeholder={tr("Por ejemplo: Para ver en Navidad")} placeholderTextColor={C.faint} autoFocus maxLength={60} />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 14 }}>
              <TouchableOpacity onPress={() => setNewOpen(false)} style={{ padding: 10 }}><Text style={{ color: C.muted, fontWeight: '700' }}>{tr("Cancelar")}</Text></TouchableOpacity>
              <TouchableOpacity onPress={create} style={{ padding: 10, marginLeft: 8 }}><Text style={styles.link}>{tr("Crear")}</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10 },
  screenTitle: { color: C.text, fontSize: 28, fontWeight: '800' },
  iconBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' },
  yearCard: { backgroundColor: C.surface, borderRadius: 16, marginHorizontal: 16, padding: 14 },
  yearTitle: { color: C.muted, fontWeight: '700', fontSize: 13 },
  yearRow: { flexDirection: 'row', marginTop: 8 },
  yearStat: { flex: 1 },
  yearNum: { color: C.text, fontSize: 26, fontWeight: '800' },
  yearLabel: { color: C.muted, fontSize: 12 },
  listBarRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  listBar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: C.surface2, overflow: 'hidden' },
  listBarText: { color: C.muted, fontSize: 11, fontWeight: '700', marginLeft: 8 },
  tabs: { marginLeft: 16, marginTop: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  tab: { paddingVertical: 10, marginRight: 20, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: C.accent },
  tabText: { color: C.faint, fontWeight: '700', fontSize: 15 },
  tabTextOn: { color: C.text },
  tabNum: { color: C.muted, fontWeight: '600' },
  periods: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, marginTop: 12 },
  searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 12, marginHorizontal: 16, marginTop: 14, paddingHorizontal: 12, height: 44 },
  searchInput: { flex: 1, color: C.text, fontSize: 15, marginLeft: 8, paddingVertical: 0 },
  searchCount: { color: C.muted, marginHorizontal: 16, marginTop: 12, marginBottom: 4 },
  sortRow: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 10 },
  sortBtn: { flexDirection: 'row', alignItems: 'center', marginLeft: 'auto', backgroundColor: C.surface, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5 },
  sortText: { color: C.muted, fontWeight: '600', fontSize: 12, marginLeft: 4 },
  period: { backgroundColor: C.surface, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6, marginRight: 8 },
  periodOn: { backgroundColor: C.text },
  periodText: { color: '#D8D3C8', fontWeight: '600', fontSize: 13 },
  periodCount: { color: C.muted, fontWeight: '700' },
  monthHead: { color: C.accent, fontSize: 13, fontWeight: '800', marginHorizontal: 16, marginTop: 16, marginBottom: 2, letterSpacing: 0.3 },
  dayText: { color: C.muted, fontWeight: '800', fontSize: 16, minWidth: 22, textAlign: 'right' },
  row: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  rowTitle: { color: C.text, fontWeight: '700', fontSize: 15 },
  rowMeta: { color: C.muted, fontSize: 12, marginTop: 2 },
  rowStars: { color: C.gold, fontSize: 12, marginTop: 3, fontWeight: '700' },
  bar: { height: 6, borderRadius: 3, backgroundColor: C.surface2, marginTop: 6, overflow: 'hidden' },
  link: { color: C.accent, fontWeight: '700' },
  empty: { alignItems: 'center', paddingVertical: 30 },
  emptyText: { color: C.muted, textAlign: 'center', lineHeight: 20 },
  emptyBtn: { backgroundColor: C.surface, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10, marginTop: 12 },
  emptyBtnText: { color: C.text, fontWeight: '700' },
  listsHead: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 28, marginBottom: 8 },
  secTitle: { color: C.text, fontSize: 19, fontWeight: '800', flex: 1 },
  listRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 14, marginHorizontal: 16, marginTop: 10, padding: 10 },
  tiles: { flexDirection: 'row', gap: 4, width: 108 },
  tile: { width: 33, height: 56, borderRadius: 6 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 24 },
  modal: { backgroundColor: C.surface, borderRadius: 16, padding: 18 },
  modalTitle: { color: C.text, fontSize: 18, fontWeight: '800', marginBottom: 12 },
  input: { backgroundColor: C.bg, color: C.text, borderRadius: 12, paddingHorizontal: 12, height: 46 },
});
