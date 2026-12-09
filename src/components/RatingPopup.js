import React, { useState } from 'react';
import { View, Text, Modal, TouchableOpacity, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import StarRating from './StarRating';
import { useTranslation } from '../i18n/useTranslation';

const RatingPopup = ({ visible, onClose, onRate }) => {
  const { t } = useTranslation();
  const [rating, setRating] = useState(null);

  return (
    <Modal
      transparent={true}
      visible={visible}
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          <Text style={styles.title}>{t('rating.rateContent')}</Text>
          
          <StarRating 
            rating={rating} 
            onRate={setRating} 
          />
          
          <Text style={styles.ratingText}>
            {rating ? `${rating}/10` : t('rating.notRated')}
          </Text>

          <View style={styles.buttonContainer}>
            <TouchableOpacity 
              style={[styles.button, styles.skipButton]}
              onPress={() => {
                onRate(null);
                onClose();
              }}
            >
              <Text style={styles.buttonText}>{t('rating.skip')}</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              style={[styles.button, styles.confirmButton]}
              onPress={() => {
                onRate(rating);
                onClose();
              }}
            >
              <Text style={styles.buttonText}>{t('rating.confirm')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: '#1a1a1a',
    padding: 20,
    borderRadius: 10,
    width: '90%',
    maxWidth: 400,
    alignItems: 'center',
  },
  title: {
    color: 'white',
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 15,
    textAlign: 'center',
  },
  ratingText: {
    color: '#FFD700',
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 15,
  },
  skipButton: {
    backgroundColor: '#333',
  },
  buttonContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
    gap: 10,
  },
  button: {
    flex: 1,
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  confirmButton: {
    backgroundColor: '#E50914',
  },
  buttonText: {
    color: 'white',
    fontWeight: 'bold',
  },
});

export default RatingPopup; 