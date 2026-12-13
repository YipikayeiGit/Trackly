import { db, auth } from '../config/firebase';
import { 
  collection, 
  doc, 
  setDoc, 
  getDoc, 
  getDocs, 
  updateDoc, 
  deleteDoc, 
  query, 
  where, 
  orderBy,
  serverTimestamp,
  onSnapshot
} from 'firebase/firestore';
import AsyncStorage from '@react-native-async-storage/async-storage';

class CustomListsService {
  constructor() {
    this.collectionName = 'customLists';
  }

  // Obtener el ID del usuario actual
  getCurrentUserId() {
    const user = auth.currentUser;
    if (!user) {
      // Si no hay usuario autenticado, usar un ID temporal para modo offline
      return 'guest_user';
    }
    return user.uid;
  }

  // Crear una nueva lista personalizada
  async createList(listName) {
    try {
      const userId = this.getCurrentUserId();
      const listId = Date.now().toString();
      const now = Date.now();
      
      const newList = {
        id: listId,
        name: listName.trim(),
        items: [],
        createdAt: now,
        updatedAt: now,
        userId: userId
      };

      // Guardar en Firebase
      const listRef = doc(db, this.collectionName, listId);
      await setDoc(listRef, newList);

      // Guardar también en AsyncStorage como respaldo
      await this.saveToLocalStorage(newList);

      console.log('Lista creada en Firebase:', newList);
      return newList;
    } catch (error) {
      console.error('Error creando lista en Firebase:', error);
      
      // Si es un error de permisos, crear solo en local storage
      if (error.code === 'permission-denied') {
        console.log('Firebase no disponible, creando lista solo en local storage');
        return await this.createListLocal(listName);
      }
      
      throw error;
    }
  }

  // Método auxiliar para crear lista solo en local storage
  async createListLocal(listName) {
    try {
      const userId = this.getCurrentUserId();
      const listId = Date.now().toString();
      
      const newList = {
        id: listId,
        name: listName.trim(),
        items: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
        userId: userId
      };

      // Guardar en AsyncStorage
      await this.saveToLocalStorage(newList);

      console.log('Lista creada en local storage:', newList);
      return newList;
    } catch (error) {
      console.error('Error creando lista en local storage:', error);
      throw error;
    }
  }

  // Obtener todas las listas del usuario
  async getLists() {
    try {
      const userId = this.getCurrentUserId();
      
      // Intentar obtener de Firebase primero
      const listsRef = collection(db, this.collectionName);
      const q = query(
        listsRef, 
        where('userId', '==', userId),
        orderBy('createdAt', 'desc')
      );
      
      const querySnapshot = await getDocs(q);
      const firebaseLists = [];
      
      querySnapshot.forEach((doc) => {
        const data = doc.data();
        firebaseLists.push({
          ...data,
          createdAt: data.createdAt?.toDate?.() || data.createdAt,
          updatedAt: data.updatedAt?.toDate?.() || data.updatedAt
        });
      });

      // Si hay datos en Firebase, sincronizar con local
      if (firebaseLists.length > 0) {
        await this.syncWithLocalStorage(firebaseLists);
        return firebaseLists;
      }

      // Si no hay datos en Firebase, usar local
      const localLists = await this.getLocalLists();
      return localLists;
    } catch (error) {
      console.error('Error obteniendo listas de Firebase:', error);
      
      // Si es un error de índice, intentar sin ordenar
      if (error.code === 'failed-precondition') {
        try {
          console.log('Índice no disponible, intentando sin ordenar...');
          const userId = this.getCurrentUserId();
          const listsRef = collection(db, this.collectionName);
          const q = query(
            listsRef, 
            where('userId', '==', userId)
          );
          
          const querySnapshot = await getDocs(q);
          const firebaseLists = [];
          
          querySnapshot.forEach((doc) => {
            const data = doc.data();
            firebaseLists.push({
              ...data,
              createdAt: data.createdAt?.toDate?.() || data.createdAt,
              updatedAt: data.updatedAt?.toDate?.() || data.updatedAt
            });
          });

          // Ordenar localmente
          firebaseLists.sort((a, b) => {
            const timeA = a.createdAt?.getTime?.() || a.createdAt || 0;
            const timeB = b.createdAt?.getTime?.() || b.createdAt || 0;
            return timeB - timeA; // Más reciente primero
          });

          if (firebaseLists.length > 0) {
            await this.syncWithLocalStorage(firebaseLists);
            return firebaseLists;
          }
        } catch (indexError) {
          console.error('Error obteniendo listas sin ordenar:', indexError);
        }
      }
      
      // Fallback a local storage
      return await this.getLocalLists();
    }
  }

