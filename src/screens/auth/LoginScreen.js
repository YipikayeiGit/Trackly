import React, { useState, useEffect, useRef } from 'react';
import { View, StyleSheet, KeyboardAvoidingView, Platform, Alert, Image, TouchableOpacity, Text, ActivityIndicator, StatusBar } from 'react-native';
import { TextInput } from 'react-native-paper';
import { signInWithEmailAndPassword, sendPasswordResetEmail } from 'firebase/auth';
import { auth } from '../../config/firebase';
import { handleLogin } from '../../services/storageService';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSystemTranslation, useForceSpanishTranslation } from '../../i18n/useTranslation';

const LoginScreen = ({ navigation }) => {
  // ✅ Usando detección automática del idioma del sistema
  const { t } = useSystemTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isNavigating, setIsNavigating] = useState(false);
  const navigationTimeoutRef = useRef(null);

  // Limpiar errores cuando el componente se monta
  useEffect(() => {
    setError('');
    
    // Limpieza de timeouts pendientes
    return () => {
      if (navigationTimeoutRef.current) {
        clearTimeout(navigationTimeoutRef.current);
      }
    };
  }, []);

  const handleLoginPress = async () => {
    console.log('=== LOGIN BUTTON PRESSED ===');
    console.log('Email:', email);
    console.log('Password length:', password.length);
    console.log('Navigation object:', navigation);
    
    if (!email || !password) {
      console.log('Missing fields - email or password empty');
      setError(t('auth.fillAllFields'));
      return;
    }

    console.log('Starting login process...');
    setLoading(true);
    setError('');

    try {
      console.log('Attempting Firebase authentication...');
      // Autenticar con Firebase
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      console.log('Firebase auth successful, user ID:', userCredential.user.uid);
      
      // 🔥 NUEVO: Marcar que este dispositivo ya tuvo una cuenta normal
      await AsyncStorage.setItem('hasNormalAccountHistory', 'true');
      console.log('[LOGIN] Marcado como dispositivo con historial de cuenta normal');
      
      // Guardar datos del usuario y obtener datos de Firestore
      console.log('Calling handleLogin...');
      const success = await handleLogin(userCredential.user.uid);
      console.log('handleLogin result:', success);
      
      if (!success) {
        console.log('handleLogin returned false, showing warning alert');
        Alert.alert(
          t('auth.warning'),
          t('auth.loginDataWarning'),
          [{ text: t('common.accept') }]
        );
      } else {
        console.log('Login completed successfully');
      }

      // Navegación manual después del login exitoso
      console.log('Attempting manual navigation to Home...');
      if (navigation && navigation.navigate) {
        try {
          navigation.navigate('Home');
          console.log('Navigation to Home successful');
        } catch (navError) {
          console.error('Error in manual navigation:', navError);
        }
      } else {
        console.log('Navigation object not available, relying on Auth state change');
      }
      
    } catch (err) {
      console.error("Error de inicio de sesión:", err);
      
      // Mensajes de error más amigables
      if (err.code === 'auth/user-not-found' || err.code === 'auth/wrong-password') {
        setError(t('auth.invalidCredentials'));
      } else if (err.code === 'auth/invalid-email') {
        setError(t('auth.invalidEmail'));
      } else if (err.code === 'auth/too-many-requests') {
        setError(t('auth.tooManyRequests'));
      } else {
        setError(t('auth.loginError'));
      }
    } finally {
      console.log('Login process finished, setting loading to false');
      setLoading(false);
    }
  };

  const handleNavigateToRegister = () => {
    if (isNavigating || loading) return; // Evitar navegaciones múltiples
    
    setIsNavigating(true);
    setError('');

    // Usar un timeout para prevenir navegaciones rápidas múltiples
    navigationTimeoutRef.current = setTimeout(() => {
      navigation.replace('Register');
      // Restaurar el estado después de un tiempo para permitir futuras navegaciones
      setTimeout(() => {
        setIsNavigating(false);
      }, 1000);
    }, 300);
  };

  const handleForgotPassword = () => {
    if (!email) {
          Alert.alert(
      t('auth.emailRequired'),
      t('auth.emailRequiredMessage'),
      [{ text: t('common.accept') }]
    );
      return;
    }

    Alert.alert(
      t('auth.recoverPassword'),
      t('auth.recoverPasswordConfirm', { email }),
      [
        {
          text: t('common.cancel'),
          style: "cancel"
        },
        {
          text: t('auth.send'),
          onPress: async () => {
            try {
              setLoading(true);
              await sendPasswordResetEmail(auth, email);
              Alert.alert(
                t('auth.emailSent'),
                t('auth.passwordResetSent', { email }),
                [{ text: t('common.accept') }]
              );
            } catch (error) {
              console.error("Error enviando email de recuperación:", error);
              let errorMessage = t('auth.passwordResetError');
              
              if (error.code === 'auth/user-not-found') {
                errorMessage = t('auth.userNotFound');
              } else if (error.code === 'auth/invalid-email') {
                errorMessage = t('auth.invalidEmail');
              }
              
              Alert.alert(t('common.error'), errorMessage, [{ text: t('common.accept') }]);
            } finally {
              setLoading(false);
            }
          }
        }
      ]
    );
  };



  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}
    >
      <StatusBar barStyle="light-content" backgroundColor="#000000" />
      <View style={styles.content}>
        <View style={styles.logoContainer}>
          <Image
            source={require('../../../assets/iconTracklyCursor.png')}
            style={styles.logo}
            resizeMode="contain"
          />
          <Text style={styles.tracklyText}>TRACKLY</Text>
        </View>
        <View style={{marginTop: 10}} />
        <TextInput
          label={t('auth.email')}
          value={email}
          onChangeText={(text) => {
            setEmail(text);
            setError(''); // Limpiar errores al cambiar el texto
          }}
          style={styles.input}
          keyboardType="email-address"
          autoCapitalize="none"
          theme={{ colors: { text: 'white', placeholder: 'lightgray', primary: '#E74C3C', underlineColor: '#E74C3C' } }}
          textColor="white"
          placeholderTextColor="lightgray"
        />
        <TextInput
          label={t('auth.password')}
          value={password}
          onChangeText={(text) => {
            setPassword(text);
            setError(''); // Limpiar errores al cambiar el texto
          }}
          secureTextEntry
          style={styles.input}
          theme={{ colors: { text: 'white', placeholder: 'lightgray', primary: '#E74C3C', underlineColor: '#E74C3C' } }}
          textColor="white"
          placeholderTextColor="lightgray"
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        
        <TouchableOpacity
          style={[styles.loginButton, (loading || isNavigating) && styles.disabledButton]}
          onPress={() => {
            console.log('=== BUTTON TOUCHED ===');
            console.log('Loading state:', loading);
            console.log('IsNavigating state:', isNavigating);
            console.log('Button disabled:', loading || isNavigating);
            handleLoginPress();
          }}
          disabled={loading || isNavigating}
        >
          {loading ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.loginButtonText}>{t('auth.login')}</Text>
          )}
        </TouchableOpacity>
        
        <TouchableOpacity
          style={styles.registerButton}
          onPress={handleNavigateToRegister}
          disabled={loading || isNavigating}
        >
          <Text style={styles.registerButtonText}>{t('auth.dontHaveAccount')}</Text>
        </TouchableOpacity>
        
        <TouchableOpacity
          style={styles.forgotPasswordButton}
          onPress={handleForgotPassword}
          disabled={loading || isNavigating}
        >
          <Text style={styles.forgotPasswordText}>{t('auth.forgotPassword')}</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  content: {
    flex: 1,
    justifyContent: 'flex-start',
    padding: 20,
  },
  logoContainer: {
    alignItems: 'center',
    marginTop: Platform.OS === 'ios' ? 10 : 5,
    marginBottom: -10,
  },
  logo: {
    width: 300,
    height: 300,
  },
  tracklyText: {
    fontSize: 48,
    fontWeight: 'bold',
    color: '#E74C3C',
    marginTop: -80,
    marginBottom: 10,
  },
  input: {
    marginBottom: 16,
    backgroundColor: '#1a1a1a',
  },
  loginButton: {
    backgroundColor: '#E74C3C',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    minHeight: 48,
  },
  disabledButton: {
    opacity: 0.6,
  },
  loginButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  registerButton: {
    paddingVertical: 12,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  registerButtonText: {
    color: '#E74C3C',
    fontSize: 16,
  },
  forgotPasswordButton: {
    paddingVertical: 8,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  forgotPasswordText: {
    color: '#ccc',
    fontSize: 14,
    textDecorationLine: 'underline',
  },

  error: {
    color: 'red',
    textAlign: 'center',
    marginBottom: 16,
  },
});

export default LoginScreen; 