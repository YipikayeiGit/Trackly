import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useTranslation } from '../i18n/useTranslation';
import useAuth from '../hooks/useAuth';

const FirebaseSyncNotification = () => {
  const { t } = useTranslation();
  const { isAuthenticated, loading } = useAuth();
  const [showNotification, setShowNotification] = useState(false);

  useEffect(() => {
    // Mostrar notificación solo si el usuario no está autenticado
    if (!loading && !isAuthenticated) {
      setShowNotification(true);
    } else {
      setShowNotification(false);
    }
  }, [isAuthenticated, loading]);

  if (!showNotification) return null;

  return (
    <View style={styles.container}>
      <View style={styles.notification}>
        <MaterialIcons name="cloud-sync" size={20} color="#FFA500" />
        <Text style={styles.text}>
          {t('myLists.syncNotification')}
        </Text>
        <TouchableOpacity 
          style={styles.closeButton}
          onPress={() => setShowNotification(false)}
        >
          <MaterialIcons name="close" size={16} color="#999" />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 1000,
  },
  notification: {
    backgroundColor: '#1a1a1a',
    borderBottomWidth: 1,
    borderBottomColor: '#333',
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  text: {
    color: '#FFA500',
    fontSize: 14,
    marginLeft: 8,
    flex: 1,
  },
  closeButton: {
    padding: 4,
  },
});

export default FirebaseSyncNotification; 