  // Función para limpiar valores undefined de un objeto
  cleanUndefinedValues(obj) {
    if (typeof obj !== 'object' || obj === null) {
      return obj;
    }
    
    if (Array.isArray(obj)) {
      return obj.map(item => this.cleanUndefinedValues(item));
    }
    
    const cleaned = {};
    for (const [key, value] of Object.entries(obj)) {
      if (value !== undefined) {
        cleaned[key] = this.cleanUndefinedValues(value);
      }
    }
    return cleaned;
  }

  // Añadir elemento a una lista
  // Crea una lista ya rellena (por ejemplo, la filmografía de alguien) con una sola escritura
  async createListWithItems(listName, items) {
    const list = await this.createList(listName);
    const now = Date.now();
    const userId = this.getCurrentUserId();
    const clean = (items || []).map((it) => ({ ...this.cleanUndefinedValues(it), addedAt: now, userId }));
    try {
      await updateDoc(doc(db, this.collectionName, list.id), { items: clean, updatedAt: serverTimestamp() });
    } catch (e) {
      console.error('Error rellenando la lista:', e);
    }
    await this.updateLocalList(list.id, clean);
    return { ...list, items: clean };
  }

  async addItemToList(listId, item) {
    try {
      const userId = this.getCurrentUserId();
      
      // Limpiar valores undefined del item antes de procesarlo
      const cleanedItem = this.cleanUndefinedValues(item);
      
      // Preparar el elemento con timestamp local (no serverTimestamp en arrays)
      const newItem = {
        ...cleanedItem,
        addedAt: Date.now(),
        userId: userId
      };

      // Obtener la lista actual
      const listRef = doc(db, this.collectionName, listId);
      const listDoc = await getDoc(listRef);
      
      if (!listDoc.exists()) {
        throw new Error('Lista no encontrada');
      }

      const listData = listDoc.data();
      const updatedItems = [...listData.items, newItem];

      // Actualizar en Firebase
      await updateDoc(listRef, {
        items: updatedItems,
        updatedAt: serverTimestamp()
      });

      // Actualizar también en local storage
      await this.updateLocalList(listId, updatedItems);

      console.log('Elemento añadido a la lista:', newItem);
      return newItem;
    } catch (error) {
      console.error('Error añadiendo elemento a la lista:', error);
      
      // Si es un error de permisos o de timestamp, intentar solo con local storage
      if (error.code === 'permission-denied' || error.code === 'invalid-argument') {
        console.log('Firebase no disponible o error de timestamp, guardando solo en local storage');
        return await this.addItemToListLocal(listId, item);
      }
      
      throw error;
    }
  }

  // Método auxiliar para añadir elemento solo en local storage
  async addItemToListLocal(listId, item) {
    try {
      // Limpiar valores undefined del item antes de procesarlo
      const cleanedItem = this.cleanUndefinedValues(item);
      
      const newItem = {
        ...cleanedItem,
        addedAt: Date.now(),
        userId: this.getCurrentUserId()
      };

      const lists = await this.getLocalLists();
      const listIndex = lists.findIndex(list => list.id === listId);
      
      if (listIndex === -1) {
        throw new Error('Lista no encontrada');
      }

      lists[listIndex].items = [...lists[listIndex].items, newItem];
      lists[listIndex].updatedAt = Date.now();

      await AsyncStorage.setItem('customLists', JSON.stringify(lists));
      
      console.log('Elemento añadido a la lista local:', newItem);
      return newItem;
    } catch (error) {
      console.error('Error añadiendo elemento a la lista local:', error);
      throw error;
    }
  }

