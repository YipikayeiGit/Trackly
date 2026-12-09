import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Linking, Alert } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

const AmazonBookCard = ({ bookTitle, onPress }) => {
  const handlePurchase = async () => {
    try {
      const searchQuery = encodeURIComponent(bookTitle);
      const amazonUrl = `https://www.amazon.es/s?k=${searchQuery}&i=stripbooks&tag=trackly-21`;
      const amazonAppUrl = `amazon://s?k=${searchQuery}&i=stripbooks`;
      
      const purchaseData = {
        title: bookTitle,
        amazonUrl: amazonUrl,
        amazonAppUrl: amazonAppUrl,
        searchQuery: searchQuery
      };
      
      if (onPress) {
        onPress(purchaseData);
      }
      
      // Intentar abrir la app de Amazon primero, luego el navegador
      try {
        const canOpen = await Linking.canOpenURL(amazonAppUrl);
        if (canOpen) {
          await Linking.openURL(amazonAppUrl);
        } else {
          await Linking.openURL(amazonUrl);
        }
      } catch (error) {
        // Si falla el deep linking, abrir en navegador
        await Linking.openURL(amazonUrl);
      }
    } catch (error) {
      console.error('Error opening Amazon:', error);
      Alert.alert('Error', 'No se pudo abrir Amazon. Por favor, inténtalo de nuevo.');
    }
  };

  return (
    <TouchableOpacity style={styles.container} onPress={handlePurchase}>
      <View style={styles.content}>
        <View style={styles.leftSection}>
          <MaterialIcons name="shopping-cart" size={24} color="#FF9900" />
          <View style={styles.textContainer}>
            <Text style={styles.brandText}>Amazon</Text>
            <Text style={styles.actionText}>Comprar libro</Text>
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
    borderColor: '#FF9900',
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
    color: '#FF9900',
    fontSize: 16,
    fontWeight: 'bold',
  },
  actionText: {
    color: '#ccc',
    fontSize: 14,
    marginTop: 2,
  },
});

export default AmazonBookCard; 