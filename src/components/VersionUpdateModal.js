import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Dimensions,
  ScrollView
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { downloadAndInstallUpdate } from '../services/versionService';
import { tr } from '../i18n/tr';

const { width } = Dimensions.get('window');

const VersionUpdateModal = ({ 
  visible, 
  versionData, 
  onDismiss, 
  onDownload 
}) => {
  
  const [progress, setProgress] = React.useState(null);

  const handleDownload = async () => {
    if (!versionData?.downloadUrl || progress !== null) return;
    try {
      setProgress(0);
      await downloadAndInstallUpdate(versionData.downloadUrl, versionData.version, setProgress);
      if (onDownload) onDownload(versionData.downloadUrl);
    } catch (error) {
      Alert.alert(
        tr("Error"),
        tr(
          "No se pudo descargar la actualización. Comprueba tu conexión e inténtalo de nuevo."
        ),
        [{ text: tr("OK") }]
      );
    } finally {
      setProgress(null);
    }
  };

  const handleDismiss = () => {
    if (!versionData?.isForced && onDismiss) {
      onDismiss();
    }
  };

  if (!versionData) {
    return null;
  }

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="fade"
      onRequestClose={handleDismiss}
    >
      <View style={styles.overlay}>
        <View style={styles.modalContainer}>
          <View style={styles.iconContainer}>
            <MaterialIcons name="system-update" size={60} color="#E50914" />
          </View>
          
          <Text style={styles.title}>
            {versionData.title}
          </Text>
          
          <Text style={styles.version}>{tr("Versión {0}", [versionData.version])}</Text>
          
          {/* Las notas largas se desplazan: el botón de actualizar siempre queda a la vista */}
          <ScrollView style={{ maxHeight: Dimensions.get('window').height * 0.35, alignSelf: 'stretch' }}>
            <Text style={styles.message}>
              {versionData.message}
            </Text>
          </ScrollView>
          
          <View style={styles.buttonsContainer}>
            <TouchableOpacity
              style={styles.downloadButton}
              onPress={handleDownload}
            >
              <MaterialIcons name="download" size={20} color="#fff" />
              <Text style={styles.downloadButtonText}>
                {progress === null ? tr("Actualizar") : tr("Descargando {0}%", [Math.round(progress * 100)])}
              </Text>
            </TouchableOpacity>
            
            {!versionData.isForced && (
              <TouchableOpacity
                style={styles.dismissButton}
                onPress={handleDismiss}
              >
                <Text style={styles.dismissButtonText}>{tr("Más tarde")}</Text>
              </TouchableOpacity>
            )}
          </View>
          
          {versionData.isForced && (
            <Text style={styles.forcedText}>{tr("Esta actualización es obligatoria para continuar usando la aplicación")}</Text>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContainer: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 24,
    width: width * 0.9,
    maxWidth: 400,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#333',
  },
  iconContainer: {
    marginBottom: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#fff',
    textAlign: 'center',
    marginBottom: 8,
  },
  version: {
    fontSize: 16,
    color: '#E50914',
    fontWeight: 'bold',
    marginBottom: 16,
  },
  message: {
    fontSize: 16,
    color: '#ccc',
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 24,
  },
  buttonsContainer: {
    width: '100%',
    gap: 12,
  },
  downloadButton: {
    backgroundColor: '#E50914',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    gap: 8,
  },
  downloadButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  dismissButton: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: '#666',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    alignItems: 'center',
  },
  dismissButtonText: {
    color: '#999',
    fontSize: 16,
  },
  forcedText: {
    fontSize: 12,
    color: '#ff6b6b',
    textAlign: 'center',
    marginTop: 16,
    fontStyle: 'italic',
  },
});

export default VersionUpdateModal; 