  // Eliminar elemento de una lista
  // itemType es opcional mientras se admita eliminar solo por id, pero debe pasarse
  // siempre que se conozca para no eliminar por error un elemento de otro tipo con el mismo id
  async removeItemFromList(listId, itemId, itemType) {
    try {
      const listRef = doc(db, this.collectionName, listId);
      const listDoc = await getDoc(listRef);

      if (!listDoc.exists()) {
        throw new Error('Lista no encontrada');
      }

      const listData = listDoc.data();
      const updatedItems = listData.items.filter(
        item => !(item.id === itemId && (!itemType || item.type === itemType))
      );

      // Actualizar en Firebase
      await updateDoc(listRef, {
        items: updatedItems,
        updatedAt: serverTimestamp()
      });

      // Actualizar también en local storage
      await this.updateLocalList(listId, updatedItems);

      console.log('Elemento eliminado de la lista');
    } catch (error) {
      console.error('Error eliminando elemento de la lista:', error);

      // Si es un error de permisos, eliminar solo en local storage
      if (error.code === 'permission-denied') {
        console.log('Firebase no disponible, eliminando solo en local storage');
        return await this.removeItemFromListLocal(listId, itemId, itemType);
      }

      throw error;
    }
  }

  // Método auxiliar para eliminar elemento solo en local storage
  async removeItemFromListLocal(listId, itemId, itemType) {
    try {
      const lists = await this.getLocalLists();
      const listIndex = lists.findIndex(list => list.id === listId);

      if (listIndex === -1) {
        throw new Error('Lista no encontrada');
      }

      lists[listIndex].items = lists[listIndex].items.filter(
        item => !(item.id === itemId && (!itemType || item.type === itemType))
      );
      lists[listIndex].updatedAt = Date.now();

      await AsyncStorage.setItem('customLists', JSON.stringify(lists));

      console.log('Elemento eliminado de la lista local');
    } catch (error) {
      console.error('Error eliminando elemento de la lista local:', error);
      throw error;
    }
  }

  // Eliminar una lista completa
  async deleteList(listId) {
    try {
      // Eliminar de Firebase
      const listRef = doc(db, this.collectionName, listId);
      await deleteDoc(listRef);

      // Eliminar también de local storage
      await this.removeLocalList(listId);

      console.log('Lista eliminada:', listId);
    } catch (error) {
      console.error('Error eliminando lista:', error);
      throw error;
    }
  }

  // Obtener una lista específica
  async getList(listId) {
    try {
      const listRef = doc(db, this.collectionName, listId);
      const listDoc = await getDoc(listRef);
      
      if (!listDoc.exists()) {
        throw new Error('Lista no encontrada');
      }

      const data = listDoc.data();
      return {
        ...data,
        createdAt: data.createdAt?.toDate?.() || data.createdAt,
        updatedAt: data.updatedAt?.toDate?.() || data.updatedAt
      };
    } catch (error) {
      console.error('Error obteniendo lista específica:', error);
      // Fallback a local storage
      return await this.getLocalList(listId);
    }
  }

  // ===== MÉTODOS DE LOCAL STORAGE =====

  // Guardar lista en local storage
  async saveToLocalStorage(list) {
    try {
      const savedLists = await AsyncStorage.getItem('customLists');
      const lists = savedLists ? JSON.parse(savedLists) : [];
      
      // Reemplazar o añadir la lista
      const existingIndex = lists.findIndex(l => l.id === list.id);
      if (existingIndex >= 0) {
        lists[existingIndex] = list;
      } else {
        lists.push(list);
      }
      
      await AsyncStorage.setItem('customLists', JSON.stringify(lists));
    } catch (error) {
      console.error('Error guardando en local storage:', error);
    }
  }

  // Obtener listas de local storage
  async getLocalLists() {
    try {
      const savedLists = await AsyncStorage.getItem('customLists');
      return savedLists ? JSON.parse(savedLists) : [];
    } catch (error) {
      console.error('Error obteniendo listas locales:', error);
      return [];
    }
  }

