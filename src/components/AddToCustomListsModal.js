import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  Alert
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useTranslation } from '../i18n/useTranslation';
import AsyncStorage from '@react-native-async-storage/async-storage';
import customListsService from '../services/customListsService';
import { useZap, addToZapList, removeFromZapList, zapKey } from '../services/zapService';
import ZapIcon from './zap/ZapIcon';
import { tr } from '../i18n/tr';

const AddToCustomListsModal = ({ 
  visible, 
  onClose, 
  item, // El elemento que se va a añadir
  itemType // 'movie', 'tv', 'game', 'book', 'music'
}) => {
  const { t } = useTranslation();
  const [customLists, setCustomLists] = useState([]);
  const [selectedLists, setSelectedLists] = useState(new Set());
  const [listsToRemove, setListsToRemove] = useState(new Set());
  const [loading, setLoading] = useState(false);
  const zap = useZap();
  const zapOn = zap.links.length > 0 && (itemType === 'movie' || itemType === 'tv') && item?.id !== undefined;
  const inZap = zapOn && zap.list.some((x) => x.key === zapKey(itemType, item.id));
  const toggleZap = () => {
    const p = inZap ? removeFromZapList(zapKey(itemType, item.id)) : addToZapList(itemType, item);
    p.catch(() => Alert.alert(tr('No se pudo guardar'), tr('Comprueba tu conexión e inténtalo de nuevo.')));
  };

  // Cargar listas personalizadas cuando se abre el modal
  useEffect(() => {
    if (visible) {
      loadCustomLists();
      setSelectedLists(new Set());
      setListsToRemove(new Set());
    }
  }, [visible]);

  // Cargar listas desde Firebase
  const loadCustomLists = async () => {
    try {
      const firebaseLists = await customListsService.getLists();
      setCustomLists(firebaseLists);
      console.log('Listas cargadas para modal:', firebaseLists);
    } catch (error) {
      console.error('Error cargando listas de Firebase:', error);
      // Fallback a local storage
      try {
        const savedLists = await AsyncStorage.getItem('customLists');
        if (savedLists) {
          const lists = JSON.parse(savedLists);
          setCustomLists(lists);
        } else {
          setCustomLists([]);
        }
      } catch (localError) {
        console.error('Error cargando listas locales:', localError);
        setCustomLists([]);
      }
    }
  };

  // Guardar listas en Firebase
  const saveCustomLists = async (lists) => {
    try {
      // Actualizar cada lista en Firebase
      for (const list of lists) {
        await customListsService.updateLocalList(list.id, list.items);
      }
    } catch (error) {
      console.error('Error guardando listas en Firebase:', error);
      // Fallback a local storage
      try {
        await AsyncStorage.setItem('customLists', JSON.stringify(lists));
      } catch (localError) {
        console.error('Error guardando listas locales:', localError);
      }
    }
  };

  // Alternar selección de una lista donde el elemento todavía no está
  const toggleListSelection = (listId) => {
    const newSelectedLists = new Set(selectedLists);
    if (newSelectedLists.has(listId)) {
      newSelectedLists.delete(listId);
    } else {
      newSelectedLists.add(listId);
    }
    setSelectedLists(newSelectedLists);
  };

  // Alternar marca de "quitar" en una lista donde el elemento ya está
  const toggleRemoveSelection = (listId) => {
    const newListsToRemove = new Set(listsToRemove);
    if (newListsToRemove.has(listId)) {
      newListsToRemove.delete(listId);
    } else {
      newListsToRemove.add(listId);
    }
    setListsToRemove(newListsToRemove);
  };

  // Añadir el elemento a las listas seleccionadas y quitarlo de las desmarcadas
  const applyChanges = async () => {
    if (selectedLists.size === 0 && listsToRemove.size === 0) {
      Alert.alert(t('common.error'), t('myLists.selectAtLeastOne'));
      return;
    }

    setLoading(true);
    try {
      let successCount = 0;
      let errorCount = 0;

      // Añadir elemento a cada lista seleccionada usando Firebase
      for (const listId of selectedLists) {
        const list = customLists.find(l => l.id === listId);
        if (list) {
          // Verificar si el elemento ya está en la lista
          const existingItem = list.items.find(existingItem =>
            existingItem.id === item.id && existingItem.type === itemType
          );

          if (!existingItem) {
            // Preparar el elemento para Firebase
            const newItem = {
              id: item.id,
              type: itemType,
              title: item.title || item.name || 'Sin título',
              image: item.poster_path || item.image || item.cover_art_url || null,
              // Guardar información específica del tipo (limpiando undefined)
              // Solo lo necesario: el elemento completo de la ficha (reparto,
              // vídeos, imágenes…) podía llenar el documento de la lista
              originalData: Object.fromEntries(
                Object.entries({
                  id: item.id,
                  title: item.title,
                  name: item.name,
                  poster_path: item.poster_path,
                  background_image: item.background_image,
                  release_date: item.release_date,
                  first_air_date: item.first_air_date,
                  released: item.released,
                  vote_average: item.vote_average,
                  authors: Array.isArray(item.authors) ? item.authors.slice(0, 3) : undefined,
                }).filter(([_, value]) => value !== undefined && value !== null)
              )
            };

            try {
              // Añadir a Firebase
              await customListsService.addItemToList(listId, newItem);
              successCount++;
            } catch (error) {
              console.error(`Error añadiendo a lista ${listId}:`, error);
              errorCount++;
            }
          }
        }
      }

      // Quitar elemento de cada lista desmarcada
      for (const listId of listsToRemove) {
        try {
          await customListsService.removeItemFromList(listId, item.id, itemType);
          successCount++;
        } catch (error) {
          console.error(`Error quitando de lista ${listId}:`, error);
          errorCount++;
        }
      }

      // Recargar las listas para obtener los datos actualizados
      await loadCustomLists();

      // Mostrar mensaje según el resultado
      if (errorCount > 0 && successCount === 0) {
        Alert.alert(t('common.error'), t('myLists.errorAddingToList'));
      } else if (errorCount > 0) {
        Alert.alert(
          t('common.warning'),
          `${successCount} cambio(s) aplicado(s), pero hubo errores en ${errorCount} lista(s)`
        );
      }

      // Cerrar modal directamente sin mostrar popup
      onClose();

    } catch (error) {
      console.error('Error actualizando listas:', error);
      Alert.alert(t('common.error'), t('myLists.errorAddingToList'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.title}>{t('myLists.addToListTitle')}</Text>
            <TouchableOpacity onPress={onClose}>
              <MaterialIcons name="close" size={24} color="#fff" />
            </TouchableOpacity>
          </View>

          {/* Información del elemento */}
          <View style={styles.itemInfo}>
            <Text style={styles.itemTitle}>{item?.title || item?.name}</Text>
            <Text style={styles.itemType}>
              {itemType === 'movie' && t('categories.movies')}
              {itemType === 'tv' && t('categories.tv')}
              {itemType === 'game' && t('categories.games')}
              {itemType === 'book' && t('categories.books')}
              {itemType === 'music' && t('categories.music')}
            </Text>
          </View>

          {/* Lista de listas personalizadas */}
          <ScrollView style={styles.listsContainer}>
            {zapOn ? (
              <TouchableOpacity style={[styles.listItem, styles.zapItem]} onPress={toggleZap}>
                <View style={styles.listItemContent}>
                  <ZapIcon size={36} style={{ marginRight: 12 }} />
                  <View style={styles.listItemInfo}>
                    <Text style={styles.listItemName}>{tr('Tu lista Zap')}</Text>
                    <Text style={styles.listItemCount}>{inZap ? tr('Ya está en la tele') : tr('Sale en la tele al momento')}</Text>
                  </View>
                  <View style={styles.listItemAction}>
                    <MaterialIcons name={inZap ? 'check-box' : 'check-box-outline-blank'} size={24} color={inZap ? '#4CAF50' : '#666'} />
                  </View>
                </View>
              </TouchableOpacity>
            ) : null}
            {customLists.length === 0 ? (
              <View style={styles.emptyState}>
                <MaterialIcons name="playlist-add" size={48} color="#666" />
                <Text style={styles.emptyText}>{t('myLists.noCustomLists')}</Text>
                <Text style={styles.emptySubtext}>
                  {t('myLists.noCustomListsDesc')}
                </Text>
              </View>
            ) : (
              customLists.map((list) => {
                const isSelected = selectedLists.has(list.id);
                const hasItem = list.items.some(existingItem =>
                  existingItem.id === item?.id && existingItem.type === itemType
                );
                const markedForRemoval = listsToRemove.has(list.id);
                // Estado "efectivo" tras aplicar los cambios pendientes
                const willBeInList = hasItem ? !markedForRemoval : isSelected;

                return (
                  <TouchableOpacity
                    key={list.id}
                    style={[
                      styles.listItem,
                      !hasItem && isSelected && styles.listItemSelected,
                      hasItem && !markedForRemoval && styles.listItemAlreadyAdded,
                      hasItem && markedForRemoval && styles.listItemMarkedForRemoval
                    ]}
                    onPress={() => hasItem ? toggleRemoveSelection(list.id) : toggleListSelection(list.id)}
                  >
                    <View style={styles.listItemContent}>
                      <View style={styles.listItemInfo}>
                        <Text style={styles.listItemName}>
                          {list.name}
                        </Text>
                        <Text style={styles.listItemCount}>
                          {list.items.length} {t('myLists.elements')}
                        </Text>
                        {hasItem && (
                          <Text style={markedForRemoval ? styles.willBeRemovedText : styles.alreadyAddedText}>
                            {markedForRemoval ? t('myLists.willBeRemoved') : t('myLists.alreadyAdded')}
                          </Text>
                        )}
                      </View>
                      <View style={styles.listItemAction}>
                        <MaterialIcons
                          name={willBeInList ? "check-box" : "check-box-outline-blank"}
                          size={24}
                          color={willBeInList ? "#4CAF50" : (hasItem ? "#E50914" : "#666")}
                        />
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>

          {/* Botones de acción */}
          {customLists.length > 0 && (
            <View style={styles.actions}>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={onClose}
              >
                <Text style={styles.cancelButtonText}>{t('common.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.addButton,
                  (selectedLists.size === 0 && listsToRemove.size === 0 || loading) && styles.addButtonDisabled
                ]}
                onPress={applyChanges}
                disabled={(selectedLists.size === 0 && listsToRemove.size === 0) || loading}
              >
                <Text style={styles.addButtonText}>
                  {loading ? t('myLists.adding') :
                    selectedLists.size > 0 && listsToRemove.size > 0 ? t('myLists.saveChanges') :
                    listsToRemove.size > 0 ?
                      (listsToRemove.size === 1 ?
                        t('myLists.removeFromListCount', { count: listsToRemove.size }) :
                        t('myLists.removeFromListsCount', { count: listsToRemove.size })) :
                    selectedLists.size === 1 ?
                      t('myLists.addToListCount', { count: selectedLists.size }) :
                      t('myLists.addToListsCount', { count: selectedLists.size })
                  }
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#111',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '80%',
    minHeight: '50%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  title: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
  },
  itemInfo: {
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  itemTitle: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  itemType: {
    color: '#666',
    fontSize: 14,
  },
  listsContainer: {
    flex: 1,
    padding: 20,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
  },
  emptyText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginTop: 16,
    marginBottom: 8,
  },
  emptySubtext: {
    color: '#666',
    fontSize: 14,
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  zapItem: { borderWidth: 1, borderColor: '#F2C14E' },
  listItem: {
    backgroundColor: '#222',
    borderRadius: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#333',
  },
  listItemSelected: {
    borderColor: '#E50914',
    backgroundColor: 'rgba(229, 9, 20, 0.1)',
  },
  listItemAlreadyAdded: {
    backgroundColor: 'rgba(76, 175, 80, 0.1)',
    borderColor: '#4CAF50',
  },
  listItemMarkedForRemoval: {
    backgroundColor: 'rgba(229, 9, 20, 0.1)',
    borderColor: '#E50914',
  },
  listItemContent: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
  },
  listItemInfo: {
    flex: 1,
  },
  listItemName: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  listItemCount: {
    color: '#666',
    fontSize: 14,
  },
  alreadyAddedText: {
    color: '#4CAF50',
    fontSize: 12,
    marginTop: 2,
  },
  willBeRemovedText: {
    color: '#E50914',
    fontSize: 12,
    marginTop: 2,
  },
  listItemAction: {
    marginLeft: 16,
  },
  actions: {
    flexDirection: 'row',
    padding: 20,
    gap: 12,
  },
  cancelButton: {
    flex: 1,
    backgroundColor: '#333',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
  },
  cancelButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  addButton: {
    flex: 2,
    backgroundColor: '#E50914',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
  },
  addButtonDisabled: {
    backgroundColor: '#666',
  },
  addButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});

// Función helper para verificar si un elemento está en alguna lista personalizada
export const isItemInCustomLists = async (itemId, itemType) => {
  try {
    // Intentar obtener de Firebase primero
    const firebaseLists = await customListsService.getLists();
    return firebaseLists.some(list => 
      list.items.some(item => item.id === itemId && item.type === itemType)
    );
  } catch (error) {
    console.error('Error verificando listas personalizadas en Firebase:', error);
    // Fallback a local storage
    try {
      const savedLists = await AsyncStorage.getItem('customLists');
      if (!savedLists) return false;
      
      const lists = JSON.parse(savedLists);
      return lists.some(list => 
        list.items.some(item => item.id === itemId && item.type === itemType)
      );
    } catch (localError) {
      console.error('Error verificando listas locales:', localError);
      return false;
    }
  }
};

export default AddToCustomListsModal;