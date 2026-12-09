import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Linking, Alert } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

const AmazonRentalCard = ({ movieTitle, posterUrl, onPress }) => {
  const handleRental = async () => {
    try {
      const searchQuery = encodeURIComponent(movieTitle);
      const primeVideoUrl = `https://www.primevideo.com/search/ref=atv_nb_sr?phrase=${searchQuery}&tag=trackly-21`;
      const primeVideoAppUrl = `aiv://aiv/search?searchPhrase=${searchQuery}`;
      
      const rentalData = {
        title: movieTitle,
        primeVideoUrl: primeVideoUrl,
        primeVideoAppUrl: primeVideoAppUrl,
        searchQuery: searchQuery
      };
      
      if (onPress) {
        onPress(rentalData);
      }
      
      // Intentar abrir la app de Prime Video primero, luego el navegador
      try {
        const canOpen = await Linking.canOpenURL(primeVideoAppUrl);
        if (canOpen) {
          await Linking.openURL(primeVideoAppUrl);
        } else {
          await Linking.openURL(primeVideoUrl);
        }
      } catch (error) {
        // Si falla el deep linking, abrir en navegador
        await Linking.openURL(primeVideoUrl);
      }
    } catch (error) {
      console.error('Error opening Prime Video:', error);
      Alert.alert('Error', 'No se pudo abrir Prime Video. Por favor, inténtalo de nuevo.');
    }
  };

  return (
    <TouchableOpacity style={styles.container} onPress={handleRental}>
      <View style={styles.content}>
        <View style={styles.leftSection}>
          <MaterialIcons name="play-circle-filled" size={24} color="#00A8E1" />
          <View style={styles.textContainer}>
            <Text style={styles.brandText}>Prime Video</Text>
            <Text style={styles.actionText}>Ver / Alquilar</Text>
          </View>
        </View>
        <MaterialIcons name="arrow-forward-ios" size={16} color="#666" />
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: 'transparent',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#00A8E1',
    marginTop: 0,
    marginBottom: 16,
    overflow: 'hidden',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
  },
  leftSection: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  textContainer: {
    marginLeft: 12,
    flex: 1,
  },
  brandText: {
    color: '#00A8E1',
    fontSize: 16,
    fontWeight: 'bold',
  },
  actionText: {
    color: '#ccc',
    fontSize: 14,
    marginTop: 2,
  },
});

export default AmazonRentalCard; 