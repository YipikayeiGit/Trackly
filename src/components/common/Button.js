import React from 'react';
import { TouchableOpacity, Text, StyleSheet, ActivityIndicator, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons } from '@expo/vector-icons';

/**
 * Componente de botón personalizado y reutilizable
 * 
 * @param {string} title - Texto a mostrar en el botón
 * @param {Function} onPress - Función a ejecutar al pulsar
 * @param {string} variant - Variante del botón (primary, secondary, danger, success)
 * @param {boolean} loading - Si el botón debe mostrar un indicador de carga
 * @param {boolean} disabled - Si el botón debe estar deshabilitado
 * @param {string} iconName - Nombre del icono de MaterialIcons a mostrar
 * @param {Object} style - Estilos adicionales para el botón
 * @param {Object} textStyle - Estilos adicionales para el texto
 * @param {Object} props - Propiedades adicionales para el TouchableOpacity
 */
const Button = ({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  iconName,
  style,
  textStyle,
  ...props
}) => {
  // Definir colores según la variante
  const getColors = () => {
    const isDisabled = disabled || loading;
    
    if (isDisabled) {
      return ['#444', '#333'];
    }
    
    switch (variant) {
      case 'primary':
        return ['#2196F3', '#1976D2'];
      case 'secondary':
        return ['#555', '#333'];
      case 'danger':
        return ['#E53935', '#C62828'];
      case 'success':
        return ['#4CAF50', '#388E3C'];
      case 'warning':
        return ['#FFD700', '#FFC107'];
      case 'netflix':
        return ['#E50914', '#B81D24'];
      default:
        return ['#2196F3', '#1976D2'];
    }
  };
  
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.8}
      style={[styles.buttonContainer, style]}
      {...props}
    >
      <LinearGradient
        colors={getColors()}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={[
          styles.button,
          (disabled || loading) && styles.disabledButton
        ]}
      >
        {loading ? (
          <ActivityIndicator size="small" color="#fff" />
        ) : (
          <>
            {iconName && (
              <MaterialIcons 
                name={iconName} 
                size={18} 
                color="white" 
                style={styles.icon} 
              />
            )}
            <Text style={[styles.buttonText, textStyle]}>
              {title}
            </Text>
          </>
        )}
      </LinearGradient>
    </TouchableOpacity>
  );
};

// Componente para botón pequeño
Button.Small = (props) => (
  <Button
    {...props}
    style={[styles.smallButtonContainer, props.style]}
    textStyle={[styles.smallButtonText, props.textStyle]}
  />
);

// Componente para botón de texto
Button.Text = ({
  title,
  onPress,
  color = '#2196F3',
  disabled = false,
  style,
  textStyle,
  ...props
}) => (
  <TouchableOpacity
    onPress={onPress}
    disabled={disabled}
    activeOpacity={0.6}
    style={[styles.textButtonContainer, style]}
    {...props}
  >
    <Text 
      style={[
        styles.textButtonText, 
        { color: disabled ? '#666' : color },
        textStyle
      ]}
    >
      {title}
    </Text>
  </TouchableOpacity>
);

// Componente para botón con icono sin texto
Button.Icon = ({
  iconName,
  onPress,
  color = '#2196F3',
  size = 24,
  disabled = false,
  style,
  ...props
}) => (
  <TouchableOpacity
    onPress={onPress}
    disabled={disabled}
    activeOpacity={0.7}
    style={[styles.iconButtonContainer, style]}
    {...props}
  >
    <MaterialIcons 
      name={iconName} 
      size={size} 
      color={disabled ? '#666' : color} 
    />
  </TouchableOpacity>
);

const styles = StyleSheet.create({
  buttonContainer: {
    borderRadius: 12,
    overflow: 'hidden',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
  },
  button: {
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    color: 'white',
    fontWeight: 'bold',
    fontSize: 16,
    textAlign: 'center',
  },
  disabledButton: {
    opacity: 0.6,
  },
  icon: {
    marginRight: 8,
  },
  smallButtonContainer: {
    borderRadius: 8,
  },
  smallButtonText: {
    fontSize: 14,
  },
  textButtonContainer: {
    padding: 8,
  },
  textButtonText: {
    fontWeight: 'bold',
    fontSize: 14,
  },
  iconButtonContainer: {
    padding: 8,
  }
});

export default Button; 