  // Obtener lista específica de local storage
  async getLocalList(listId) {
    try {
      const lists = await this.getLocalLists();
      return lists.find(list => list.id === listId);
    } catch (error) {
      console.error('Error obteniendo lista local:', error);
      return null;
    }
  }

  // Actualizar lista en local storage
  async updateLocalList(listId, items) {
    try {
      const lists = await this.getLocalLists();
      const updatedLists = lists.map(list => 
        list.id === listId 
          ? { ...list, items, updatedAt: Date.now() }
          : list
      );
      
      await AsyncStorage.setItem('customLists', JSON.stringify(updatedLists));
    } catch (error) {
      console.error('Error actualizando lista local:', error);
    }
  }

  // Eliminar lista de local storage
  async removeLocalList(listId) {
    try {
      const lists = await this.getLocalLists();
      const updatedLists = lists.filter(list => list.id !== listId);
      await AsyncStorage.setItem('customLists', JSON.stringify(updatedLists));
    } catch (error) {
      console.error('Error eliminando lista local:', error);
    }
  }

  // Sincronizar Firebase con local storage
  async syncWithLocalStorage(firebaseLists) {
    try {
      await AsyncStorage.setItem('customLists', JSON.stringify(firebaseLists));
    } catch (error) {
      console.error('Error sincronizando con local storage:', error);
    }
  }

  // Suscribirse a cambios en tiempo real
  subscribeToLists(callback) {
    try {
      const userId = this.getCurrentUserId();
      const listsRef = collection(db, this.collectionName);
      const q = query(
        listsRef, 
        where('userId', '==', userId),
        orderBy('createdAt', 'desc')
      );

      return onSnapshot(q, (querySnapshot) => {
        const lists = [];
        querySnapshot.forEach((doc) => {
          const data = doc.data();
          lists.push({
            ...data,
            createdAt: data.createdAt?.toDate?.() || data.createdAt,
            updatedAt: data.updatedAt?.toDate?.() || data.updatedAt
          });
        });
        
        // Ordenar localmente por si acaso
        lists.sort((a, b) => {
          const timeA = a.createdAt?.getTime?.() || a.createdAt || 0;
          const timeB = b.createdAt?.getTime?.() || b.createdAt || 0;
          return timeB - timeA; // Más reciente primero
        });
        
        // Sincronizar con local storage
        this.syncWithLocalStorage(lists);
        
        // Llamar al callback con las listas actualizadas
        callback(lists);
      }, (error) => {
        console.error('Error en suscripción de listas:', error);
        
        // Si es un error de índice, intentar sin ordenar
        if (error.code === 'failed-precondition') {
          try {
            console.log('Índice no disponible en suscripción, intentando sin ordenar...');
            const listsRef = collection(db, this.collectionName);
            const q = query(
              listsRef, 
              where('userId', '==', userId)
            );

            return onSnapshot(q, (querySnapshot) => {
              const lists = [];
              querySnapshot.forEach((doc) => {
                const data = doc.data();
                lists.push({
                  ...data,
                  createdAt: data.createdAt?.toDate?.() || data.createdAt,
                  updatedAt: data.updatedAt?.toDate?.() || data.updatedAt
                });
              });
              
              // Ordenar localmente
              lists.sort((a, b) => {
                const timeA = a.createdAt?.getTime?.() || a.createdAt || 0;
                const timeB = b.createdAt?.getTime?.() || b.createdAt || 0;
                return timeB - timeA; // Más reciente primero
              });
              
              // Sincronizar con local storage
              this.syncWithLocalStorage(lists);
              
              // Llamar al callback con las listas actualizadas
              callback(lists);
            });
          } catch (indexError) {
            console.error('Error en suscripción sin ordenar:', indexError);
            // Fallback: devolver listas locales
            this.getLocalLists().then(callback);
          }
        } else {
          // Fallback: devolver listas locales
          this.getLocalLists().then(callback);
        }
      });
    } catch (error) {
      console.error('Error suscribiéndose a listas:', error);
      // Fallback: devolver listas locales
      this.getLocalLists().then(callback);
    }
  }
}

export default new CustomListsService(); 