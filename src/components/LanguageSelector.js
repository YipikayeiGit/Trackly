import React, { useState, useEffect } from 'react';
import { 
  View, 
  Text, 
  TouchableOpacity, 
  StyleSheet, 
  Modal, 
  Alert,
  ActivityIndicator 
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useTranslation } from '../i18n/useTranslation';
import { getUserPreferences, saveUserPreferences } from '../services/storageService';

/**
 * Componente selector de idioma
 * Permite al usuario cambiar entre español e inglés
 */
const LanguageSelector = ({ style }) => {
  const { t, changeLanguage, currentLanguage, availableLanguages } = useTranslation();
  const [isVisible, setIsVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState(currentLanguage);

  // Actualizar el idioma seleccionado cuando cambie el idioma actual
  useEffect(() => {
    setSelectedLanguage(currentLanguage);
  }, [currentLanguage]);

  /**
   * Maneja el cambio de idioma
   */
  const handleLanguageChange = async (languageCode) => {
    if (languageCode === currentLanguage) {
      setIsVisible(false);
      return;
    }

    try {
      setLoading(true);
      
      // Cambiar idioma en el sistema i18n
      const success = await changeLanguage(languageCode);
      
      if (success) {
        // Actualizar las preferencias del usuario
        try {
          const currentPrefs = await getUserPreferences();
          await saveUserPreferences({
            ...currentPrefs,
            language: languageCode
          });
          
          console.log(`[LanguageSelector] Idioma cambiado a: ${languageCode}`);
          setSelectedLanguage(languageCode);
          
          // Cerrar modal
          setIsVisible(false);
          
          // Mostrar confirmación
          Alert.alert(
            t('common.success'),
            t('settings.languageChanged'),
            [{ text: t('common.accept') }]
          );
          
        } catch (prefsError) {
          console.error('[LanguageSelector] Error guardando preferencias:', prefsError);
          Alert.alert(
            t('common.error'),
            t('errors.generic'),
            [{ text: t('common.accept') }]
          );
        }
      } else {
        throw new Error('Error cambiando idioma');
      }
      
    } catch (error) {
      console.error('[LanguageSelector] Error cambiando idioma:', error);
      Alert.alert(
        t('common.error'),
        t('errors.generic'),
        [{ text: t('common.accept') }]
      );
    } finally {
      setLoading(false);
    }
  };

  /**
   * Obtiene el nombre del idioma actual
   */
  const getCurrentLanguageName = () => {
    const language = availableLanguages.find(lang => lang.code === currentLanguage);
    return language ? language.nativeName : 'Español';
  };

  /**
   * Renderiza un elemento de idioma en el modal
   */
  const renderLanguageItem = (language) => {
    const isSelected = language.code === selectedLanguage;
    
    return (
      <TouchableOpacity
        key={language.code}
        style={[
          styles.languageItem,
          isSelected && styles.languageItemSelected
        ]}
        onPress={() => handleLanguageChange(language.code)}
        disabled={loading}
      >
        <View style={styles.languageItemContent}>
          <Text style={[
            styles.languageText,
            isSelected && styles.languageTextSelected
          ]}>
            {language.nativeName}
          </Text>
          <Text style={[
            styles.languageSubtext,
            isSelected && styles.languageSubtextSelected
          ]}>
            {language.name}
          </Text>
        </View>
        
        {isSelected && (
          <MaterialIcons 
            name="check" 
            size={24} 
            color="#4CAF50" 
          />
        )}
      </TouchableOpacity>
    );
  };

  return (
    <>
      {/* Botón para abrir el selector */}
      <TouchableOpacity 
        style={[styles.selectorButton, style]}
        onPress={() => setIsVisible(true)}
        activeOpacity={0.7}
      >
        <View style={styles.selectorContent}>
          <MaterialIcons name="language" size={24} color="#FFFFFF" />
          <View style={styles.selectorTextContainer}>
            <Text style={styles.selectorLabel}>
              {t('settings.language')}
            </Text>
            <Text style={styles.selectorValue}>
              {getCurrentLanguageName()}
            </Text>
          </View>
          <MaterialIcons name="chevron-right" size={24} color="#666" />
        </View>
      </TouchableOpacity>

      {/* Modal selector de idioma */}
      <Modal
        visible={isVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => !loading && setIsVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {t('settings.language')}
              </Text>
              
              <TouchableOpacity
                onPress={() => !loading && setIsVisible(false)}
                disabled={loading}
                style={styles.closeButton}
              >
                <MaterialIcons name="close" size={24} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            <View style={styles.languagesList}>
              {availableLanguages.map(renderLanguageItem)}
            </View>

            {loading && (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="small" color="#4CAF50" />
                <Text style={styles.loadingText}>
                  {t('common.loading')}
                </Text>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  selectorButton: {
    backgroundColor: '#1a1a1a',
    borderRadius: 12,
    marginVertical: 4
  },
  selectorContent: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16
  },
  selectorTextContainer: {
    flex: 1,
    marginLeft: 12
  },
  selectorLabel: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600'
  },
  selectorValue: {
    color: '#999',
    fontSize: 14,
    marginTop: 2
  },
  
  // Estilos del modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'center',
    alignItems: 'center'
  },
  modalContent: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    width: '85%',
    maxWidth: 400,
    maxHeight: '80%'
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#333'
  },
  modalTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: 'bold'
  },
  closeButton: {
    padding: 4
  },
  
  // Estilos de la lista de idiomas
  languagesList: {
    padding: 8
  },
  languageItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    marginVertical: 4,
    borderRadius: 12,
    backgroundColor: '#2a2a2a'
  },
  languageItemSelected: {
    backgroundColor: '#4CAF50',
    opacity: 0.9
  },
  languageItemContent: {
    flex: 1
  },
  languageText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600'
  },
  languageTextSelected: {
    color: '#FFFFFF'
  },
  languageSubtext: {
    color: '#999',
    fontSize: 14,
    marginTop: 2
  },
  languageSubtextSelected: {
    color: '#E8F5E8'
  },
  
  // Estilos de loading
  loadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: '#333'
  },
  loadingText: {
    color: '#FFFFFF',
    fontSize: 14,
    marginLeft: 8
  }
});

export default LanguageSelector; 